import { Controller } from '@nestjs/common';
import { MessagePattern, EventPattern, Payload } from '@nestjs/microservices';
import { MsOperation } from '../src/index.js';
import { CreateOrderRequest } from './dtos.js';

@Controller()
export class OrderController {
  @MsOperation({ summary: 'Create a new order', tags: ['orders'] })
  @MessagePattern({ cmd: 'CREATE_ORDER' })
  createOrder(@Payload() payload: CreateOrderRequest) {
    return {
      orderId: 'ORD-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
      companyId: payload.companyId,
      items: payload.items,
      total: payload.total,
      status: 'CREATED',
      createdAt: new Date().toISOString(),
    };
  }

  @MsOperation({ summary: 'Order completed event', tags: ['events'], deprecated: true })
  @EventPattern('order.completed')
  onOrderCompleted(@Payload() payload: { orderId: string }) {
    console.log(`[Event] Order completed: ${payload.orderId}`);
  }
}
