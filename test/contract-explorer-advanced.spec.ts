import 'reflect-metadata';
import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MessagePattern, EventPattern, GrpcMethod, GrpcStreamMethod, Transport, MicroserviceOptions } from '@nestjs/microservices';
import { ContractExplorer } from '../src/explorer/contract.explorer.js';
import { MsOperation } from '../src/decorators/ms-operation.decorator.js';
import { MsResponse } from '../src/decorators/ms-response.decorator.js';
import { MsProperty } from '../src/decorators/ms-property.decorator.js';

class ProductDto {
  @MsProperty({ description: 'Product name' })
  name!: string;
}

@Controller()
class AdvancedController {
  // No @MsOperation — bare handler
  @MessagePattern({ cmd: 'BARE' })
  bare() { return {}; }

  // Deprecated handler
  @MsOperation({ summary: 'Old method', deprecated: true, tags: ['legacy'] })
  @MessagePattern({ cmd: 'OLD' })
  old() { return {}; }

  // With @MsResponse
  @MsResponse(ProductDto)
  @MessagePattern({ cmd: 'WITH_RESPONSE' })
  withResponse() { return {}; }

  // String pattern
  @MessagePattern('simple.pattern')
  stringPattern() { return {}; }

  // gRPC stream method
  @GrpcStreamMethod('StreamService', 'Watch')
  watch() { return {}; }
}

@Module({ controllers: [AdvancedController] })
class AdvancedModule {}

describe('ContractExplorer — advanced', () => {
  let app: any;

  beforeAll(async () => {
    app = await NestFactory.create(AdvancedModule, { logger: false });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('should discover handler without @MsOperation', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const bare = spec.contracts.find(c => (c.pattern as any)?.cmd === 'BARE');
    expect(bare).toBeDefined();
    expect(bare!.summary).toBeUndefined();
    expect(bare!.tags).toBeUndefined();
  });

  it('should include deprecated flag', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const old = spec.contracts.find(c => (c.pattern as any)?.cmd === 'OLD');
    expect(old!.deprecated).toBe(true);
    expect(old!.tags).toEqual(['legacy']);
  });

  it('should handle string patterns', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const sp = spec.contracts.find(c => c.pattern === 'simple.pattern');
    expect(sp).toBeDefined();
    expect(sp!.patternType).toBe('message');
  });

  it('should detect @GrpcStreamMethod with streaming field', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const stream = spec.contracts.find(c => {
      const p = c.pattern as any;
      return p?.service === 'StreamService' && p?.rpc === 'Watch';
    });
    expect(stream).toBeDefined();
    expect(stream!.transport).toBe('grpc');
    expect(stream!.streaming).toBe('rx_stream');
    expect(stream!.grpcService).toBe('StreamService');
  });

  it('should generate unique IDs for all contracts', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const ids = spec.contracts.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('should set default version when not provided', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    expect(spec.version).toBe('1.0.0');
  });
});
