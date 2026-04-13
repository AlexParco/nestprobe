import 'reflect-metadata';
import { MsOperation, MS_OPERATION_METADATA } from '../src/decorators/ms-operation.decorator.js';
import { MsProperty, MS_PROPERTY_METADATA } from '../src/decorators/ms-property.decorator.js';
import { MsResponse, MS_RESPONSE_METADATA } from '../src/decorators/ms-response.decorator.js';

describe('Decorators', () => {
  describe('@MsOperation', () => {
    class TestController {
      @MsOperation({ summary: 'Test op', description: 'Detailed', tags: ['test'], deprecated: true })
      handler() {}

      @MsOperation({ summary: 'Minimal' })
      minimal() {}
    }

    it('should store operation metadata on the method', () => {
      const meta = Reflect.getMetadata(MS_OPERATION_METADATA, TestController.prototype.handler);
      expect(meta).toEqual({
        summary: 'Test op',
        description: 'Detailed',
        tags: ['test'],
        deprecated: true,
      });
    });

    it('should store partial options', () => {
      const meta = Reflect.getMetadata(MS_OPERATION_METADATA, TestController.prototype.minimal);
      expect(meta).toEqual({ summary: 'Minimal' });
    });
  });

  describe('@MsProperty', () => {
    class TestDto {
      @MsProperty({ description: 'ID', example: '123', required: true })
      id!: string;

      @MsProperty({ description: 'Name', required: false })
      name!: string;

      @MsProperty({ isArray: true, items: class Item {} })
      items!: any[];
    }

    it('should store all properties in a single metadata key on the class', () => {
      const meta = Reflect.getMetadata(MS_PROPERTY_METADATA, TestDto);
      expect(meta).toBeDefined();
      expect(Object.keys(meta)).toEqual(['id', 'name', 'items']);
    });

    it('should store description and example', () => {
      const meta = Reflect.getMetadata(MS_PROPERTY_METADATA, TestDto);
      expect(meta.id).toMatchObject({ description: 'ID', example: '123', required: true });
    });

    it('should store isArray and items', () => {
      const meta = Reflect.getMetadata(MS_PROPERTY_METADATA, TestDto);
      expect(meta.items.isArray).toBe(true);
      expect(meta.items.items).toBeDefined();
    });
  });

  describe('@MsResponse', () => {
    class ResponseDto {}

    class TestController {
      @MsResponse(ResponseDto)
      handler() {}
    }

    it('should store response type on the method', () => {
      const meta = Reflect.getMetadata(MS_RESPONSE_METADATA, TestController.prototype.handler);
      expect(meta).toBe(ResponseDto);
    });
  });
});
