import { SetMetadata } from '@nestjs/common';

export const MS_OPERATION_METADATA = 'nestprobe:operation';

/** Options for the {@link MsOperation} decorator. */
export interface MsOperationOptions {
  /** Short description shown as the contract title in the UI. */
  summary?: string;
  /** Detailed description shown in the contract detail view. */
  description?: string;
  /** Grouping tags — shown as badges and searchable in the UI. */
  tags?: string[];
  /** Marks the handler as deprecated — shown with strikethrough and warning banner. */
  deprecated?: boolean;
}

/**
 * Documents a microservice handler with metadata for Nestprobe.
 *
 * @example
 * ```typescript
 * @MsOperation({ summary: 'Find product by ID', tags: ['products'] })
 * @MessagePattern({ cmd: 'FIND_PRODUCT' })
 * async findProduct(payload: FindProductRequest) { ... }
 * ```
 */
export const MsOperation = (options: MsOperationOptions): MethodDecorator =>
  SetMetadata(MS_OPERATION_METADATA, options);
