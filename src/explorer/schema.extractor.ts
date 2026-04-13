import 'reflect-metadata';
import { MS_PROPERTY_METADATA } from '../decorators/index.js';
import type { MsPropertyOptions } from '../decorators/index.js';
import type { ContractParam } from '../interfaces/index.js';

/** Swagger @ApiProperty metadata key */
const SWAGGER_METADATA = 'swagger/apiModelProperties';
const SWAGGER_METADATA_FACTORY = 'swagger/apiModelPropertiesArray';

/**
 * Extracts a schema (list of {@link ContractParam}) from a DTO class by reading:
 * 1. `@MsProperty()` metadata (nestprobe native)
 * 2. `@ApiProperty()` metadata (swagger fallback)
 * 3. `reflect-metadata` design:type (TypeScript emitted)
 *
 * @param dtoClass - The DTO class to extract schema from. Returns `[]` if undefined.
 * @param seen - Internal set for circular reference detection. Do not pass manually.
 * @returns Array of {@link ContractParam} describing each field.
 */
export function extractSchema(dtoClass: Function | undefined, seen = new Set<Function>()): ContractParam[] {
  if (!dtoClass || typeof dtoClass !== 'function') return [];
  // Prevent infinite recursion on circular references
  if (seen.has(dtoClass)) return [];
  seen.add(dtoClass);

  const params: ContractParam[] = [];
  const instance = Object.create(dtoClass.prototype as object);

  // Source 1: @MsProperty metadata
  const msProps: Record<string, MsPropertyOptions> | undefined =
    Reflect.getMetadata(MS_PROPERTY_METADATA, dtoClass);

  // Source 2: Swagger @ApiProperty metadata (array of property names)
  const swaggerKeys: string[] | undefined =
    Reflect.getMetadata(SWAGGER_METADATA_FACTORY, dtoClass);

  // Collect all known property names
  const knownKeys = new Set<string>();

  if (msProps) {
    for (const key of Object.keys(msProps)) knownKeys.add(key);
  }

  if (swaggerKeys) {
    for (const raw of swaggerKeys) {
      const key = raw.startsWith(':') ? raw.slice(1) : raw;
      knownKeys.add(key);
    }
  }

  // Fallback: check instance own property names from class fields
  for (const key of Object.getOwnPropertyNames(instance)) {
    knownKeys.add(key);
  }

  for (const key of knownKeys) {
    const msOpts = msProps?.[key];

    // Swagger per-property metadata
    const swaggerOpts: Record<string, unknown> | undefined =
      Reflect.getMetadata(SWAGGER_METADATA, dtoClass.prototype, key);

    // reflect-metadata type
    const designType: Function | undefined =
      Reflect.getMetadata('design:type', dtoClass.prototype, key);

    const isArray = msOpts?.isArray ?? (swaggerOpts?.isArray as boolean) ?? designType === Array;
    const itemsClass = msOpts?.items ?? (swaggerOpts?.type as Function | undefined);

    const typeName = resolveTypeName(designType, isArray, itemsClass);

    const param: ContractParam = {
      name: key,
      type: msOpts?.type ?? typeName,
      required: msOpts?.required ?? (swaggerOpts?.required as boolean) ?? true,
      description: msOpts?.description ?? (swaggerOpts?.description as string),
      example: msOpts?.example ?? swaggerOpts?.example,
      isArray,
    };

    // Resolve children for nested objects or array of objects
    if (isArray && itemsClass && !isPrimitive(itemsClass)) {
      // Array of objects: items class defines children
      param.children = extractSchema(itemsClass, new Set(seen));
    } else if (designType && !isPrimitive(designType) && !isArray) {
      // Nested object
      param.children = extractSchema(designType, new Set(seen));
    }

    params.push(param);
  }

  return params;
}

function resolveTypeName(type: Function | undefined, isArray: boolean, itemsClass?: Function): string {
  if (isArray) {
    if (itemsClass && !isPrimitive(itemsClass)) return itemsClass.name + '[]';
    if (itemsClass) return resolveSimpleType(itemsClass) + '[]';
    return 'array';
  }
  return resolveSimpleType(type);
}

function resolveSimpleType(type: Function | undefined): string {
  if (!type) return 'unknown';
  const name = type.name;
  switch (name) {
    case 'String': return 'string';
    case 'Number': return 'number';
    case 'Boolean': return 'boolean';
    case 'Array': return 'array';
    case 'Object': return 'object';
    case 'Date': return 'Date';
    default: return name;
  }
}

const PRIMITIVES = new Set<Function>([String, Number, Boolean, Date, Array, Object]);

function isPrimitive(type: Function): boolean {
  return PRIMITIVES.has(type);
}
