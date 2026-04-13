import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { MsOperation } from '../src/index.js';

@Controller()
export class ProductGrpcController {
  @MsOperation({ summary: 'Find product via gRPC', tags: ['product-grpc'] })
  @GrpcMethod('ProductGrpcService', 'FindProduct')
  findProduct(data: { productId: string; companyId: string }) {
    return {
      productId: data.productId,
      name: 'Coca Cola 350ml',
      price: 2500,
      active: true,
      category: 'beverages',
    };
  }
}
