import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { ContractParam } from '../interfaces/index.js';

interface ProtoMessage {
  name: string;
  fields: ContractParam[];
}

interface ProtoEnum {
  name: string;
  values: string[];
}

interface ProtoRpc {
  name: string;
  requestType: string;
  responseType: string;
}

interface ProtoService {
  name: string;
  rpcs: ProtoRpc[];
}

export interface ProtoDefinition {
  services: ProtoService[];
  messages: Map<string, ProtoMessage>;
  enums: Map<string, ProtoEnum>;
}

const PROTO_TYPE_MAP: Record<string, string> = {
  string: 'string',
  bytes: 'string',
  bool: 'boolean',
  int32: 'number',
  int64: 'number',
  uint32: 'number',
  uint64: 'number',
  sint32: 'number',
  sint64: 'number',
  fixed32: 'number',
  fixed64: 'number',
  sfixed32: 'number',
  sfixed64: 'number',
  float: 'number',
  double: 'number',
};

/**
 * Parses a .proto file and extracts services, RPCs, messages, enums.
 * Supports: imports, nested messages, enums, oneof, map<K,V>, repeated, optional, stream.
 */
export function parseProtoFile(protoPath: string, imported = new Set<string>()): ProtoDefinition {
  const absPath = resolve(protoPath);
  if (imported.has(absPath)) return emptyDef();
  imported.add(absPath);

  let content: string;
  try {
    content = readFileSync(absPath, 'utf-8');
  } catch {
    return emptyDef();
  }

  const def = parseProtoContent(content);

  // Resolve imports relative to this file's directory
  const dir = dirname(absPath);
  const imports = extractImports(content);
  for (const imp of imports) {
    const importPath = resolve(dir, imp);
    const importDef = parseProtoFile(importPath, imported);
    mergeDefs(def, importDef);
  }

  return def;
}

export function parseProtoContent(content: string): ProtoDefinition {
  const clean = stripComments(content);
  const def: ProtoDefinition = { services: [], messages: new Map(), enums: new Map() };

  // Two-pass approach:
  // Pass 1: collect all services, enums, and message bodies (no field resolution)
  const messageBodies = new Map<string, string>();
  collectDeclarations(clean, def, messageBodies, '');

  // Pass 2: parse message fields now that all types are known
  // deferredTypes tracks fields that reference other message types for pass 3 resolution
  const deferredTypes = new Map<ContractParam, string>();
  for (const [fullName, body] of messageBodies) {
    const fields = parseMessageFields(body, def, deferredTypes);
    def.messages.set(fullName, { name: fullName, fields });
  }

  // Pass 3: resolve children references (now all messages have fields)
  for (const [field, rawType] of deferredTypes) {
    const nested = def.messages.get(rawType);
    if (nested) field.children = nested.fields;
  }

  return def;
}

// --- Pass 1: Collect declarations ---

