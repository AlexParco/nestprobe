import type { ExecuteError } from '../interfaces/index.js';

/** Shape of errors that may arrive from RPC execution (gRPC, TCP, generic). */
interface RpcRawError {
  code?: number | string;
  details?: string;
  message?: unknown;
  metadata?: { toJSON?: () => Record<string, string>; getMap?: () => Record<string, string> };
  status?: string;
  statusCode?: number;
  name?: string;
  address?: string;
  port?: number;
  stack?: string;
}

/** gRPC status code names */
const GRPC_STATUS_NAMES: Record<number, string> = {
  0: 'OK',
  1: 'CANCELLED',
  2: 'UNKNOWN',
  3: 'INVALID_ARGUMENT',
  4: 'DEADLINE_EXCEEDED',
  5: 'NOT_FOUND',
  6: 'ALREADY_EXISTS',
  7: 'PERMISSION_DENIED',
  8: 'RESOURCE_EXHAUSTED',
  9: 'FAILED_PRECONDITION',
  10: 'ABORTED',
  11: 'OUT_OF_RANGE',
  12: 'UNIMPLEMENTED',
  13: 'INTERNAL',
  14: 'UNAVAILABLE',
  15: 'DATA_LOSS',
  16: 'UNAUTHENTICATED',
};

/**
 * Parses an error from RPC execution into a structured {@link ExecuteError}.
 *
 * Handles:
 * - **gRPC errors** — `{ code: number, details: string, metadata: Metadata }`
 * - **NestJS RpcException (TCP)** — `{ status: 'error', message: string | object }`
 * - **Validation errors** — `{ statusCode: 400, message: string[] }`
 * - **Timeout errors** — rxjs `TimeoutError`
 * - **Connection errors** — `ECONNREFUSED`
 * - **Generic errors** — any `Error` object
 *
 * @param error - The raw error caught during RPC execution.
 * @returns A structured {@link ExecuteError} with message, code, status, and details.
 */
export function parseRpcError(error: RpcRawError | null | undefined): ExecuteError {
  if (!error) return { message: 'Unknown error' };

  // gRPC error with code + details
  if (typeof error.code === 'number' && error.details !== undefined) {
    return {
      message: error.details || String(error.message ?? 'gRPC error'),
      code: error.code,
      status: GRPC_STATUS_NAMES[error.code] ?? `CODE_${error.code}`,
      details: error.metadata ? extractMetadata(error.metadata) : undefined,
    };
  }

  // NestJS RpcException — error arrives as the serialized error object
  // TCP pattern: { status: 'error', message: '...' } or { statusCode: 404, message: '...' }
  if (error.status === 'error' && error.message) {
    const inner = error.message;
    if (typeof inner === 'object' && inner !== null && !Array.isArray(inner)) {
      const obj = inner as Record<string, unknown>;
      return {
        message: String(obj.message ?? JSON.stringify(inner)),
        code: (obj.statusCode ?? obj.code) as number | string | undefined,
        details: inner as Record<string, unknown>,
      };
    }
    return { message: String(inner) };
  }

  // Error with statusCode (NestJS RpcException payload)
  if (error.statusCode !== undefined) {
    return {
      message: String(error.message ?? 'RPC error'),
      code: error.statusCode,
      details: error as unknown as Record<string, unknown>,
    };
  }

  // rxjs TimeoutError
  if (error.name === 'TimeoutError') {
    return { message: 'Request timed out', code: 'TIMEOUT' };
  }

  // Connection refused
  if (error.code === 'ECONNREFUSED') {
    return {
      message: `Connection refused: ${error.address ?? ''}:${error.port ?? ''}`,
      code: 'ECONNREFUSED',
    };
  }

  // Generic error
  const msg = typeof error.message === 'string' ? error.message : String(error);
  return {
    message: msg,
    details: error.stack ? undefined : (error as Record<string, unknown>),
  };
}

function extractMetadata(metadata: RpcRawError['metadata']): Record<string, string> | undefined {
  if (!metadata) return undefined;
  try {
    if (typeof metadata.toJSON === 'function') return metadata.toJSON();
    if (typeof metadata.getMap === 'function') return metadata.getMap();
  } catch {}
  return undefined;
}
