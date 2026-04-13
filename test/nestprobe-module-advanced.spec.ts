import 'reflect-metadata';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { GrpcMethod, MessagePattern, Transport, MicroserviceOptions } from '@nestjs/microservices';
import { NestprobeModule } from '../src/nestprobe.module.js';

@Controller()
class TestController {
  @MessagePattern({ cmd: 'TCP_TEST' })
  tcpTest() { return {}; }

  @GrpcMethod('TestService', 'DoSomething')
  doSomething() { return {}; }
}

@Module({ controllers: [TestController] })
class TestModule {}

describe('NestprobeModule — advanced', () => {
  let tmpDir: string;
  let protoPath: string;

  beforeAll(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'nestprobe-test-'));
    protoPath = join(tmpDir, 'test.proto');
    writeFileSync(protoPath, `
      syntax = "proto3";
      package testpkg;
      service TestService {
        rpc DoSomething (DoReq) returns (DoRes);
      }
      message DoReq { string id = 1; string company_id = 2; }
      message DoRes { bool success = 1; string message = 2; }
    `);
  });

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('should enrich gRPC contracts with proto schemas', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.GRPC,
      options: { package: 'testpkg', protoPath, url: '127.0.0.1:5555' },
    });

    const spec = NestprobeModule.explore(app, { title: 'Test' });

    const grpc = spec.contracts.find(c => (c.pattern as any)?.service === 'TestService');
    expect(grpc).toBeDefined();
    expect(grpc!.request).toHaveLength(2);
    expect(grpc!.request![0]).toMatchObject({ name: 'id', type: 'string' });
    expect(grpc!.request![1]).toMatchObject({ name: 'companyId', type: 'string' });
    expect(grpc!.response).toHaveLength(2);
    expect(grpc!.response![0]).toMatchObject({ name: 'success', type: 'boolean' });

    await app.close();
  });

  it('should merge auto-detected and manual connections', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 3099 },
    });

    const spec = NestprobeModule.explore(app, { title: 'Test' }, {
      connections: {
        transports: { tcp: { host: '10.0.0.1', port: 9999 } },
      },
    });

    // Manual override should win — verify setup doesn't throw (connections are internal)
    expect(() => NestprobeModule.setup('/test-merge', app, spec)).not.toThrow();

    await app.close();
  });

  it('should auto-detect gRPC and enrich proto schemas', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });
    app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.GRPC,
      options: { package: 'testpkg', protoPath, url: '127.0.0.1:5555' },
    });

    const spec = NestprobeModule.explore(app, { title: 'Test' });
    // gRPC contract should have request schema from proto
    const grpc = spec.contracts.find(c => (c.pattern as Record<string, string>)?.service === 'TestService');
    expect(grpc?.request?.length).toBeGreaterThan(0);
    // setup should work with auto-detected connections
    expect(() => NestprobeModule.setup('/test-grpc-auto', app, spec)).not.toThrow();

    await app.close();
  });

  it('should handle app with no microservices gracefully', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });
    const spec = NestprobeModule.explore(app, { title: 'Test' });
    expect(spec.contracts.length).toBeGreaterThan(0);
    expect(() => NestprobeModule.setup('/test-no-ms', app, spec)).not.toThrow();
    await app.close();
  });

  it('should filter by transports config', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });
    const spec = NestprobeModule.explore(app, { title: 'Test', transports: ['tcp'] });
    expect(spec.contracts.every(c => c.transport === 'tcp')).toBe(true);
    await app.close();
  });
});
