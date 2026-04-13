import type { INestApplication } from '@nestjs/common';
import type { NestprobeConfig, NestprobeSpec, TransportType } from './interfaces/index.js';
import type { GrpcConnectionConfig, ProxyConnections } from './proxy/execute.proxy.js';
import { ContractExplorer } from './explorer/index.js';
import { detectConnections } from './explorer/connection.detector.js';
import { parseProtoFile, getGrpcSchemas } from './explorer/proto.parser.js';
import type { ProtoDefinition } from './explorer/proto.parser.js';
import { ExecuteProxy } from './proxy/index.js';
import { renderHtml } from './ui/index.js';

/** WeakMap to store auto-detected connections on the spec without polluting the public interface. */
const specConnections = new WeakMap<NestprobeSpec, ProxyConnections>();

const MAX_BODY_SIZE = 1024 * 1024; // 1MB

/** Minimal typed interfaces for Express req/res used in route handlers. */
interface RouteRequest {
  body?: Record<string, unknown>;
  on(event: string, cb: (chunk: string) => void): void;
}
interface RouteResponse {
  type(contentType: string): RouteResponse;
  send(body: string): void;
  json(data: unknown): void;
  status(code: number): RouteResponse;
}

/**
 * Options for {@link NestprobeModule.setup} and {@link NestprobeModule.explore}.
 */
export interface NestprobeSetupOptions {
  /**
   * Connection configs per transport for the Execute feature.
   * If omitted, connections are auto-detected from `app.connectMicroservice()` configs.
   * Manual values are merged on top of auto-detected ones.
   */
  connections?: ProxyConnections;
  /** Execute timeout in milliseconds. Default: `10000` (10s). */
  timeout?: number;
  /** Max payload history entries stored per contract. Default: `5`. Set `0` to disable history. */
  maxHistory?: number;
  /** Default gRPC metadata keys pre-filled in the UI. Default: `{ authorization: '', 'x-trace-id': '' }`. */
  defaultMetadata?: Record<string, string>;
  /** Disable the Execute feature — UI shows contracts in read-only mode. Default: `false`. */
  readOnly?: boolean;
}

/**
 * Main entry point for Nestprobe.
 *
 * @example
 * ```typescript
 * // Zero-config — auto-detects all connections
 * const spec = NestprobeModule.explore(app, { title: 'My Service' });
 * NestprobeModule.setup('/explorer', app, spec);
 * ```
 */
export class NestprobeModule {
  /**
   * Explores the NestJS application and returns the full contract spec.
   * Auto-detects microservice connections. Parses all gRPC proto files
   * to populate request/response schemas.
   *
   * @param app - The NestJS application instance (after `connectMicroservice()` calls).
   * @param config - Explorer configuration (title, version, transports filter).
   * @param options - Optional connection overrides.
   * @returns A {@link NestprobeSpec} containing all discovered contracts.
   */
  static explore(
    app: INestApplication,
    config: NestprobeConfig,
    options: NestprobeSetupOptions = {},
  ): NestprobeSpec {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore(config);

    // Auto-detect connections, then merge with user overrides
    const detected = detectConnections(app);
    const merged: ProxyConnections = {
      transports: { ...detected.transports, ...options.connections?.transports },
      grpc: [
        ...(detected.grpc ?? []),
        ...(options.connections?.grpc ?? []),
      ],
    };

    // Store merged connections for setup() to use
    specConnections.set(spec, merged);

    // Enrich gRPC contracts from all proto files
    this.enrichAllGrpcContracts(spec, merged.grpc ?? []);

    return spec;
  }

