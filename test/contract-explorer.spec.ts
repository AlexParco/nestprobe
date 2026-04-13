import 'reflect-metadata';
import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MessagePattern, EventPattern, GrpcMethod, Transport, MicroserviceOptions } from '@nestjs/microservices';
import { ContractExplorer } from '../src/explorer/contract.explorer.js';
import { MsOperation } from '../src/decorators/ms-operation.decorator.js';

// --- Test controllers ---

@Controller()
class ProductController {
  @MsOperation({ summary: 'Find product', tags: ['products'] })
  @MessagePattern({ cmd: 'FIND_PRODUCT' })
  find() { return {}; }

  @MessagePattern({ cmd: 'LIST_PRODUCTS' })
  list() { return []; }

  @EventPattern('product.created')
  onCreated() {}
}

@Controller()
class InventoryController {
  @MsOperation({ summary: 'Find stock', tags: ['inventory'] })
  @GrpcMethod('InventoryService', 'FindStock')
  findStock() { return {}; }
}

@Module({
  controllers: [ProductController, InventoryController],
})
class TestModule {}

describe('ContractExplorer', () => {
  let app: any;

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 0 },
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('should discover all contracts', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    expect(spec.contracts.length).toBeGreaterThanOrEqual(4);
  });

  it('should set title and version', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'My Service', version: '2.0.0' });
    expect(spec.title).toBe('My Service');
    expect(spec.version).toBe('2.0.0');
  });

  it('should detect MessagePattern contracts', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const find = spec.contracts.find(c => {
      const p = c.pattern as any;
      return p?.cmd === 'FIND_PRODUCT';
    });
    expect(find).toBeDefined();
    expect(find!.patternType).toBe('message');
    expect(find!.controller).toBe('ProductController');
    expect(find!.method).toBe('find');
  });

  it('should detect EventPattern contracts', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const evt = spec.contracts.find(c => c.pattern === 'product.created');
    expect(evt).toBeDefined();
    expect(evt!.patternType).toBe('event');
  });

  it('should detect GrpcMethod contracts', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const grpc = spec.contracts.find(c => {
      const p = c.pattern as any;
      return p?.service === 'InventoryService';
    });
    expect(grpc).toBeDefined();
    expect(grpc!.transport).toBe('grpc');
    expect(grpc!.grpcService).toBe('InventoryService');
  });

  it('should include @MsOperation metadata', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    const find = spec.contracts.find(c => (c.pattern as any)?.cmd === 'FIND_PRODUCT');
    expect(find!.summary).toBe('Find product');
    expect(find!.tags).toEqual(['products']);
  });

  it('should filter by transport', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test', transports: ['grpc'] });
    expect(spec.contracts.every(c => c.transport === 'grpc')).toBe(true);
  });

  it('should set generatedAt timestamp', () => {
    const explorer = new ContractExplorer(app);
    const spec = explorer.explore({ title: 'Test' });
    expect(spec.generatedAt).toBeDefined();
    expect(new Date(spec.generatedAt).getTime()).not.toBeNaN();
  });
});
