import 'reflect-metadata';

export const MS_PROPERTY_METADATA = 'nestprobe:properties';

/** Options for the {@link MsProperty} decorator. */
export interface MsPropertyOptions {
  /** Human-readable description shown in the schema view. */
  description?: string;
  /** Example value used to pre-populate the Execute payload. */
  example?: unknown;
  /** Whether this field is required. Defaults to `true`. */
  required?: boolean;
  /** Override the auto-detected TypeScript type (e.g. 'ObjectId', 'ISO8601'). */
  type?: string;
  /** Mark as array. Use with `items` for typed array of objects. */
  isArray?: boolean;
  /** DTO class for array items or nested object type. Used to generate children schema. */
  items?: Function;
}

/**
 * Documents a DTO property for Nestprobe schema generation.
 * If the project already uses @ApiProperty from @nestjs/swagger, that metadata
 * is also read as a fallback — this decorator is only needed for projects
 * that don't use swagger.
 *
 * @example
 * ```typescript
 * class FindProductRequest {
 *   @MsProperty({ description: 'Product ID', example: '507f...' })
 *   productId: string;
 * }
 * ```
 */
export function MsProperty(options: MsPropertyOptions = {}): PropertyDecorator {
  return (target: object, propertyKey: string | symbol) => {
    const existing: Record<string, MsPropertyOptions> =
      Reflect.getMetadata(MS_PROPERTY_METADATA, target.constructor) ?? {};

    existing[String(propertyKey)] = options;

    Reflect.defineMetadata(MS_PROPERTY_METADATA, existing, target.constructor);
  };
}
