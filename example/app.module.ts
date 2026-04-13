import { Module, ValidationPipe } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { RpcException } from '@nestjs/microservices';
import type { ValidationError } from 'class-validator';
import { ProductController } from './product.controller.js';
import { OrderController } from './order.controller.js';
import { InventoryController } from './inventory.controller.js';
import { ProductGrpcController } from './product-grpc.controller.js';

function flattenErrors(errors: ValidationError[], parent = ''): string[] {
  const messages: string[] = [];
  for (const err of errors) {
    const field = parent ? `${parent}.${err.property}` : err.property;
    if (err.constraints) {
      messages.push(...Object.values(err.constraints).map(msg => `${field}: ${msg}`));
    }
    if (err.children?.length) {
      messages.push(...flattenErrors(err.children, field));
    }
  }
  return messages;
}

@Module({
  controllers: [ProductController, OrderController, InventoryController, ProductGrpcController],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        transform: true,
        exceptionFactory: (errors) => new RpcException({
          statusCode: 400,
          error: 'Validation Error',
          message: flattenErrors(errors),
        }),
      }),
    },
  ],
})
export class AppModule {}
