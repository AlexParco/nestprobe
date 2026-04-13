import { parseProtoContent, getGrpcSchemas } from '../src/explorer/proto.parser.js';

describe('Proto Parser', () => {
  const INVENTORY_PROTO = `
    syntax = "proto3";
    package inventory;

    service InventoryService {
      rpc FindStock (FindStockRequest) returns (FindStockResponse);
      rpc UpdateStock (UpdateStockRequest) returns (UpdateStockResponse);
    }

    message FindStockRequest {
      string product_id = 1;
      string warehouse_id = 2;
      string company_id = 3;
    }

    message FindStockResponse {
      string product_id = 1;
      string warehouse_id = 2;
      double quantity = 3;
      double unit_cost = 4;
    }

    message UpdateStockRequest {
      string product_id = 1;
      string warehouse_id = 2;
      double quantity = 3;
      string company_id = 4;
    }

    message UpdateStockResponse {
      bool success = 1;
      double new_quantity = 2;
    }
  `;

  describe('parseProtoContent — basic', () => {
    it('should parse services', () => {
      const result = parseProtoContent(INVENTORY_PROTO);
      expect(result.services).toHaveLength(1);
      expect(result.services[0].name).toBe('InventoryService');
    });

    it('should parse rpcs within services', () => {
      const result = parseProtoContent(INVENTORY_PROTO);
      const rpcs = result.services[0].rpcs;
      expect(rpcs).toHaveLength(2);
      expect(rpcs[0]).toEqual({ name: 'FindStock', requestType: 'FindStockRequest', responseType: 'FindStockResponse' });
      expect(rpcs[1]).toEqual({ name: 'UpdateStock', requestType: 'UpdateStockRequest', responseType: 'UpdateStockResponse' });
    });

    it('should parse messages', () => {
      const result = parseProtoContent(INVENTORY_PROTO);
      expect(result.messages.size).toBe(4);
      expect(result.messages.has('FindStockRequest')).toBe(true);
      expect(result.messages.has('FindStockResponse')).toBe(true);
    });

    it('should parse message fields with correct types', () => {
      const result = parseProtoContent(INVENTORY_PROTO);
      const req = result.messages.get('FindStockRequest')!;
      expect(req.fields).toHaveLength(3);
      expect(req.fields[0]).toMatchObject({ name: 'productId', type: 'string', required: true });
      expect(req.fields[1]).toMatchObject({ name: 'warehouseId', type: 'string', required: true });
      expect(req.fields[2]).toMatchObject({ name: 'companyId', type: 'string', required: true });
    });

    it('should convert snake_case to camelCase', () => {
      const result = parseProtoContent(INVENTORY_PROTO);
      const res = result.messages.get('FindStockResponse')!;
      expect(res.fields[3]).toMatchObject({ name: 'unitCost', type: 'number' });
    });

    it('should map proto types to TypeScript types', () => {
      const result = parseProtoContent(INVENTORY_PROTO);
      const res = result.messages.get('FindStockResponse')!;
      expect(res.fields[0].type).toBe('string');
      expect(res.fields[2].type).toBe('number');

      const updateRes = result.messages.get('UpdateStockResponse')!;
      expect(updateRes.fields[0].type).toBe('boolean');
    });

    it('should handle repeated fields', () => {
      const proto = `
        syntax = "proto3";
        message Foo {
          repeated string tags = 1;
          repeated int32 ids = 2;
        }
      `;
      const result = parseProtoContent(proto);
      const foo = result.messages.get('Foo')!;
      expect(foo.fields[0]).toMatchObject({ name: 'tags', type: 'string[]', isArray: true });
      expect(foo.fields[1]).toMatchObject({ name: 'ids', type: 'number[]', isArray: true });
    });

    it('should handle optional fields', () => {
      const proto = `
        syntax = "proto3";
        message Bar {
          optional string nickname = 1;
          string name = 2;
        }
      `;
      const result = parseProtoContent(proto);
      const bar = result.messages.get('Bar')!;
      expect(bar.fields[0]).toMatchObject({ name: 'nickname', required: false });
      expect(bar.fields[1]).toMatchObject({ name: 'name', required: true });
    });

    it('should strip single-line comments', () => {
      const proto = `
        syntax = "proto3";
        // This is a comment
        message Baz {
          string name = 1; // inline comment
        }
      `;
      const result = parseProtoContent(proto);
      expect(result.messages.has('Baz')).toBe(true);
      expect(result.messages.get('Baz')!.fields[0].name).toBe('name');
    });

    it('should strip multi-line comments', () => {
      const proto = `
        syntax = "proto3";
        /* This is a
           multi-line comment */
        message Qux {
          string id = 1;
        }
      `;
      const result = parseProtoContent(proto);
      expect(result.messages.has('Qux')).toBe(true);
    });

    it('should handle multiple services', () => {
      const proto = `
        syntax = "proto3";
        service Svc1 { rpc Do (Req) returns (Res); }
        service Svc2 { rpc Run (Req) returns (Res); }
        message Req { string id = 1; }
        message Res { bool ok = 1; }
      `;
      const result = parseProtoContent(proto);
      expect(result.services).toHaveLength(2);
      expect(result.services[0].name).toBe('Svc1');
      expect(result.services[1].name).toBe('Svc2');
    });

    it('should return empty for empty proto', () => {
      const result = parseProtoContent('syntax = "proto3";');
      expect(result.services).toHaveLength(0);
      expect(result.messages.size).toBe(0);
    });
  });

  describe('parseProtoContent — enums', () => {
    it('should parse top-level enums', () => {
      const proto = `
        syntax = "proto3";
        enum Status {
          UNKNOWN = 0;
          ACTIVE = 1;
          INACTIVE = 2;
        }
      `;
      const result = parseProtoContent(proto);
      expect(result.enums.has('Status')).toBe(true);
      expect(result.enums.get('Status')!.values).toEqual(['UNKNOWN', 'ACTIVE', 'INACTIVE']);
    });

    it('should resolve enum fields as string type with values in description', () => {
      const proto = `
        syntax = "proto3";
        enum OrderStatus {
          PENDING = 0;
          CONFIRMED = 1;
          CANCELLED = 2;
        }
        message Order {
          string id = 1;
          OrderStatus status = 2;
        }
      `;
      const result = parseProtoContent(proto);
      const order = result.messages.get('Order')!;
      const statusField = order.fields.find(f => f.name === 'status')!;
      expect(statusField.type).toBe('string');
      expect(statusField.description).toContain('PENDING');
      expect(statusField.description).toContain('CONFIRMED');
      expect(statusField.description).toContain('CANCELLED');
    });

    it('should use first enum value as example', () => {
      const proto = `
        syntax = "proto3";
        enum Color { RED = 0; GREEN = 1; BLUE = 2; }
        message Pixel { Color color = 1; }
      `;
      const result = parseProtoContent(proto);
      const pixel = result.messages.get('Pixel')!;
      expect(pixel.fields[0].example).toBe('RED');
    });

    it('should handle enum inside message (nested enum)', () => {
      const proto = `
        syntax = "proto3";
        message Product {
          enum Type {
            SIMPLE = 0;
            COMPOSITE = 1;
          }
          string name = 1;
          Type product_type = 2;
        }
      `;
      const result = parseProtoContent(proto);
      expect(result.enums.has('Type')).toBe(true);
      expect(result.enums.has('Product.Type')).toBe(true);
      const product = result.messages.get('Product')!;
      const typeField = product.fields.find(f => f.name === 'productType')!;
      expect(typeField.type).toBe('string');
    });
  });

  describe('parseProtoContent — nested messages', () => {
    it('should parse nested messages', () => {
      const proto = `
        syntax = "proto3";
        message Outer {
          message Inner {
            string value = 1;
          }
          string name = 1;
          Inner detail = 2;
        }
      `;
      const result = parseProtoContent(proto);
      expect(result.messages.has('Inner')).toBe(true);
      expect(result.messages.has('Outer.Inner')).toBe(true);
      expect(result.messages.has('Outer')).toBe(true);

      const outer = result.messages.get('Outer')!;
      const detailField = outer.fields.find(f => f.name === 'detail')!;
      expect(detailField.type).toBe('Inner');
      expect(detailField.children).toHaveLength(1);
      expect(detailField.children![0].name).toBe('value');
    });

    it('should handle deeply nested messages', () => {
      const proto = `
        syntax = "proto3";
        message A {
          message B {
            message C {
              string deep = 1;
            }
            C nested = 1;
          }
          B child = 1;
        }
      `;
      const result = parseProtoContent(proto);
      expect(result.messages.has('C')).toBe(true);
      expect(result.messages.has('A')).toBe(true);
    });
  });

  describe('parseProtoContent — oneof', () => {
    it('should parse fields inside oneof blocks', () => {
      const proto = `
        syntax = "proto3";
        message Identifier {
          oneof id {
            string uuid = 1;
            int32 legacy_id = 2;
          }
          string name = 3;
        }
      `;
      const result = parseProtoContent(proto);
      const msg = result.messages.get('Identifier')!;
      expect(msg.fields).toHaveLength(3);
      expect(msg.fields.find(f => f.name === 'uuid')).toMatchObject({ type: 'string' });
      expect(msg.fields.find(f => f.name === 'legacyId')).toMatchObject({ type: 'number' });
      expect(msg.fields.find(f => f.name === 'name')).toMatchObject({ type: 'string' });
    });
  });

  describe('parseProtoContent — map fields', () => {
    it('should parse map<string, string>', () => {
      const proto = `
        syntax = "proto3";
        message Metadata {
          map<string, string> labels = 1;
        }
      `;
      const result = parseProtoContent(proto);
      const msg = result.messages.get('Metadata')!;
      expect(msg.fields[0]).toMatchObject({ name: 'labels', type: 'Map<string, string>' });
    });

    it('should parse map<string, int32>', () => {
      const proto = `
        syntax = "proto3";
        message Scores {
          map<string, int32> player_scores = 1;
        }
      `;
      const result = parseProtoContent(proto);
      const msg = result.messages.get('Scores')!;
      expect(msg.fields[0]).toMatchObject({ name: 'playerScores', type: 'Map<string, number>' });
    });
  });

  describe('parseProtoContent — stream rpcs', () => {
    it('should parse server streaming rpc', () => {
      const proto = `
        syntax = "proto3";
        service Watcher {
          rpc Watch (WatchReq) returns (stream WatchRes);
        }
        message WatchReq { string id = 1; }
        message WatchRes { string data = 1; }
      `;
      const result = parseProtoContent(proto);
      expect(result.services[0].rpcs[0]).toEqual({
        name: 'Watch',
        requestType: 'WatchReq',
        responseType: 'WatchRes',
      });
    });

    it('should parse client streaming rpc', () => {
      const proto = `
        syntax = "proto3";
        service Uploader {
          rpc Upload (stream Chunk) returns (UploadResult);
        }
        message Chunk { bytes data = 1; }
        message UploadResult { bool ok = 1; }
      `;
      const result = parseProtoContent(proto);
      expect(result.services[0].rpcs[0].requestType).toBe('Chunk');
      expect(result.services[0].rpcs[0].responseType).toBe('UploadResult');
    });

    it('should parse bidirectional streaming rpc', () => {
      const proto = `
        syntax = "proto3";
        service Chat {
          rpc Talk (stream ChatMessage) returns (stream ChatMessage);
        }
        message ChatMessage { string text = 1; }
      `;
      const result = parseProtoContent(proto);
      expect(result.services[0].rpcs[0]).toEqual({
        name: 'Talk',
        requestType: 'ChatMessage',
        responseType: 'ChatMessage',
      });
    });
  });

  describe('parseProtoContent — message references', () => {
    it('should add children for nested message field types', () => {
      const proto = `
        syntax = "proto3";
        message Address {
          string street = 1;
          string city = 2;
        }
        message Person {
          string name = 1;
          Address home = 2;
        }
      `;
      const result = parseProtoContent(proto);
      const person = result.messages.get('Person')!;
      const homeField = person.fields.find(f => f.name === 'home')!;
      expect(homeField.children).toHaveLength(2);
      expect(homeField.children![0]).toMatchObject({ name: 'street', type: 'string' });
    });

    it('should handle repeated message types', () => {
      const proto = `
        syntax = "proto3";
        message Item { string id = 1; int32 qty = 2; }
        message Order {
          repeated Item items = 1;
        }
      `;
      const result = parseProtoContent(proto);
      const order = result.messages.get('Order')!;
      const itemsField = order.fields[0];
      expect(itemsField.isArray).toBe(true);
      expect(itemsField.type).toBe('Item[]');
      expect(itemsField.children).toHaveLength(2);
    });
  });

  describe('parseProtoContent — complex real-world proto', () => {
    it('should handle a complex proto with everything', () => {
      const proto = `
        syntax = "proto3";
        package commerce;

        enum PaymentMethod {
          CASH = 0;
          CARD = 1;
          TRANSFER = 2;
        }

        message Money {
          int64 amount = 1;
          string currency = 2;
        }

        message OrderItem {
          string product_id = 1;
          int32 quantity = 2;
          Money unit_price = 3;
        }

        message CreateOrderRequest {
          string company_id = 1;
          repeated OrderItem items = 2;
          PaymentMethod payment_method = 3;
          map<string, string> metadata = 4;
          optional string notes = 5;
        }

        message CreateOrderResponse {
          string order_id = 1;
          Money total = 2;
        }

        service OrderService {
          rpc CreateOrder (CreateOrderRequest) returns (CreateOrderResponse);
          rpc WatchOrders (CreateOrderRequest) returns (stream CreateOrderResponse);
        }
      `;
      const result = parseProtoContent(proto);

      // Services
      expect(result.services).toHaveLength(1);
      expect(result.services[0].rpcs).toHaveLength(2);

      // Enums
      expect(result.enums.has('PaymentMethod')).toBe(true);

      // Messages
      expect(result.messages.has('Money')).toBe(true);
      expect(result.messages.has('OrderItem')).toBe(true);
      expect(result.messages.has('CreateOrderRequest')).toBe(true);

      const req = result.messages.get('CreateOrderRequest')!;
      expect(req.fields).toHaveLength(5);

      // repeated OrderItem
      const items = req.fields.find(f => f.name === 'items')!;
      expect(items.isArray).toBe(true);
      expect(items.children).toHaveLength(3);
      expect(items.children![2]).toMatchObject({ name: 'unitPrice' }); // nested Money

      // enum field
      const pm = req.fields.find(f => f.name === 'paymentMethod')!;
      expect(pm.type).toBe('string');
      expect(pm.example).toBe('CASH');

      // map field
      const meta = req.fields.find(f => f.name === 'metadata')!;
      expect(meta.type).toBe('Map<string, string>');

      // optional
      const notes = req.fields.find(f => f.name === 'notes')!;
      expect(notes.required).toBe(false);

      // Response with nested message
      const res = result.messages.get('CreateOrderResponse')!;
      const total = res.fields.find(f => f.name === 'total')!;
      expect(total.children).toHaveLength(2);
    });
  });

  describe('getGrpcSchemas', () => {
    it('should return request and response schemas for a valid rpc', () => {
      const proto = parseProtoContent(INVENTORY_PROTO);
      const schemas = getGrpcSchemas(proto, 'InventoryService', 'FindStock');
      expect(schemas.request).toHaveLength(3);
      expect(schemas.response).toHaveLength(4);
    });

    it('should return empty for unknown service', () => {
      const proto = parseProtoContent(INVENTORY_PROTO);
      const schemas = getGrpcSchemas(proto, 'UnknownService', 'FindStock');
      expect(schemas.request).toHaveLength(0);
    });

    it('should return empty for unknown rpc', () => {
      const proto = parseProtoContent(INVENTORY_PROTO);
      const schemas = getGrpcSchemas(proto, 'InventoryService', 'UnknownRpc');
      expect(schemas.request).toHaveLength(0);
    });
  });
});