  /**
   * Mounts the Nestprobe UI and API endpoints on the given HTTP path.
   *
   * Registers three routes:
   * - `GET {path}` — HTML explorer UI
   * - `GET {path}/spec` — JSON spec
   * - `POST {path}/execute` — Execute a contract (disabled in read-only mode)
   *
   * @param path - The URL path to mount on (e.g. '/explorer').
   * @param app - The NestJS application instance.
   * @param spec - The spec returned by {@link NestprobeModule.explore}.
   * @param options - Optional connection overrides for the Execute feature.
   */
  static setup(
    path: string,
    app: INestApplication,
    spec: NestprobeSpec,
    options: NestprobeSetupOptions = {},
  ): void {
    const basePath = '/' + path.replace(/^\/+|\/+$/g, '');

    // Use connections from explore() auto-detection, with setup() overrides on top
    const explored: ProxyConnections = specConnections.get(spec) ?? {};
    const connections: ProxyConnections = {
      transports: { ...explored.transports, ...options.connections?.transports },
      grpc: [
        ...(explored.grpc ?? []),
        ...(options.connections?.grpc ?? []),
      ],
    };

    const proxy = new ExecuteProxy(spec, connections, options.timeout);
    const httpAdapter = app.getHttpAdapter();
    const isReadOnly = options.readOnly ?? false;

    // Serve the UI
    httpAdapter.get(basePath, (_req: RouteRequest, res: RouteResponse) => {
      const html = renderHtml(spec, basePath, {
        maxHistory: options.maxHistory,
        defaultMetadata: options.defaultMetadata,
        readOnly: isReadOnly,
      });
      res.type('text/html').send(html);
    });

    // Serve the spec as JSON
    httpAdapter.get(basePath + '/spec', (_req: RouteRequest, res: RouteResponse) => {
      res.json(spec);
    });

    // Execute endpoint (disabled in read-only mode)
    if (isReadOnly) return;

    (httpAdapter.getInstance() as { post: Function }).post(
      basePath + '/execute',
      (req: RouteRequest, res: RouteResponse, next: () => void) => {
        if (req.body) return next();
        let data = '';
        let size = 0;
        req.on('data', (chunk: string) => {
          size += chunk.length;
          if (size > MAX_BODY_SIZE) {
            (res as RouteResponse).status(413).json({ success: false, error: { message: 'Payload too large' } });
            return;
          }
          data += chunk;
        });
        req.on('end', () => {
          try {
            req.body = data ? JSON.parse(data) : {};
          } catch {
            (res as RouteResponse).status(400).json({ success: false, error: { message: 'Invalid JSON in request body' } });
            return;
          }
          next();
        });
      },
      async (req: RouteRequest, res: RouteResponse) => {
        try {
          const body = req.body ?? {};
          if (!body.contractId) {
            res.status(400).json({ success: false, error: { message: 'Missing contractId' } });
            return;
          }
          const payload = (body.payload as Record<string, unknown>) ?? {};
          const metadata = body.metadata as Record<string, string> | undefined;
          const result = await proxy.execute({ contractId: body.contractId as string, payload, metadata });
          res.json(result);
        } catch (error: unknown) {
          const msg = error instanceof Error ? error.message : String(error);
          res.status(500).json({ success: false, error: { message: msg } });
        }
      },
    );
  }

  /**
   * Parses all gRPC proto files and enriches contracts with request/response schemas.
   */
  private static enrichAllGrpcContracts(spec: NestprobeSpec, grpcConfigs: GrpcConnectionConfig[]): void {
    const allProtos: ProtoDefinition[] = [];

    for (const config of grpcConfigs) {
      const paths = Array.isArray(config.protoPath) ? config.protoPath : [config.protoPath];
      for (const protoPath of paths) {
        if (!protoPath) continue;
        try {
          allProtos.push(parseProtoFile(protoPath));
        } catch {
          // Skip unparseable protos
        }
      }
    }

    for (const contract of spec.contracts) {
      if (contract.transport !== 'grpc') continue;

      const pattern = contract.pattern as Record<string, string>;
      const serviceName = pattern.service;
      const rpcName = pattern.rpc;
      if (!serviceName || !rpcName) continue;

      if (contract.request?.length && contract.response?.length) continue;

      for (const proto of allProtos) {
        const schemas = getGrpcSchemas(proto, serviceName, rpcName);
        if (schemas.request.length > 0 || schemas.response.length > 0) {
          if (!contract.request || contract.request.length === 0) {
            contract.request = schemas.request;
          }
          if (!contract.response || contract.response.length === 0) {
            contract.response = schemas.response;
          }
          break;
        }
      }
    }
  }
}
