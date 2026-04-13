import { renderHtml } from '../src/ui/html.template.js';
import type { NestprobeSpec } from '../src/interfaces/index.js';

function makeSpec(overrides: Partial<NestprobeSpec> = {}): NestprobeSpec {
  return {
    title: 'Test Service',
    version: '2.0.0',
    description: 'A test service',
    generatedAt: '2026-01-01T00:00:00Z',
    contracts: [
      {
        id: 'ProductCtrl.find',
        pattern: { cmd: 'FIND_PRODUCT' },
        patternType: 'message',
        transport: 'tcp',
        controller: 'ProductCtrl',
        method: 'find',
        summary: 'Find product by ID',
        tags: ['products'],
        request: [
          { name: 'productId', type: 'string', required: true, description: 'Product ID', example: 'abc' },
        ],
        response: [
          { name: 'name', type: 'string', required: true },
        ],
      },
      {
        id: 'OrderCtrl.onCreated',
        pattern: 'order.created',
        patternType: 'event',
        transport: 'tcp',
        controller: 'OrderCtrl',
        method: 'onCreated',
        deprecated: true,
        tags: ['events', 'legacy'],
      },
      {
        id: 'InvCtrl.findStock',
        pattern: { service: 'InventoryService', rpc: 'FindStock', streaming: 'no_stream' },
        patternType: 'message',
        transport: 'grpc',
        controller: 'InvCtrl',
        method: 'findStock',
        grpcService: 'InventoryService',
        summary: 'Find stock',
        request: [
          { name: 'productId', type: 'string', required: true },
        ],
      },
      {
        id: 'InvCtrl.watch',
        pattern: { service: 'InventoryService', rpc: 'WatchStock', streaming: 'rx_stream' },
        patternType: 'message',
        transport: 'grpc',
        controller: 'InvCtrl',
        method: 'watch',
        grpcService: 'InventoryService',
        streaming: 'rx_stream',
        summary: 'Watch stock changes',
      },
    ],
    ...overrides,
  };
}

describe('HTML Template', () => {
  it('should render valid HTML', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('</html>');
  });

  it('should include title and version', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('Test Service');
    expect(html).toContain('v2.0.0');
    expect(html).toContain('4 contracts');
  });

  it('should include the SPEC as JSON in script', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('const SPEC =');
    expect(html).toContain('FIND_PRODUCT');
    expect(html).toContain('InventoryService');
  });

  it('should set the correct base path', () => {
    const html = renderHtml(makeSpec(), '/my-docs');
    expect(html).toContain('const BASE = "/my-docs"');
  });

  it('should include CSS variables', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain(':root');
    expect(html).toContain('--accent');
    expect(html).toContain('--green');
  });

  it('should include responsive media queries', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('@media (max-width: 768px)');
    expect(html).toContain('@media (max-width: 480px)');
    expect(html).toContain('menu-toggle');
  });

  it('should include search input', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('id="search"');
    expect(html).toContain('Search patterns...');
  });

  it('should include sidebar and main areas', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('class="sidebar"');
    expect(html).toContain('class="main"');
    expect(html).toContain('id="contract-list"');
  });

  it('should include execute functionality', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('executeContract');
    expect(html).toContain('validateJson');
    expect(html).toContain('/execute');
  });

  it('should include history functions', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('loadHistory');
    expect(html).toContain('saveHistory');
    expect(html).toContain('nestprobe:history');
  });

  it('should include copy functionality', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('copyResponse');
    expect(html).toContain('clipboard');
  });

  it('should include formatError for structured errors', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('formatError');
    expect(html).toContain('error-code');
    expect(html).toContain('error-message');
  });

  it('should include collapsible section support', () => {
    const html = renderHtml(makeSpec(), '/explorer');
    expect(html).toContain('collapsibleSection');
    expect(html).toContain('toggleSection');
    expect(html).toContain('section-chevron');
  });

  it('should handle empty contracts', () => {
    const html = renderHtml(makeSpec({ contracts: [] }), '/explorer');
    expect(html).toContain('0 contracts');
    expect(html).toContain('<!DOCTYPE html>');
  });
});
