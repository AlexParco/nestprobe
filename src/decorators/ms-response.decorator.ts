import { SetMetadata } from '@nestjs/common';

export const MS_RESPONSE_METADATA = 'nestprobe:response';

/**
 * Declares the response DTO type for a microservice handler.
 * Used by Nestprobe to generate the response schema in the UI.
 *
 * @example
 * ```typescript
 * @MsResponse(FindProductResponse)
 * @MessagePattern({ cmd: 'FIND_PRODUCT' })
 * async findProduct(payload: FindProductRequest) { ... }
 * ```
 */
export const MsResponse = (type: new (...args: unknown[]) => unknown): MethodDecorator =>
  SetMetadata(MS_RESPONSE_METADATA, type);
