# Changelog

## 0.1.0 (2026-04-07)

Initial release.

### Features

- **Auto-discovery** of `@MessagePattern`, `@EventPattern`, `@GrpcMethod`, `@GrpcStreamMethod` handlers
- **Execute (Try it out)** — send real requests through TCP or gRPC from the browser UI
- **gRPC metadata** — send headers (authorization, trace IDs) alongside gRPC payloads
- **Schema from decorators** — `@MsProperty()`, `@MsOperation()`, `@MsResponse()` for documenting DTOs and handlers
- **Schema from `.proto` files** — auto-parses proto definitions including enums, nested messages, oneof, map, repeated, optional, imports
- **Swagger fallback** — reads `@ApiProperty()` metadata from `@nestjs/swagger`
- **Auto-detect connections** — reads host, port, protoPath from `app.connectMicroservice()` config
- **Multiple gRPC protos** — supports multiple proto files on a single port and multiple gRPC servers
- **Structured errors** — parses gRPC status codes, RPC exceptions, validation errors, timeouts
- **Request history** — localStorage-backed history of previous payloads (5 per contract)
- **Copy response** — one-click copy to clipboard
- **JSON validation** — real-time validation of payload and metadata textareas
- **Collapsible schemas** — nested objects and arrays render as collapsible JSON with syntax highlighting
- **Tags and deprecated** — visual badges, search by tags, deprecated banner
- **Responsive UI** — mobile hamburger menu, full-width on small screens
- **Spec export** — `GET /explorer/spec` returns JSON spec for CI or external tools
- **Streaming detection** — `@GrpcStreamMethod` shows STREAM badge with disabled execute
