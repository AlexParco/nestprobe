import 'reflect-metadata';

// Core
export { NestprobeModule } from './nestprobe.module.js';
export type { NestprobeSetupOptions } from './nestprobe.module.js';

// Decorators
export { MsOperation, MsProperty, MsResponse } from './decorators/index.js';
export type { MsOperationOptions, MsPropertyOptions } from './decorators/index.js';

// Interfaces
export type {
  NestprobeConfig,
  NestprobeSpec,
  ContractEntry,
  ContractParam,
  ExecuteRequest,
  ExecuteResponse,
  TcpConnectionConfig,
  TransportType,
  PatternType,
} from './interfaces/index.js';

// Explorer (for advanced usage)
export { ContractExplorer } from './explorer/index.js';
export { extractSchema } from './explorer/index.js';

// Proxy types
export type { GrpcConnectionConfig, ProxyConnections } from './proxy/index.js';
