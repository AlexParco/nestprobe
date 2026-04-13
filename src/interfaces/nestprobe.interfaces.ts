/** Supported NestJS microservice transport protocols. */
export type TransportType = 'tcp' | 'grpc' | 'redis' | 'nats' | 'kafka' | 'mqtt' | 'rmq';

/** TCP/Redis/NATS/etc connection config (host + port). */
export interface TcpConnectionConfig {
  host: string;
  port: number;
}

/** Whether a handler is request-response or fire-and-forget. */
export type PatternType = 'message' | 'event';

/** Configuration for the Nestprobe explorer. */
export interface NestprobeConfig {
  /** Service name displayed in the UI header. */
  title: string;
  /** Service version displayed in the UI. Defaults to '1.0.0'. */
  version?: string;
  /** Optional description shown in the UI. */
  description?: string;
  /** Transports to scan. Defaults to all detected. */
  transports?: TransportType[];
}

/** Describes a single field in a request or response DTO. */
export interface ContractParam {
  /** Field name (camelCase). */
  name: string;
  /** TypeScript type name (string, number, boolean, or custom). */
  type: string;
  /** Whether this field is required. */
  required: boolean;
  description?: string;
  example?: unknown;
  /** Whether this param is an array */
  isArray?: boolean;
  /** Nested fields (for objects or array of objects) */
  children?: ContractParam[];
}

/** Describes a single discovered microservice handler (pattern + metadata + schema). */
export interface ContractEntry {
  /** Unique ID for this contract */
  id: string;
  /** The pattern value — string or object */
  pattern: unknown;
  /** message (request-response) or event (fire-and-forget) */
  patternType: PatternType;
  /** Transport protocol */
  transport: TransportType;
  /** Controller class name */
  controller: string;
  /** Handler method name */
  method: string;
  /** gRPC service name (only for grpc transport) */
  grpcService?: string;
  /** gRPC streaming type: 'no_stream' | 'rx_stream' */
  streaming?: string;
  /** Human-readable summary */
  summary?: string;
  /** Detailed description */
  description?: string;
  /** Grouping tags */
  tags?: string[];
  /** Whether this contract is deprecated */
  deprecated?: boolean;
  /** Request DTO schema */
  request?: ContractParam[];
  /** Response DTO schema */
  response?: ContractParam[];
}

/** The full specification output from NestprobeModule.explore(). Contains all discovered contracts. */
export interface NestprobeSpec {
  /** Service title. */
  title: string;
  /** Service version. */
  version: string;
  /** Optional service description. */
  description?: string;
  /** ISO 8601 timestamp when the spec was generated. */
  generatedAt: string;
  /** All discovered microservice contracts. */
  contracts: ContractEntry[];
}

/** Payload sent to the POST /execute endpoint. */
export interface ExecuteRequest {
  /** ID of the contract to execute (format: ControllerName.methodName). */
  contractId: string;
  /** The request payload to send to the handler. */
  payload: Record<string, unknown>;
  /** gRPC metadata headers (key-value string pairs). Only used for gRPC transport. */
  metadata?: Record<string, string>;
}

/** Response from the POST /execute endpoint. */
export interface ExecuteResponse {
  /** Whether the execution was successful. */
  success: boolean;
  /** Response data from the handler (when success is true). */
  data?: unknown;
  /** Structured error information (when success is false). */
  error?: ExecuteError;
  /** Execution time in milliseconds. */
  durationMs: number;
}

/** Structured error from a failed RPC execution. */
export interface ExecuteError {
  /** Error message */
  message: string;
  /** gRPC status code or HTTP-like status code */
  code?: number | string;
  /** gRPC status name (e.g. NOT_FOUND, INTERNAL) */
  status?: string;
  /** Full error details from the RPC response */
  details?: unknown;
}
