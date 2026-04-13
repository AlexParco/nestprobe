import { parseRpcError } from '../src/proxy/error.parser.js';

describe('Error Parser', () => {
  describe('gRPC errors', () => {
    it('should parse gRPC NOT_FOUND error', () => {
      const error = { code: 5, details: 'Stock not found for product P001', metadata: {} };
      const result = parseRpcError(error);
      expect(result.message).toBe('Stock not found for product P001');
      expect(result.code).toBe(5);
      expect(result.status).toBe('NOT_FOUND');
    });

    it('should parse gRPC INTERNAL error', () => {
      const error = { code: 13, details: 'Database connection failed', metadata: {} };
      const result = parseRpcError(error);
      expect(result.code).toBe(13);
      expect(result.status).toBe('INTERNAL');
    });

    it('should parse gRPC UNAUTHENTICATED error', () => {
      const error = { code: 16, details: 'Invalid token', metadata: {} };
      const result = parseRpcError(error);
      expect(result.code).toBe(16);
      expect(result.status).toBe('UNAUTHENTICATED');
    });

    it('should parse gRPC INVALID_ARGUMENT error', () => {
      const error = { code: 3, details: 'Missing required field', metadata: {} };
      const result = parseRpcError(error);
      expect(result.code).toBe(3);
      expect(result.status).toBe('INVALID_ARGUMENT');
    });

    it('should handle unknown gRPC code', () => {
      const error = { code: 99, details: 'Unknown', metadata: {} };
      const result = parseRpcError(error);
      expect(result.status).toBe('CODE_99');
    });

    it('should extract metadata via toJSON', () => {
      const error = {
        code: 5,
        details: 'Not found',
        metadata: { toJSON: () => ({ 'content-type': 'application/grpc' }) },
      };
      const result = parseRpcError(error);
      expect(result.details).toEqual({ 'content-type': 'application/grpc' });
    });
  });

  describe('NestJS RpcException (TCP)', () => {
    it('should parse RpcException with object message', () => {
      const error = {
        status: 'error',
        message: { statusCode: 404, message: 'Product not found' },
      };
      const result = parseRpcError(error);
      expect(result.message).toBe('Product not found');
      expect(result.code).toBe(404);
    });

    it('should parse RpcException with string message', () => {
      const error = { status: 'error', message: 'Something went wrong' };
      const result = parseRpcError(error);
      expect(result.message).toBe('Something went wrong');
    });

    it('should parse RpcException with validation errors', () => {
      const error = {
        status: 'error',
        message: {
          statusCode: 400,
          error: 'Validation Error',
          message: ['name: name should not be empty', 'price: price must be a number'],
        },
      };
      const result = parseRpcError(error);
      expect(result.code).toBe(400);
      expect(result.details).toEqual(error.message);
    });
  });

  describe('Timeout errors', () => {
    it('should parse TimeoutError', () => {
      const error = { name: 'TimeoutError', message: 'Timeout has occurred' };
      const result = parseRpcError(error);
      expect(result.message).toBe('Request timed out');
      expect(result.code).toBe('TIMEOUT');
    });
  });

  describe('Connection errors', () => {
    it('should parse ECONNREFUSED', () => {
      const error = { code: 'ECONNREFUSED', address: '127.0.0.1', port: 3001, message: 'connect ECONNREFUSED' };
      const result = parseRpcError(error);
      expect(result.message).toBe('Connection refused: 127.0.0.1:3001');
      expect(result.code).toBe('ECONNREFUSED');
    });
  });

  describe('Generic errors', () => {
    it('should parse generic Error', () => {
      const error = new Error('Something broke');
      const result = parseRpcError(error);
      expect(result.message).toBe('Something broke');
    });

    it('should handle null/undefined', () => {
      expect(parseRpcError(null).message).toBe('Unknown error');
      expect(parseRpcError(undefined).message).toBe('Unknown error');
    });

    it('should handle error with statusCode directly', () => {
      const error = { statusCode: 403, message: 'Forbidden' };
      const result = parseRpcError(error);
      expect(result.message).toBe('Forbidden');
      expect(result.code).toBe(403);
    });
  });
});
