import 'reflect-metadata';
import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MessagePattern, Transport, MicroserviceOptions } from '@nestjs/microservices';
import { detectConnections } from '../src/explorer/connection.detector.js';

@Controller()
class StubController {
  @MessagePattern({ cmd: 'STUB' })
  stub() { return {}; }
}

@Module({ controllers: [StubController] })
class StubModule {}

describe('Connection Detector', () => {
  it('should detect TCP connection', async () => {
    const app = await NestFactory.create(StubModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.TCP,
      options: { host: '10.0.0.1', port: 4000 },
    });

    const result = detectConnections(app);
    expect(result.transports?.tcp).toEqual({ host: '10.0.0.1', port: 4000 });
    expect(result.grpc).toEqual([]);

    await app.close();
  });

  it('should detect gRPC connection', async () => {
    const app = await NestFactory.create(StubModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.GRPC,
      options: {
        package: 'mypackage',
        protoPath: '/path/to/proto.proto',
        url: '127.0.0.1:5000',
      },
    });

    const result = detectConnections(app);
    expect(result.grpc).toHaveLength(1);
    expect(result.grpc![0]).toEqual({
      url: '127.0.0.1:5000',
      package: 'mypackage',
      protoPath: '/path/to/proto.proto',
    });

    await app.close();
  });

  it('should detect multiple gRPC connections', async () => {
    const app = await NestFactory.create(StubModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.GRPC,
      options: { package: 'pkg1', protoPath: '/p1.proto', url: ':5000' },
    });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.GRPC,
      options: { package: 'pkg2', protoPath: '/p2.proto', url: ':5001' },
    });

    const result = detectConnections(app);
    expect(result.grpc).toHaveLength(2);
    expect(result.grpc![0].package).toBe('pkg1');
    expect(result.grpc![1].package).toBe('pkg2');

    await app.close();
  });

  it('should detect gRPC with multiple packages on one server', async () => {
    const app = await NestFactory.create(StubModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.GRPC,
      options: {
        package: ['inventory', 'product'],
        protoPath: ['/inv.proto', '/prod.proto'],
        url: ':5000',
      },
    });

    const result = detectConnections(app);
    expect(result.grpc).toHaveLength(1);
    expect(result.grpc![0].package).toEqual(['inventory', 'product']);
    expect(result.grpc![0].protoPath).toEqual(['/inv.proto', '/prod.proto']);

    await app.close();
  });

  it('should detect TCP + gRPC together', async () => {
    const app = await NestFactory.create(StubModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.TCP,
      options: { host: '0.0.0.0', port: 3001 },
    });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.GRPC,
      options: { package: 'svc', protoPath: '/s.proto', url: ':5000' },
    });

    const result = detectConnections(app);
    expect(result.transports?.tcp).toEqual({ host: '0.0.0.0', port: 3001 });
    expect(result.grpc).toHaveLength(1);

    await app.close();
  });

  it('should return empty for app with no microservices', async () => {
    const app = await NestFactory.create(StubModule, { logger: false });
    const result = detectConnections(app);
    expect(result.transports).toEqual({});
    expect(result.grpc).toEqual([]);
    await app.close();
  });
});
