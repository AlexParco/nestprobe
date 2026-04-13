import { Controller, UsePipes, ValidationPipe } from '@nestjs/common';
import { MessagePattern, EventPattern, Payload, RpcException } from '@nestjs/microservices';
import type { ValidationError } from 'class-validator';
import { MsOperation, MsResponse } from '../src/index.js';
import {
  FindProductRequest,
  FindProductResponse,
  CreateProductRequest,
  ListProductsRequest,
} from './dtos.js';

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

const RpcValidationPipe = new ValidationPipe({
  whitelist: true,
  transform: true,
  exceptionFactory: (errors) => new RpcException({
    statusCode: 400,
    error: 'Validation Error',
    message: flattenErrors(errors),
  }),
});

@Controller()
export class ProductController {
  private readonly products = [
    { productId: '507f1f77bcf86cd799439011', name: 'Coca Cola 350ml', price: 2500, active: true },
    { productId: '507f1f77bcf86cd799439012', name: 'Pepsi 350ml', price: 1800, active: true },
    { productId: '507f1f77bcf86cd799439013', name: 'Agua Mineral 500ml', price: 1200, active: false },
  ];

  @MsOperation({ summary: 'Find product by ID', tags: ['products'] })
  @MsResponse(FindProductResponse)
  @UsePipes(RpcValidationPipe)
  @MessagePattern({ cmd: 'FIND_PRODUCT' })
  findProduct(@Payload() payload: FindProductRequest): FindProductResponse {
    const found = this.products.find(p => p.productId === payload.productId);
    if (!found) throw new RpcException({ statusCode: 404, message: `Product "${payload.productId}" not found` });
    return found;
  }

  @MsOperation({ summary: 'Create a new product', tags: ['products'] })
  @UsePipes(RpcValidationPipe)
  @MessagePattern({ cmd: 'CREATE_PRODUCT' })
  createProduct(@Payload() payload: CreateProductRequest) {
    const product = {
      productId: Math.random().toString(36).slice(2),
      name: payload.name,
      price: payload.price,
      active: true,
    };
    this.products.push(product);
    return product;
  }

  @MsOperation({ summary: 'List products with pagination', tags: ['products'] })
  @MessagePattern({ cmd: 'LIST_PRODUCTS' })
  listProducts(@Payload() payload: ListProductsRequest) {
    const page = payload.page ?? 1;
    const limit = payload.limit ?? 20;
    const start = (page - 1) * limit;
    return {
      items: this.products.slice(start, start + limit),
      total: this.products.length,
      page,
      limit,
    };
  }

  @MsOperation({ summary: 'Product price updated event', tags: ['events'] })
  @EventPattern('product.price_updated')
  onPriceUpdated(@Payload() payload: { productId: string; newPrice: number }) {
    const product = this.products.find(p => p.productId === payload.productId);
    if (product) product.price = payload.newPrice;
    console.log(`[Event] Price updated for ${payload.productId}: $${payload.newPrice}`);
  }
}
