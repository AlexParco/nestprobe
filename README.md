# nestprobe

Interactive explorer and testing UI for NestJS microservices — like Swagger, but for **TCP** and **gRPC**.

Discover, document, and execute your `@MessagePattern`, `@EventPattern`, and `@GrpcMethod` handlers from a browser UI served directly from your NestJS app.

## Features

- **Auto-discovery** — scans your app and finds all registered microservice handlers. Zero config.
- **Execute (Try it out)** — send real requests through TCP or gRPC and see responses instantly.
- **gRPC metadata** — send headers (authorization, trace IDs) alongside gRPC payloads.
- **Schema from decorators** — `@MsProperty()` on DTOs generates request/response schemas with types, descriptions, and examples.
- **Schema from `.proto` files** — gRPC request/response types are extracted automatically from your proto definitions.
- **Swagger fallback** — reads `@ApiProperty()` metadata if your project already uses `@nestjs/swagger`.
- **Auto-detect connections** — reads host, port, proto paths from your `app.connectMicroservice()` config. No duplication.
- **Structured errors** — validation errors, gRPC status codes, and RPC exceptions are parsed and displayed clearly.
- **Collapsible JSON schemas** — nested objects and arrays render as collapsible JSON with syntax highlighting.
- **Spec export** — `GET /explorer/spec` returns a JSON spec of all contracts for CI or external tools.

## Quick Start

```bash
npm install nestprobe
```

```typescript
import { NestprobeModule } from 'nestprobe';

const app = await NestFactory.create(AppModule);

app.connectMicroservice({
  transport: Transport.TCP,
  options: { host: '127.0.0.1', port: 3001 },
});

// Two lines — that's it
const spec = NestprobeModule.explore(app, { title: 'My Service', version: '1.0.0' });
NestprobeModule.setup('/explorer', app, spec);

await app.startAllMicroservices();
await app.listen(3000);
// Open http://localhost:3000/explorer
```

## Documenting DTOs

Without any extra decorators, nestprobe discovers all your handlers and their patterns. To add request/response schemas with types and descriptions, decorate your DTO classes:

```typescript
import { MsProperty } from 'nestprobe';

class FindProductRequest {
  @MsProperty({ description: 'Product ID', example: '507f1f77bcf86cd799439011' })
  productId: string;

  @MsProperty({ description: 'Company ID', example: 'company-001' })
  companyId: string;
}
```

The UI will render the schema as collapsible JSON:

```
{
  "productId": string,   * // Product ID
  "companyId": string,   * // Company ID
}
```

### Nested Objects & Arrays

```typescript
class OrderAddress {
  @MsProperty({ description: 'Street' })
  street: string;

  @MsProperty({ description: 'City' })
  city: string;
}

class OrderItem {
  @MsProperty({ description: 'Product ID' })
  productId: string;

  @MsProperty({ example: 3 })
  quantity: number;
}

class CreateOrderRequest {
  @MsProperty({ description: 'Delivery address' })
  address: OrderAddress;

  @MsProperty({ description: 'Line items', isArray: true, items: OrderItem })
  items: OrderItem[];

  @MsProperty({ description: 'Tags', isArray: true, type: 'string[]' })
  tags: string[];
}
```

### Documenting Handlers

```typescript
import { MsOperation, MsResponse } from 'nestprobe';

@MsOperation({ summary: 'Find product by ID', tags: ['products'] })
@MsResponse(FindProductResponse)
@MessagePattern({ cmd: 'FIND_PRODUCT' })
findProduct(@Payload() dto: FindProductRequest): FindProductResponse {
  // ...
}
```

## gRPC Support

For gRPC, request/response schemas are extracted directly from your `.proto` files — no decorators needed.

```typescript
app.connectMicroservice({
  transport: Transport.GRPC,
  options: {
    package: ['inventory', 'product'],
    protoPath: ['inventory.proto', 'product.proto'],
    url: '127.0.0.1:5000',
  },
});

// nestprobe auto-detects the proto paths and parses them
const spec = NestprobeModule.explore(app, { title: 'My Service' });
```

### gRPC Metadata

The UI shows a metadata field for gRPC handlers where you can send headers:

```json
{
  "authorization": "Bearer my-token",
  "x-trace-id": "abc-123"
}
```

## Swagger Compatibility

If your DTOs already use `@ApiProperty()` from `@nestjs/swagger`, nestprobe reads that metadata as a fallback. You don't need to add `@MsProperty()` in that case.

## Connection Auto-Detection

nestprobe reads your microservice configuration automatically:

```typescript
// nestprobe detects: TCP on 127.0.0.1:3001, gRPC on 127.0.0.1:5000
app.connectMicroservice({ transport: Transport.TCP, options: { host: '127.0.0.1', port: 3001 } });
app.connectMicroservice({ transport: Transport.GRPC, options: { package: 'inv', protoPath: 'inv.proto', url: '127.0.0.1:5000' } });

// Zero-config — no need to pass connections
const spec = NestprobeModule.explore(app, { title: 'My Service' });
NestprobeModule.setup('/explorer', app, spec);
```

To override auto-detected values (e.g., connect to a remote service):

```typescript
NestprobeModule.setup('/explorer', app, spec, {
  connections: {
    transports: { tcp: { host: '10.0.0.5', port: 4000 } },
  },
});
```

## API

### `NestprobeModule.explore(app, config, options?)`

Scans the NestJS app and returns a `NestprobeSpec` with all discovered contracts.

| Param | Type | Description |
|---|---|---|
| `app` | `INestApplication` | The NestJS app instance |
| `config.title` | `string` | Service name shown in the UI |
| `config.version` | `string` | Service version (default: `'1.0.0'`) |
| `config.description` | `string` | Optional description |
| `config.transports` | `TransportType[]` | Filter to specific transports |
| `options.connections` | `ProxyConnections` | Manual connection overrides |

### `NestprobeModule.setup(path, app, spec, options?)`

Mounts the UI and API endpoints:

| Route | Description |
|---|---|
| `GET {path}` | HTML explorer UI |
| `GET {path}/spec` | JSON spec |
| `POST {path}/execute` | Execute a contract (disabled in read-only mode) |

### Setup Options

```typescript
NestprobeModule.setup('/explorer', app, spec, {
  // Execute timeout in ms (default: 10000)
  timeout: 30000,

  // Max payload history entries per contract (default: 5, set 0 to disable)
  maxHistory: 10,

  // Default gRPC metadata keys shown in the UI
  defaultMetadata: { authorization: '', 'x-request-id': '', 'x-company-id': '' },

  // Disable Execute — read-only contract viewer
  readOnly: process.env.NODE_ENV === 'production',
});
```

| Option | Type | Default | Description |
|---|---|---|---|
| `connections` | `ProxyConnections` | auto-detected | Manual connection overrides |
| `timeout` | `number` | `10000` | Execute timeout in milliseconds |
| `maxHistory` | `number` | `5` | Max payload history entries per contract. `0` disables history. |
| `defaultMetadata` | `Record<string, string>` | `{ authorization, x-trace-id }` | Default gRPC metadata keys pre-filled in the UI |
| `readOnly` | `boolean` | `false` | Disable Execute — shows contracts but can't send requests |

### Decorators

| Decorator | Target | Description |
|---|---|---|
| `@MsOperation(opts)` | Method | Summary, description, tags, deprecated |
| `@MsProperty(opts)` | Property | Type, description, example, required, isArray, items |
| `@MsResponse(DtoClass)` | Method | Response DTO type |

## Requirements

- Node.js >= 22
- NestJS 10 or 11
- `@nestjs/microservices`

## License

[MIT](LICENSE)