function collectDeclarations(
  content: string,
  def: ProtoDefinition,
  messageBodies: Map<string, string>,
  prefix: string,
): void {
  let pos = 0;

  while (pos < content.length) {
    const wsMatch = content.slice(pos).match(/^\s+/);
    if (wsMatch) pos += wsMatch[0].length;
    if (pos >= content.length) break;

    const rest = content.slice(pos);

    // service
    const serviceMatch = rest.match(/^service\s+(\w+)\s*\{/);
    if (serviceMatch) {
      const name = serviceMatch[1];
      const bodyStart = pos + serviceMatch[0].length;
      const bodyEnd = findClosingBrace(content, bodyStart - 1);
      const body = content.slice(bodyStart, bodyEnd);
      def.services.push({ name: prefix + name, rpcs: parseRpcs(body) });
      pos = bodyEnd + 1;
      continue;
    }

    // message — collect body, recurse for nested, but don't parse fields yet
    const msgMatch = rest.match(/^message\s+(\w+)\s*\{/);
    if (msgMatch) {
      const name = msgMatch[1];
      const fullName = prefix ? `${prefix}.${name}` : name;
      const bodyStart = pos + msgMatch[0].length;
      const bodyEnd = findClosingBrace(content, bodyStart - 1);
      const body = content.slice(bodyStart, bodyEnd);

      // Recurse for nested messages/enums
      collectDeclarations(body, def, messageBodies, fullName);

      // Store body for pass 2 field resolution
      messageBodies.set(fullName, body);
      // Also register short name for lookup
      if (prefix && !messageBodies.has(name)) messageBodies.set(name, body);

      pos = bodyEnd + 1;
      continue;
    }

    // enum
    const enumMatch = rest.match(/^enum\s+(\w+)\s*\{/);
    if (enumMatch) {
      const name = enumMatch[1];
      const fullName = prefix ? `${prefix}.${name}` : name;
      const bodyStart = pos + enumMatch[0].length;
      const bodyEnd = findClosingBrace(content, bodyStart - 1);
      const body = content.slice(bodyStart, bodyEnd);
      const values = parseEnumValues(body);
      def.enums.set(fullName, { name: fullName, values });
      if (prefix) def.enums.set(name, { name: fullName, values });
      pos = bodyEnd + 1;
      continue;
    }

    // Skip to next semicolon, newline, or brace to find next declaration
    const semi = content.indexOf(';', pos);
    const nl = content.indexOf('\n', pos);
    const next = [semi, nl].filter(i => i !== -1);
    pos = next.length > 0 ? Math.min(...next) + 1 : content.length;
  }
}

// --- Message field parser ---

function parseMessageFields(body: string, def: ProtoDefinition, deferredTypes: Map<ContractParam, string>): ContractParam[] {
  const fields: ContractParam[] = [];

  // Strip nested blocks (message, enum, oneof) so we only see top-level fields
  const stripped = stripNestedBlocks(body);
  // Split by newline or semicolon to handle both multi-line and single-line protos
  const lines = stripped.split(/[;\n]/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('reserved') || line.startsWith('option ') || line.startsWith('}')) continue;

    // map<K,V> field
    const mapMatch = line.match(/^map\s*<\s*(\w+)\s*,\s*(\w+)\s*>\s+(\w+)\s*=\s*\d+/);
    if (mapMatch) {
      const keyType = resolveType(mapMatch[1], def);
      const valType = resolveType(mapMatch[2], def);
      fields.push({
        name: snakeToCamel(mapMatch[3]),
        type: `Map<${keyType}, ${valType}>`,
        required: true,
        description: undefined,
        example: undefined,
      });
      continue;
    }

    // Regular field: optional/repeated? type name = number;
    const fieldMatch = line.match(/^(?:(repeated|optional)\s+)?(\w+(?:\.\w+)*)\s+(\w+)\s*=\s*\d+/);
    if (fieldMatch) {
      const modifier = fieldMatch[1];
      const rawType = fieldMatch[2];
      const fieldName = snakeToCamel(fieldMatch[3]);
      const tsType = resolveType(rawType, def);
      const isArray = modifier === 'repeated';
      const isEnum = def.enums.has(rawType);

      const param: ContractParam = {
        name: fieldName,
        type: isArray ? `${tsType}[]` : tsType,
        required: modifier !== 'optional',
        description: isEnum ? `enum: ${def.enums.get(rawType)!.values.join(', ')}` : undefined,
        example: getDefaultExample(tsType, isEnum ? def.enums.get(rawType) : undefined),
        isArray,
      };

      // Defer children resolution to pass 3 (the referenced message may not have fields yet)
      if (!PROTO_TYPE_MAP[rawType] && !isEnum) {
        deferredTypes.set(param, rawType);
      }

      fields.push(param);
      continue;
    }
  }

  return fields;
}

/**
 * Strips nested block declarations (message, enum, oneof) from a message body,
 * replacing them with empty strings so the line parser only sees top-level fields.
 * Preserves fields inside oneof blocks (they are flattened to top level).
 */
function stripNestedBlocks(body: string): string {
  let result = '';
  let pos = 0;

  while (pos < body.length) {
    const rest = body.slice(pos);

    // message or enum block — skip entirely
    const blockMatch = rest.match(/^(message|enum)\s+\w+\s*\{/);
    if (blockMatch) {
      const bracePos = pos + blockMatch[0].length - 1;
      const endPos = findClosingBrace(body, bracePos);
      pos = endPos + 1;
      continue;
    }

    // oneof block — keep the fields inside but strip the oneof wrapper
    const oneofMatch = rest.match(/^oneof\s+\w+\s*\{/);
    if (oneofMatch) {
      const bracePos = pos + oneofMatch[0].length - 1;
      const endPos = findClosingBrace(body, bracePos);
      // Extract inner content (the fields) and append them
      const inner = body.slice(bracePos + 1, endPos);
      result += inner;
      pos = endPos + 1;
      continue;
    }

    result += body[pos];
    pos++;
  }

  return result;
}

// --- Enum parser ---

function parseEnumValues(body: string): string[] {
  const values: string[] = [];
  const regex = /(\w+)\s*=\s*\d+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    values.push(match[1]);
  }
  return values;
}

// --- RPC parser ---

function parseRpcs(body: string): ProtoRpc[] {
  const rpcs: ProtoRpc[] = [];
  // Supports: rpc Name (Type) returns (Type); and rpc Name (stream Type) returns (stream Type);
  const rpcRegex = /rpc\s+(\w+)\s*\(\s*(?:stream\s+)?(\w+)\s*\)\s*returns\s*\(\s*(?:stream\s+)?(\w+)\s*\)/g;

  let match: RegExpExecArray | null;
  while ((match = rpcRegex.exec(body)) !== null) {
    rpcs.push({
      name: match[1],
      requestType: match[2],
      responseType: match[3],
    });
  }

  return rpcs;
}

// --- Import extractor ---

function extractImports(content: string): string[] {
  const imports: string[] = [];
  const regex = /import\s+["']([^"']+)["']\s*;/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    imports.push(match[1]);
  }
  return imports;
}

// --- Utility functions ---

function resolveType(rawType: string, def: ProtoDefinition): string {
  if (PROTO_TYPE_MAP[rawType]) return PROTO_TYPE_MAP[rawType];
  if (def.enums.has(rawType)) return 'string'; // enums map to string in JSON/gRPC
  if (def.messages.has(rawType)) return rawType; // nested message
  return rawType; // unknown type, keep as-is
}

function stripComments(content: string): string {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

function findClosingBrace(content: string, openPos: number): number {
  let depth = 0;
  for (let i = openPos; i < content.length; i++) {
    if (content[i] === '{') depth++;
    else if (content[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return content.length;
}

function snakeToCamel(str: string): string {
  return str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function getDefaultExample(type: string, protoEnum?: ProtoEnum): unknown {
  if (protoEnum && protoEnum.values.length > 0) return protoEnum.values[0];
  switch (type) {
    case 'string': return '';
    case 'number': return 0;
    case 'boolean': return false;
    default: return undefined;
  }
}

function emptyDef(): ProtoDefinition {
  return { services: [], messages: new Map(), enums: new Map() };
}

function mergeDefs(target: ProtoDefinition, source: ProtoDefinition): void {
  for (const svc of source.services) target.services.push(svc);
  for (const [k, v] of source.messages) if (!target.messages.has(k)) target.messages.set(k, v);
  for (const [k, v] of source.enums) if (!target.enums.has(k)) target.enums.set(k, v);
}

/**
 * Looks up the request and response message fields for a given gRPC service + rpc.
 */
export function getGrpcSchemas(
  proto: ProtoDefinition,
  serviceName: string,
  rpcName: string,
): { request: ContractParam[]; response: ContractParam[] } {
  const service = proto.services.find(s => s.name === serviceName);
  if (!service) return { request: [], response: [] };

  const rpc = service.rpcs.find(r => r.name === rpcName);
  if (!rpc) return { request: [], response: [] };

  const reqMsg = proto.messages.get(rpc.requestType);
  const resMsg = proto.messages.get(rpc.responseType);

  return {
    request: reqMsg?.fields ?? [],
    response: resMsg?.fields ?? [],
  };
}
