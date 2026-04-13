import 'reflect-metadata';
import { extractSchema } from '../src/explorer/schema.extractor.js';
import { MsProperty } from '../src/decorators/ms-property.decorator.js';

describe('Schema Extractor', () => {
  describe('basic types', () => {
    class BasicDto {
      @MsProperty({ description: 'A string field', example: 'hello' })
      name!: string;

      @MsProperty({ description: 'A number field', example: 42 })
      count!: number;

      @MsProperty({ description: 'A boolean field', example: true })
      active!: boolean;
    }

    it('should extract all decorated properties', () => {
      const schema = extractSchema(BasicDto);
      expect(schema).toHaveLength(3);
    });

    it('should extract name, type, description, example', () => {
      const schema = extractSchema(BasicDto);
      expect(schema[0]).toMatchObject({
        name: 'name',
        type: 'string',
        description: 'A string field',
        example: 'hello',
        required: true,
      });
    });

    it('should resolve TypeScript types from reflect-metadata', () => {
      const schema = extractSchema(BasicDto);
      expect(schema[0].type).toBe('string');
      expect(schema[1].type).toBe('number');
      expect(schema[2].type).toBe('boolean');
    });
  });

  describe('optional fields', () => {
    class OptionalDto {
      @MsProperty({ required: false })
      nickname!: string;

      @MsProperty()
      name!: string;
    }

    it('should mark fields as required by default', () => {
      const schema = extractSchema(OptionalDto);
      const name = schema.find(s => s.name === 'name');
      expect(name?.required).toBe(true);
    });

    it('should mark fields as optional when specified', () => {
      const schema = extractSchema(OptionalDto);
      const nickname = schema.find(s => s.name === 'nickname');
      expect(nickname?.required).toBe(false);
    });
  });

  describe('nested objects', () => {
    class Address {
      @MsProperty({ description: 'Street' })
      street!: string;

      @MsProperty({ description: 'City' })
      city!: string;
    }

    class PersonDto {
      @MsProperty({ description: 'Person name' })
      name!: string;

      @MsProperty({ description: 'Home address' })
      address!: Address;
    }

    it('should recurse into nested DTOs', () => {
      const schema = extractSchema(PersonDto);
      const address = schema.find(s => s.name === 'address');
      expect(address).toBeDefined();
      expect(address?.children).toHaveLength(2);
      expect(address?.children?.[0]).toMatchObject({ name: 'street', type: 'string' });
      expect(address?.children?.[1]).toMatchObject({ name: 'city', type: 'string' });
    });
  });

  describe('arrays', () => {
    class ItemDto {
      @MsProperty({ description: 'Item ID' })
      itemId!: string;

      @MsProperty({ description: 'Quantity', example: 5 })
      quantity!: number;
    }

    class OrderDto {
      @MsProperty({ description: 'Line items', isArray: true, items: ItemDto })
      items!: ItemDto[];

      @MsProperty({ description: 'Tags', isArray: true, type: 'string[]' })
      tags!: string[];
    }

    it('should handle array of objects with children', () => {
      const schema = extractSchema(OrderDto);
      const items = schema.find(s => s.name === 'items');
      expect(items?.isArray).toBe(true);
      expect(items?.children).toHaveLength(2);
      expect(items?.children?.[0]).toMatchObject({ name: 'itemId', type: 'string' });
      expect(items?.children?.[1]).toMatchObject({ name: 'quantity', type: 'number', example: 5 });
    });

    it('should handle array of primitives', () => {
      const schema = extractSchema(OrderDto);
      const tags = schema.find(s => s.name === 'tags');
      expect(tags?.isArray).toBe(true);
      expect(tags?.type).toBe('string[]');
      expect(tags?.children).toBeUndefined();
    });
  });

  describe('circular reference protection', () => {
    class NodeDto {
      @MsProperty()
      value!: string;

      @MsProperty()
      parent!: NodeDto;
    }

    it('should not infinitely recurse', () => {
      const schema = extractSchema(NodeDto);
      const parent = schema.find(s => s.name === 'parent');
      // Should have children from first pass
      expect(parent?.children).toBeDefined();
      // The second level parent should NOT recurse again (circular detected)
      const nested = parent?.children?.find(s => s.name === 'parent');
      // Circular reference stops recursion — no children on the nested level
      expect(nested?.children).toBeUndefined();
    });
  });

  describe('edge cases', () => {
    it('should return empty for undefined', () => {
      expect(extractSchema(undefined)).toEqual([]);
    });

    it('should return empty for null', () => {
      expect(extractSchema(null as any)).toEqual([]);
    });

    it('should return empty for non-function', () => {
      expect(extractSchema('not a class' as any)).toEqual([]);
    });

    it('should return empty for class with no decorators', () => {
      class EmptyDto {}
      expect(extractSchema(EmptyDto)).toEqual([]);
    });
  });
});
