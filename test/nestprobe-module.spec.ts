import 'reflect-metadata';
import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MessagePattern, EventPattern, Transport, MicroserviceOptions, Payload } from '@nestjs/microservices';
import { NestprobeModule } from '../src/nestprobe.module.js';
import { MsOperation } from '../src/decorators/ms-operation.decorator.js';
import { MsProperty } from '../src/decorators/ms-property.decorator.js';

class FindDto {
  @MsProperty({ description: 'The ID', example: 'abc' })
  id!: string;
}

@Controller()
class TestController {
  @MsOperation({ summary: 'Find item' })
  @MessagePattern({ cmd: 'FIND' })
  find(@Payload() dto: FindDto) { return { id: dto.id }; }

  @EventPattern('item.created')
  onCreated() {}
}

@Module({ controllers: [TestController] })
class TestModule {}

describe('NestprobeModule', () => {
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

  describe('explore()', () => {
    it('should return a valid NestprobeSpec', () => {
      const spec = NestprobeModule.explore(app, { title: 'Test Service', version: '1.0.0' });
      expect(spec.title).toBe('Test Service');
      expect(spec.version).toBe('1.0.0');
      expect(spec.contracts.length).toBeGreaterThanOrEqual(2);
      expect(spec.generatedAt).toBeDefined();
    });

    it('should discover DTO schemas via @MsProperty', () => {
      const spec = NestprobeModule.explore(app, { title: 'Test' });
      const find = spec.contracts.find(c => (c.pattern as any)?.cmd === 'FIND');
      expect(find?.request).toHaveLength(1);
      expect(find!.request![0]).toMatchObject({ name: 'id', type: 'string', description: 'The ID' });
    });

    it('should auto-detect connections without errors', () => {
      const spec = NestprobeModule.explore(app, { title: 'Test' });
      // Connections are stored internally via WeakMap — verify setup doesn't throw
      expect(() => NestprobeModule.setup('/test-detect', app, spec)).not.toThrow();
    });
  });

  describe('setup()', () => {
    it('should register HTTP routes on the app', () => {
      const spec = NestprobeModule.explore(app, { title: 'Test' });
      // Should not throw
      expect(() => NestprobeModule.setup('/test-explorer', app, spec)).not.toThrow();
    });
  });
});
