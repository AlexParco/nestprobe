import 'reflect-metadata';
import { extractSchema } from '../src/explorer/schema.extractor.js';
import { MsProperty } from '../src/decorators/ms-property.decorator.js';

describe('Schema Extractor — advanced', () => {
  describe('@MsProperty type override', () => {
    class CustomDto {
      @MsProperty({ type: 'ObjectId', description: 'Mongo ID' })
      id!: string;

      @MsProperty({ type: 'ISO8601' })
      createdAt!: Date;
    }

    it('should use explicit type over reflected type', () => {
      const schema = extractSchema(CustomDto);
      expect(schema.find(s => s.name === 'id')?.type).toBe('ObjectId');
      expect(schema.find(s => s.name === 'createdAt')?.type).toBe('ISO8601');
    });
  });

  describe('swagger @ApiProperty fallback', () => {
    // Simulate swagger metadata without actually importing @nestjs/swagger
    class SwaggerDto {
      name!: string;
      count!: number;
    }

    beforeAll(() => {
      // Simulate swagger metadata
      Reflect.defineMetadata(
        'swagger/apiModelPropertiesArray',
        [':name', ':count'],
        SwaggerDto,
      );
      Reflect.defineMetadata(
        'swagger/apiModelProperties',
        { description: 'The name', type: 'string', required: true, example: 'John' },
        SwaggerDto.prototype,
        'name',
      );
      Reflect.defineMetadata(
        'swagger/apiModelProperties',
        { description: 'The count', type: 'number', required: false },
        SwaggerDto.prototype,
        'count',
      );
    });

    it('should read swagger property metadata as fallback', () => {
      const schema = extractSchema(SwaggerDto);
      expect(schema).toHaveLength(2);

      const name = schema.find(s => s.name === 'name')!;
      expect(name.description).toBe('The name');
      expect(name.example).toBe('John');
      expect(name.required).toBe(true);

      const count = schema.find(s => s.name === 'count')!;
      expect(count.description).toBe('The count');
      expect(count.required).toBe(false);
    });
  });

  describe('@MsProperty takes priority over swagger', () => {
    class MixedDto {
      @MsProperty({ description: 'From MsProperty', example: 'ms-example' })
      field!: string;
    }

    beforeAll(() => {
      Reflect.defineMetadata(
        'swagger/apiModelPropertiesArray',
        [':field'],
        MixedDto,
      );
      Reflect.defineMetadata(
        'swagger/apiModelProperties',
        { description: 'From Swagger', example: 'swagger-example' },
        MixedDto.prototype,
        'field',
      );
    });

    it('should prefer @MsProperty over @ApiProperty', () => {
      const schema = extractSchema(MixedDto);
      const field = schema.find(s => s.name === 'field')!;
      expect(field.description).toBe('From MsProperty');
      expect(field.example).toBe('ms-example');
    });
  });

  describe('deeply nested arrays', () => {
    class Variant {
      @MsProperty({ description: 'Variant name' })
      name!: string;
    }

    class Product {
      @MsProperty()
      title!: string;

      @MsProperty({ isArray: true, items: Variant })
      variants!: Variant[];
    }

    class Catalog {
      @MsProperty({ isArray: true, items: Product })
      products!: Product[];
    }

    it('should handle two levels of nested arrays', () => {
      const schema = extractSchema(Catalog);
      const products = schema.find(s => s.name === 'products')!;
      expect(products.isArray).toBe(true);
      expect(products.children).toHaveLength(2);

      const variants = products.children!.find(s => s.name === 'variants')!;
      expect(variants.isArray).toBe(true);
      expect(variants.children).toHaveLength(1);
      expect(variants.children![0].name).toBe('name');
    });
  });
});
