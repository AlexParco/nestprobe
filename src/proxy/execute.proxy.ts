import {
  ClientProxyFactory,
  ClientGrpcProxy,
  ClientProxy,
  Transport,
} from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import type { Observable } from 'rxjs';
import type {
  ContractEntry,
  ExecuteRequest,
  ExecuteResponse,
  NestprobeSpec,
  TcpConnectionConfig,
  TransportType,
} from '../interfaces/index.js';
import { defaultPort } from '../utils/index.js';
import { parseRpcError } from './error.parser.js';

/** Connection config for a gRPC server. */
export interface GrpcConnectionConfig {
  /** gRPC server URL (e.g. '127.0.0.1:5000'). */
  url: string;
  /** Proto package name(s) served by this server. */
  package: string | string[];
  /** Path(s) to .proto file(s). */
  protoPath: string | string[];
}

/** Connection configs for the Execute proxy, grouped by transport. */
export interface ProxyConnections {
  /** Non-gRPC transport connections (TCP, Redis, etc), keyed by transport name. */
  transports?: Partial<Record<string, TcpConnectionConfig>>;
  /** One or more gRPC server configs. Supports multiple servers on different ports. */
  grpc?: GrpcConnectionConfig[];
}

const DEFAULT_TIMEOUT_MS = 10_000;

type GrpcServiceMethods = Record<string, (...args: unknown[]) => Observable<unknown>>;

/**
 * Proxy that executes microservice handlers via real transport clients.
 * Creates `ClientProxy` instances per transport and sends patterns + payloads
 * through the actual protocol (TCP, gRPC).
 */
export class ExecuteProxy {
  private readonly clients = new Map<string, ClientProxy | ClientGrpcProxy>();
  private readonly grpcServices = new Map<string, GrpcServiceMethods>();
  private readonly grpcConfigs: GrpcConnectionConfig[];
  private readonly transportConnections: Partial<Record<string, TcpConnectionConfig>>;
  private readonly timeoutMs: number;

