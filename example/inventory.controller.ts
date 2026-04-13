import { Controller } from '@nestjs/common';
import { GrpcMethod, GrpcStreamMethod, RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import type { Metadata } from '@grpc/grpc-js';
import { Observable, interval, map, take } from 'rxjs';
import { MsOperation } from '../src/index.js';

interface FindStockRequest {
  productId: string;
  warehouseId: string;
  companyId: string;
}

interface UpdateStockRequest {
  productId: string;
  warehouseId: string;
  quantity: number;
  companyId: string;
}

@Controller()
export class InventoryController {
  private readonly stocks = [
    { productId: 'P001', warehouseId: 'WH01', quantity: 150, unitCost: 1200 },
    { productId: 'P002', warehouseId: 'WH01', quantity: 80, unitCost: 2500 },
    { productId: 'P001', warehouseId: 'WH02', quantity: 45, unitCost: 1200 },
  ];

  @MsOperation({ summary: 'Find stock for a product in a warehouse', tags: ['inventory'] })
  @GrpcMethod('InventoryService', 'FindStock')
  findStock(data: FindStockRequest, metadata: Metadata) {
    if (metadata) {
      const auth = metadata.get('authorization');
      const traceId = metadata.get('x-trace-id');
      if (auth.length || traceId.length) {
        console.log(`[gRPC metadata] authorization=${auth[0] ?? '-'}, x-trace-id=${traceId[0] ?? '-'}`);
      }
    }
    const stock = this.stocks.find(
      s => s.productId === data.productId && s.warehouseId === data.warehouseId,
    );
    if (!stock) {
      throw new RpcException({
        code: GrpcStatus.NOT_FOUND,
        message: `Stock not found for product "${data.productId}" in warehouse "${data.warehouseId}"`,
      });
    }
    return stock;
  }

  @MsOperation({ summary: 'Update stock quantity', tags: ['inventory'] })
  @GrpcMethod('InventoryService', 'UpdateStock')
  updateStock(data: UpdateStockRequest) {
    const stock = this.stocks.find(
      s => s.productId === data.productId && s.warehouseId === data.warehouseId,
    );
    if (stock) {
      stock.quantity = data.quantity;
      return { success: true, newQuantity: stock.quantity };
    }
    return { success: false, newQuantity: 0 };
  }

  @MsOperation({ summary: 'Watch stock changes in real-time (server stream)', tags: ['inventory', 'streaming'] })
  @GrpcStreamMethod('InventoryService', 'WatchStock')
  watchStock(data: Observable<FindStockRequest>): Observable<any> {
    // Simulates streaming stock updates every second for 5 ticks
    return interval(1000).pipe(
      take(5),
      map(i => ({
        productId: 'P001',
        warehouseId: 'WH01',
        quantity: 150 + i,
        unitCost: 1200,
      })),
    );
  }
}
