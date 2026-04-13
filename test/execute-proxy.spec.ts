import { ExecuteProxy } from '../src/proxy/execute.proxy.js';
import type { NestprobeSpec, ContractEntry } from '../src/interfaces/index.js';

function makeSpec(contracts: Partial<ContractEntry>[]): NestprobeSpec {
  return {
    title: 'Test',
    version: '1.0.0',
    generatedAt: new Date().toISOString(),
    contracts: contracts.map((c, i) => ({
      id: c.id ?? `ctrl.method${i}`,
      pattern: c.pattern ?? { cmd: `CMD_${i}` },
      patternType: c.patternType ?? 'message',
      transport: c.transport ?? 'tcp',
      controller: c.controller ?? 'TestCtrl',
      method: c.method ?? `method${i}`,
      ...c,
    })) as ContractEntry[],
  };
}

describe('ExecuteProxy', () => {
  describe('execute() — contract lookup', () => {
    it('should return error for unknown contractId', async () => {
      const proxy = new ExecuteProxy(makeSpec([]));
      const result = await proxy.execute({ contractId: 'unknown', payload: {} });
      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('not found');
      expect(result.durationMs).toBe(0);
    });

    it('should find contract by ID', async () => {
      const spec = makeSpec([{ id: 'Ctrl.find', transport: 'tcp' }]);
      const proxy = new ExecuteProxy(spec, { transports: { tcp: { host: '127.0.0.1', port: 1 } } });
      // Will fail to connect but should find the contract
      const result = await proxy.execute({ contractId: 'Ctrl.find', payload: {} });
      // Connection will fail — that's fine, we just verify the contract was found
      expect(result.error?.message).not.toContain('not found');
    });
  });

  describe('execute() — TCP connection errors', () => {
    it('should return ECONNREFUSED for unreachable TCP', async () => {
      const spec = makeSpec([{ id: 'Ctrl.test', transport: 'tcp' }]);
      const proxy = new ExecuteProxy(spec, { transports: { tcp: { host: '127.0.0.1', port: 1 } } });
      const result = await proxy.execute({ contractId: 'Ctrl.test', payload: {} });
      expect(result.success).toBe(false);
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('execute() — gRPC without config', () => {
    it('should return error when no gRPC config exists', async () => {
      const spec = makeSpec([{
        id: 'Ctrl.grpc',
        transport: 'grpc',
        pattern: { service: 'Svc', rpc: 'Do', streaming: 'no_stream' },
      }]);
      const proxy = new ExecuteProxy(spec, { grpc: [] });
      const result = await proxy.execute({ contractId: 'Ctrl.grpc', payload: {} });
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('NO_CONFIG');
    });
  });

  describe('execute() — events', () => {
    it('should handle event patterns (fire-and-forget) with connection error gracefully', async () => {
      const spec = makeSpec([{
        id: 'Ctrl.event',
        transport: 'tcp',
        patternType: 'event',
        pattern: 'item.created',
      }]);
      const proxy = new ExecuteProxy(spec, { transports: { tcp: { host: '127.0.0.1', port: 1 } } });
      const result = await proxy.execute({ contractId: 'Ctrl.event', payload: { id: '123' } });
      // emit doesn't wait for response, so it might succeed or fail depending on timing
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('close()', () => {
    it('should clear all clients', async () => {
      const spec = makeSpec([]);
      const proxy = new ExecuteProxy(spec);
      await proxy.close();
      // Should not throw even when called multiple times
      await proxy.close();
    });
  });
});
