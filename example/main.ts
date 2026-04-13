import 'reflect-metadata';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { Transport, MicroserviceOptions } from '@nestjs/microservices';
import { AppModule } from './app.module.js';
import { NestprobeModule } from '../src/index.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // TCP microservice
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: { host: '127.0.0.1', port: 3001 },
  });

  // Single gRPC server with MULTIPLE proto files (Ari pattern)
  const protoDir = join(import.meta.dirname, '..', '..', 'example', 'proto');
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: ['inventory', 'product'],
      protoPath: [
        join(protoDir, 'inventory.proto'),
        join(protoDir, 'product.proto'),
      ],
      url: '127.0.0.1:5000',
    },
  });

  // Zero-config: auto-detects everything
  const spec = NestprobeModule.explore(app, {
    title: 'Example Service',
    version: '1.0.0',
    description: 'Demo: TCP + gRPC with multiple protos on one port',
  });

  console.log(`\nDiscovered ${spec.contracts.length} contracts:`);
  for (const c of spec.contracts) {
    const pattern = typeof c.pattern === 'object' ? JSON.stringify(c.pattern) : c.pattern;
    const fields = (c.request || []).map(r => r.name).join(', ');
    console.log(`  [${c.patternType.toUpperCase()}] [${c.transport}] ${pattern} → ${c.controller}.${c.method}() req(${fields})`);
  }

  NestprobeModule.setup('/explorer', app, spec);

  await app.startAllMicroservices();
  await app.listen(3000);

  console.log(`\nNestprobe UI:  http://localhost:3000/explorer`);
  console.log(`TCP: 127.0.0.1:3001 | gRPC: 127.0.0.1:5000 (inventory + product)\n`);
}

bootstrap();
