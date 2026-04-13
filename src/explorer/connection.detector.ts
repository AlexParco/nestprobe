import type { INestApplication } from '@nestjs/common';
import type { TcpConnectionConfig } from '../interfaces/index.js';
import type { GrpcConnectionConfig, ProxyConnections } from '../proxy/execute.proxy.js';
import { resolveTransportType, defaultPort } from '../utils/index.js';

/**
 * Auto-detects connection configs from microservices registered on the NestJS app.
 * Reads `microserviceConfig` from each registered microservice, which NestJS
 * populates when `app.connectMicroservice()` is called.
 *
 * Supports multiple gRPC servers and single gRPC with multiple proto files.
 *
 * @param app - The NestJS application instance (after `connectMicroservice()` calls).
 * @returns Detected connection configs grouped by transport type.
 */
export function detectConnections(app: INestApplication): ProxyConnections {
  const transports: Partial<Record<string, TcpConnectionConfig>> = {};
  const grpc: GrpcConnectionConfig[] = [];

  const microservices: { microserviceConfig?: { transport?: number; options?: Record<string, unknown> } }[] =
    (app as unknown as Record<string, unknown>).microservices as typeof microservices ?? [];

  if (!Array.isArray(microservices)) return { transports, grpc };

  for (const ms of microservices) {
    const config = ms.microserviceConfig;
    if (!config) continue;

    const transport = resolveTransportType(config.transport);
    if (!transport) continue;

    const opts = config.options ?? {};

    if (transport === 'grpc') {
      grpc.push({
        url: (opts.url as string) ?? '127.0.0.1:5000',
        package: (opts.package as string | string[]) ?? '',
        protoPath: (opts.protoPath as string | string[]) ?? '',
      });
    } else {
      if (!transports[transport]) {
        transports[transport] = {
          host: (opts.host as string) ?? '127.0.0.1',
          port: (opts.port as number) ?? defaultPort(transport),
        };
      }
    }
  }

  return { transports, grpc };
}