  constructor(
    private readonly spec: NestprobeSpec,
    connections: ProxyConnections = {},
    timeoutMs?: number,
  ) {
    this.grpcConfigs = connections.grpc ?? [];
    this.transportConnections = connections.transports ?? {};
    this.timeoutMs = timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async execute(request: ExecuteRequest): Promise<ExecuteResponse> {
    const contract = this.spec.contracts.find(c => c.id === request.contractId);
    if (!contract) {
      return {
        success: false,
        error: { message: `Contract "${request.contractId}" not found` },
        durationMs: 0,
      };
    }

    if (contract.transport === 'grpc') {
      return this.executeGrpc(contract, request.payload, request.metadata);
    }

    if (contract.patternType === 'event') {
      return this.executeEvent(contract, request.payload);
    }

    return this.executeMessage(contract, request.payload);
  }

  private async executeGrpc(
    contract: ContractEntry,
    payload: Record<string, unknown>,
    metadata?: Record<string, string>,
  ): Promise<ExecuteResponse> {
    const start = performance.now();
    try {
      const service = await this.getOrCreateGrpcService(contract);
      if (!service) {
        return {
          success: false,
          error: { message: 'gRPC connection not configured for this service', code: 'NO_CONFIG' },
          durationMs: 0,
        };
      }

      const pattern = contract.pattern as Record<string, string>;
      const rpcName = pattern.rpc;
      const methodName = rpcName.charAt(0).toLowerCase() + rpcName.slice(1);
      const method = service[methodName];

      if (typeof method !== 'function') {
        return {
          success: false,
          error: { message: `gRPC method "${methodName}" not found on service "${pattern.service}"`, code: 'METHOD_NOT_FOUND' },
          durationMs: Math.round(performance.now() - start),
        };
      }

      let grpcMetadata: unknown = undefined;
      if (metadata && Object.keys(metadata).length > 0) {
        const { Metadata } = await import('@grpc/grpc-js');
        const meta = new Metadata();
        for (const [key, value] of Object.entries(metadata)) {
          meta.add(key, value);
        }
        grpcMetadata = meta;
      }

      const result$ = (grpcMetadata
        ? method.call(service, payload, grpcMetadata)
        : method.call(service, payload)
      ) as Observable<unknown>;
      const result = await firstValueFrom(result$.pipe(timeout(this.timeoutMs)));

      return {
        success: true,
        data: result,
        durationMs: Math.round(performance.now() - start),
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: parseRpcError(error as Record<string, unknown>),
        durationMs: Math.round(performance.now() - start),
      };
    }
  }

  private async executeMessage(
    contract: ContractEntry,
    payload: Record<string, unknown>,
  ): Promise<ExecuteResponse> {
    const start = performance.now();
    try {
      const client = await this.getOrCreateClient(contract.transport);
      const result = await firstValueFrom(
        client.send(contract.pattern, payload).pipe(timeout(this.timeoutMs)),
      );
      return {
        success: true,
        data: result,
        durationMs: Math.round(performance.now() - start),
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: parseRpcError(error as Record<string, unknown>),
        durationMs: Math.round(performance.now() - start),
      };
    }
  }

  private async executeEvent(
    contract: ContractEntry,
    payload: Record<string, unknown>,
  ): Promise<ExecuteResponse> {
    const start = performance.now();
    try {
      const client = await this.getOrCreateClient(contract.transport);
      await firstValueFrom(client.emit(contract.pattern, payload));
      return {
        success: true,
        data: '(event emitted — fire and forget)',
        durationMs: Math.round(performance.now() - start),
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: parseRpcError(error as Record<string, unknown>),
        durationMs: Math.round(performance.now() - start),
      };
    }
  }

  private async getOrCreateGrpcService(contract: ContractEntry): Promise<GrpcServiceMethods | null> {
    const pattern = contract.pattern as Record<string, string>;
    const serviceName = pattern.service;

    const cached = this.grpcServices.get(serviceName);
    if (cached) return cached;

    const grpcConfig = this.findGrpcConfigForService(contract);
    if (!grpcConfig) return null;

    const packages = Array.isArray(grpcConfig.package) ? grpcConfig.package : [grpcConfig.package];
    const protoPaths = Array.isArray(grpcConfig.protoPath) ? grpcConfig.protoPath : [grpcConfig.protoPath];

    const cacheKey = 'grpc-client-' + grpcConfig.url;
    let grpcClient = this.clients.get(cacheKey) as ClientGrpcProxy | undefined;

    if (!grpcClient) {
      grpcClient = ClientProxyFactory.create({
        transport: Transport.GRPC,
        options: {
          package: packages.length === 1 ? packages[0] : packages,
          protoPath: protoPaths.length === 1 ? protoPaths[0] : protoPaths,
          url: grpcConfig.url,
        },
      }) as unknown as ClientGrpcProxy;
      this.clients.set(cacheKey, grpcClient);
    }

    const service = grpcClient.getService<GrpcServiceMethods>(serviceName);
    this.grpcServices.set(serviceName, service);
    return service;
  }

  /**
   * Finds the gRPC config that serves the requested service.
   * Matches by lowercasing and checking if the service name starts with the package name.
   * Falls back to first config if no match.
   */
  private findGrpcConfigForService(contract: ContractEntry): GrpcConnectionConfig | null {
    if (this.grpcConfigs.length === 0) return null;
    if (this.grpcConfigs.length === 1) return this.grpcConfigs[0];

    const pattern = contract.pattern as Record<string, string>;
    const serviceLower = (pattern.service ?? '').toLowerCase();

    for (const config of this.grpcConfigs) {
      const packages = Array.isArray(config.package) ? config.package : [config.package];
      for (const pkg of packages) {
        if (serviceLower.startsWith(pkg.toLowerCase())) return config;
      }
    }

    return this.grpcConfigs[0];
  }

  private async getOrCreateClient(transport: TransportType): Promise<ClientProxy> {
    const existing = this.clients.get(transport);
    if (existing) return existing as ClientProxy;

    const conn = this.transportConnections[transport]
      ?? { host: '127.0.0.1', port: defaultPort(transport) };

    const client = ClientProxyFactory.create({
      transport: this.toNestTransport(transport),
      options: { host: conn.host, port: conn.port },
    } as Record<string, unknown>);

    await client.connect();
    this.clients.set(transport, client);
    return client;
  }

  private toNestTransport(transport: TransportType): Transport {
    const map: Record<TransportType, Transport> = {
      tcp: Transport.TCP, redis: Transport.REDIS, nats: Transport.NATS,
      mqtt: Transport.MQTT, grpc: Transport.GRPC, kafka: Transport.KAFKA, rmq: Transport.RMQ,
    };
    return map[transport];
  }

  async close(): Promise<void> {
    for (const client of this.clients.values()) {
      await client.close();
    }
    this.clients.clear();
    this.grpcServices.clear();
  }
}
