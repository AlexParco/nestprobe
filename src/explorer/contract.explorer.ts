import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Reflector, ModulesContainer, MetadataScanner } from '@nestjs/core';
import { MS_OPERATION_METADATA, MS_RESPONSE_METADATA } from '../decorators/index.js';
import type { MsOperationOptions } from '../decorators/index.js';
import type {
  ContractEntry,
  NestprobeConfig,
  NestprobeSpec,
} from '../interfaces/index.js';
import { resolveTransportType } from '../utils/index.js';
import { extractSchema } from './schema.extractor.js';

/** NestJS internal metadata keys for microservice patterns */
const PATTERN_METADATA = 'microservices:pattern';
const PATTERN_HANDLER_METADATA = 'microservices:handler_type';
const TRANSPORT_METADATA = 'microservices:transport';

/**
 * Explores a NestJS application and builds the full Nestprobe spec
 * by discovering all registered microservice handlers.
 *
 * Uses `ModulesContainer` (always available) instead of `DiscoveryService`
 * (which requires explicit module registration).
 *
 * @example
 * ```typescript
 * const explorer = new ContractExplorer(app);
 * const spec = explorer.explore({ title: 'My Service' });
 * ```
 */
export class ContractExplorer {
  private readonly reflector: Reflector;
  private readonly modulesContainer: ModulesContainer;
  private readonly scanner: MetadataScanner;

  constructor(private readonly app: INestApplication) {
    this.reflector = this.app.get(Reflector);
    this.modulesContainer = this.app.get(ModulesContainer);
    this.scanner = new MetadataScanner();
  }

  explore(config: NestprobeConfig): NestprobeSpec {
    const contracts: ContractEntry[] = [];

    // Iterate all modules → all controllers
    for (const nestModule of this.modulesContainer.values()) {
      for (const wrapper of nestModule.controllers.values()) {
        const { instance } = wrapper;
        if (!instance || !Object.getPrototypeOf(instance)) continue;

        const prototype = Object.getPrototypeOf(instance) as object;
        const controllerName = instance.constructor.name;

        const methods = this.scanner.getAllMethodNames(prototype);

        for (const methodName of methods) {
          const handler = (prototype as Record<string, Function>)[methodName];
          if (!handler) continue;

          const entry = this.extractContract(handler, prototype, controllerName, methodName, config);
          if (entry) contracts.push(entry);
        }
      }
    }

    return {
      title: config.title,
      version: config.version ?? '1.0.0',
      description: config.description,
      generatedAt: new Date().toISOString(),
      contracts,
    };
  }

  private extractContract(
    handler: Function,
    prototype: object,
    controller: string,
    method: string,
    config: NestprobeConfig,
  ): ContractEntry | null {
    // Read the pattern metadata set by @MessagePattern or @EventPattern
    const patterns: unknown[] | undefined =
      Reflect.getMetadata(PATTERN_METADATA, handler);

    if (!patterns || patterns.length === 0) return null;

    const pattern = patterns[0];

    // Determine if it's a message (request-response) or event (fire-and-forget)
    // handler_type: 1 = MessagePattern (request-response), 2 = EventPattern (fire-and-forget)
    const handlerType: number | undefined =
      Reflect.getMetadata(PATTERN_HANDLER_METADATA, handler);
    const patternType = handlerType === 2 ? 'event' : 'message';

    // Transport
    const transportMeta: number | undefined =
      Reflect.getMetadata(TRANSPORT_METADATA, handler);
    const transport = resolveTransportType(transportMeta) ?? 'tcp';

    // Filter by configured transports
    if (config.transports && !config.transports.includes(transport)) return null;

    // @MsOperation metadata
    const operation: MsOperationOptions | undefined =
      this.reflector.get(MS_OPERATION_METADATA, handler);

    // DTO types via reflect-metadata (stored on prototype + method name, not the fn itself)
    const paramTypes: Function[] | undefined =
      Reflect.getMetadata('design:paramtypes', prototype, method);
    const requestDto = paramTypes?.[0];

    // @MsResponse metadata or return type
    const responseDto: Function | undefined =
      this.reflector.get(MS_RESPONSE_METADATA, handler) ??
      Reflect.getMetadata('design:returntype', prototype, method);

    const id = `${controller}.${method}`;

    // Extract gRPC-specific fields from pattern
    const patternObj = transport === 'grpc' && pattern && typeof pattern === 'object'
      ? pattern as Record<string, unknown>
      : undefined;
    const grpcService = patternObj?.service as string | undefined;
    const streaming = patternObj?.streaming as string | undefined;

    return {
      id,
      pattern,
      patternType,
      transport,
      controller,
      method,
      grpcService,
      streaming,
      summary: operation?.summary,
      description: operation?.description,
      tags: operation?.tags,
      deprecated: operation?.deprecated,
      request: extractSchema(requestDto),
      response: extractSchema(isWrapperType(responseDto) ? undefined : responseDto),
    };
  }
}

/** Types that should not be used for schema extraction (wrappers, not actual DTOs). */
function isWrapperType(type: Function | undefined): boolean {
  if (!type) return true;
  return [Promise, Object, Function].includes(type as typeof Object);
}
