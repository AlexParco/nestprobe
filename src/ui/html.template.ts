import type { NestprobeSpec } from '../interfaces/index.js';

/** UI rendering options passed from NestprobeSetupOptions. */
export interface RenderOptions {
  maxHistory?: number;
  defaultMetadata?: Record<string, string>;
  readOnly?: boolean;
}

/**
 * Generates the full HTML page for the Nestprobe explorer UI.
 * Self-contained: inline CSS + JS, no external dependencies required.
 *
 * @param spec - The Nestprobe spec containing all discovered contracts.
 * @param basePath - The URL base path where the UI is mounted (e.g. '/explorer').
 * @param options - UI behavior options (history, metadata defaults, read-only).
 * @returns Complete HTML string ready to be served via `res.send()`.
 */
export function renderHtml(spec: NestprobeSpec, basePath: string, options: RenderOptions = {}): string {
  const maxHistory = options.maxHistory ?? 5;
  const defaultMetadata = options.defaultMetadata ?? { authorization: '', 'x-trace-id': '' };
  const readOnly = options.readOnly ?? false;

  // Server-side HTML escaping to prevent XSS from user-controlled values
  const h = (str: string | number): string =>
    String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  // Safe JSON serialization for embedding in <script> (prevents </script> injection)
  const safeJson = (obj: unknown): string =>
    JSON.stringify(obj).replace(/<\//g, '<\\/');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${h(spec.title)} — Nestprobe</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    :root {
      --bg: #0a0a0a;
      --surface: #141414;
      --surface-2: #1e1e1e;
      --border: #2a2a2a;
      --text: #e5e5e5;
      --text-muted: #888;
      --accent: #3b82f6;
      --accent-hover: #2563eb;
      --green: #22c55e;
      --red: #ef4444;
      --yellow: #eab308;
      --purple: #c084fc;
      --orange: #f97316;
      --cyan: #22d3ee;
      --font: 'SF Mono', 'Cascadia Code', 'Fira Code', monospace;
    }
    body { font-family: var(--font); background: var(--bg); color: var(--text); display: flex; height: 100vh; overflow: hidden; }

    /* Mobile toggle */
    .menu-toggle { display: none; position: fixed; top: 10px; left: 10px; z-index: 100; background: var(--surface); border: 1px solid var(--border); border-radius: 4px; color: var(--text); font-size: 18px; width: 36px; height: 36px; cursor: pointer; line-height: 36px; text-align: center; }
    .sidebar-overlay { display: none; }

    /* Sidebar */
    .sidebar { width: 280px; background: var(--surface); border-right: 1px solid var(--border); overflow-y: auto; flex-shrink: 0; z-index: 50; }
    .sidebar-header { padding: 16px; border-bottom: 1px solid var(--border); }
    .sidebar-header h1 { font-size: 14px; font-weight: 600; }
    .sidebar-header .version { font-size: 11px; color: var(--text-muted); }
    .sidebar-search { padding: 8px 12px; }
    .sidebar-search input { width: 100%; padding: 6px 10px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 4px; color: var(--text); font-family: var(--font); font-size: 12px; outline: none; }
    .sidebar-search input:focus { border-color: var(--accent); }
    .group-label { padding: 8px 12px 4px; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: var(--text-muted); }
    .contract-item { padding: 8px 12px; cursor: pointer; font-size: 12px; display: flex; align-items: center; gap: 8px; border-left: 2px solid transparent; }
    .contract-item:hover { background: var(--surface-2); }
    .contract-item.active { background: var(--surface-2); border-left-color: var(--accent); }
    .badge { font-size: 9px; padding: 2px 6px; border-radius: 3px; font-weight: 600; text-transform: uppercase; }
    .badge-message { background: #1e3a5f; color: #60a5fa; }
    .badge-event { background: #3b2f1a; color: var(--yellow); }
    .badge-tcp { background: #1a3b2f; color: var(--green); }
    .badge-grpc { background: #2d1a3b; color: var(--purple); }
    .badge-tag { background: #1e293b; color: #94a3b8; font-size: 9px; padding: 1px 5px; border-radius: 3px; }
    .badge-deprecated { background: #451a03; color: var(--orange); }
    .contract-item.deprecated .contract-label { text-decoration: line-through; color: var(--text-muted); }
    .contract-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .deprecated-banner { background: #451a03; border: 1px solid #78350f; border-radius: 4px; padding: 6px 10px; font-size: 11px; color: var(--orange); margin-bottom: 12px; }
    .tags-row { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 12px; }

    /* Main */
    .main { flex: 1; overflow-y: auto; padding: 24px; }
    .empty-state { display: flex; align-items: center; justify-content: center; height: 100%; color: var(--text-muted); font-size: 14px; }
    .contract-detail h2 { font-size: 16px; margin-bottom: 4px; }
    .contract-meta { font-size: 12px; color: var(--text-muted); margin-bottom: 16px; }
    .section { margin-bottom: 20px; }
    .section-title { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: var(--text-muted); margin-bottom: 8px; }

    /* Collapsible section header */
    .section-header { display: flex; align-items: center; gap: 6px; cursor: pointer; user-select: none; margin-bottom: 8px; }
    .section-header:hover .section-title { color: var(--text); }
    .section-header .section-title { margin-bottom: 0; }
    .section-chevron { font-size: 10px; color: var(--text-muted); transition: transform 0.15s; }
    .section-chevron.closed { transform: rotate(-90deg); }
    .section-body { overflow: hidden; transition: max-height 0.2s ease; }
    .section-body.closed { display: none; }

    /* JSON Schema View */
    .schema-json {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 14px 16px;
      font-size: 12px;
      line-height: 1.8;
      overflow-x: auto;
      white-space: pre;
    }
    .sj-brace { color: var(--text-muted); }
    .sj-key { color: var(--accent); }
    .sj-type { color: var(--green); font-style: italic; }
    .sj-type-num { color: var(--orange); font-style: italic; }
    .sj-type-bool { color: var(--purple); font-style: italic; }
    .sj-type-obj { color: var(--cyan); font-style: italic; }
    .sj-comment { color: #555; font-style: italic; }
    .sj-required { color: var(--red); font-size: 10px; font-weight: 600; }
    .sj-optional { color: var(--text-muted); font-size: 10px; }

    /* Collapsible toggle */
    .sj-toggle {
      cursor: pointer;
      user-select: none;
      display: inline;
    }
    .sj-toggle:hover { text-decoration: underline; text-decoration-color: var(--text-muted); }
    .sj-arrow {
      display: inline-block;
      width: 12px;
      font-size: 10px;
      color: var(--text-muted);
      transition: transform 0.15s;
    }
    .sj-arrow.collapsed { transform: rotate(-90deg); }
    .sj-children { overflow: hidden; }
    .sj-children.collapsed { display: none; }
    .sj-collapsed-hint { color: var(--text-muted); font-style: italic; font-size: 11px; }

    /* Executor */
    .executor { background: var(--surface); border: 1px solid var(--border); border-radius: 6px; padding: 16px; }
    .executor-field { margin-bottom: 10px; }
    .executor-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--text-muted); display: block; margin-bottom: 4px; }
    .executor textarea { width: 100%; min-height: 120px; padding: 10px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 4px; color: var(--text); font-family: var(--font); font-size: 12px; resize: vertical; outline: none; tab-size: 2; }
    .executor .metadata-textarea { min-height: 70px; border-color: #2d1a3b; }
    .executor .metadata-textarea:focus { border-color: var(--purple); }
    .executor textarea:focus { border-color: var(--accent); }
    .btn-execute { margin-top: 10px; padding: 8px 20px; background: var(--accent); color: white; border: none; border-radius: 4px; font-family: var(--font); font-size: 12px; cursor: pointer; font-weight: 600; }
    .btn-execute:hover { background: var(--accent-hover); }
    .btn-execute:disabled { opacity: 0.5; cursor: not-allowed; }
    .response-box { margin-top: 12px; padding: 12px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 4px; font-size: 12px; white-space: pre-wrap; max-height: 400px; overflow-y: auto; }
    .response-success { border-left: 3px solid var(--green); }
    .response-error { border-left: 3px solid var(--red); }
    .response-meta { font-size: 11px; color: var(--text-muted); margin-top: 6px; }
    .error-header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
    .error-code { background: var(--red); color: white; font-size: 10px; padding: 2px 6px; border-radius: 3px; font-weight: 600; }
    .error-message { color: var(--red); font-weight: 500; }
    .error-details { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border); color: var(--text-muted); font-size: 11px; }

    /* JSON validation error */
    .json-error { color: var(--red); font-size: 11px; margin-top: 4px; }

    /* Response toolbar */
    .response-toolbar { display: flex; align-items: center; justify-content: space-between; margin-top: 6px; }
    .btn-copy { background: none; border: 1px solid var(--border); border-radius: 3px; color: var(--text-muted); font-family: var(--font); font-size: 10px; padding: 2px 8px; cursor: pointer; }
    .btn-copy:hover { color: var(--text); border-color: var(--text-muted); }
    .btn-copy.copied { color: var(--green); border-color: var(--green); }

    /* Event feedback */
    .response-event { border-left: 3px solid var(--yellow); }

    /* History */
    .history-row { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; }
    .btn-history { background: none; border: 1px solid var(--border); border-radius: 3px; color: var(--text-muted); font-family: var(--font); font-size: 10px; padding: 2px 8px; cursor: pointer; }
    .btn-history:hover { color: var(--text); border-color: var(--text-muted); }
    .btn-history.active { color: var(--accent); border-color: var(--accent); }

    /* Responsive */
    @media (max-width: 768px) {
      .menu-toggle { display: block; }
      .sidebar {
        position: fixed; top: 0; left: 0; height: 100vh; width: 280px;
        transform: translateX(-100%); transition: transform 0.2s ease;
      }
      .sidebar.open { transform: translateX(0); }
      .sidebar-overlay {
        display: none; position: fixed; top: 0; left: 0; right: 0; bottom: 0;
        background: rgba(0,0,0,0.5); z-index: 40;
      }
      .sidebar-overlay.open { display: block; }
      .main { padding: 56px 12px 12px; }
      .schema-json { font-size: 11px; padding: 10px; }
      .executor textarea { font-size: 11px; min-height: 100px; }
      .contract-detail h2 { font-size: 14px; }
    }

    @media (max-width: 480px) {
      .sidebar { width: 100%; }
      .main { padding: 52px 8px 8px; }
      .executor { padding: 10px; }
      .btn-execute { width: 100%; }
    }
  </style>
</head>
<body>
  <button class="menu-toggle" id="menu-toggle" onclick="toggleSidebar()">&#9776;</button>
  <div class="sidebar-overlay" id="sidebar-overlay" onclick="toggleSidebar()"></div>
  <div class="sidebar" id="sidebar">
    <div class="sidebar-header">
      <h1>${h(spec.title)}</h1>
      <div class="version">v${h(spec.version)} &middot; ${spec.contracts.length} contracts</div>
    </div>
    <div class="sidebar-search">
      <input type="text" id="search" placeholder="Search patterns..." />
    </div>
    <div id="contract-list"></div>
  </div>
  <div class="main" id="main">
    <div class="empty-state">Select a contract from the sidebar</div>
  </div>

  <script>
    const SPEC = ${safeJson(spec)};
    const BASE = ${safeJson(basePath)}.replace(/\\/+$/, '');
    const READ_ONLY = ${readOnly};
    const DEFAULT_METADATA = ${safeJson(defaultMetadata)};

    const listEl = document.getElementById('contract-list');
    const mainEl = document.getElementById('main');
    const searchEl = document.getElementById('search');
    const sidebarEl = document.getElementById('sidebar');
    const overlayEl = document.getElementById('sidebar-overlay');
    let toggleId = 0;
    const isMobile = () => window.innerWidth <= 768;

    function toggleSidebar() {
      sidebarEl.classList.toggle('open');
      overlayEl.classList.toggle('open');
    }

    function closeSidebar() {
      if (isMobile()) {
        sidebarEl.classList.remove('open');
        overlayEl.classList.remove('open');
      }
    }

    function matchesFilter(c, lower) {
      if (!lower) return true;
      const label = patternLabel(c.pattern).toLowerCase();
      if (label.includes(lower)) return true;
      if (c.controller.toLowerCase().includes(lower)) return true;
      if (c.summary && c.summary.toLowerCase().includes(lower)) return true;
      if (c.tags && c.tags.some(t => t.toLowerCase().includes(lower))) return true;
      return false;
    }

    function renderList(filter = '') {
      const lower = filter.toLowerCase();
      const grouped = {};
      for (const c of SPEC.contracts) {
        if (!matchesFilter(c, lower)) continue;
        const group = c.transport.toUpperCase();
        if (!grouped[group]) grouped[group] = [];
        grouped[group].push(c);
      }
      listEl.innerHTML = '';
      for (const [group, contracts] of Object.entries(grouped)) {
        const lbl = document.createElement('div');
        lbl.className = 'group-label';
        lbl.textContent = group;
        listEl.appendChild(lbl);
        for (const c of contracts) {
          const item = document.createElement('div');
          item.className = 'contract-item' + (c.deprecated ? ' deprecated' : '');
          item.dataset.id = c.id;
          const depBadge = c.deprecated ? ' <span class="badge badge-deprecated">DEP</span>' : '';
          item.innerHTML = \`<span class="badge badge-\${c.patternType}">\${c.patternType === 'message' ? 'REQ' : 'EVT'}</span><span class="contract-label">\${patternLabel(c.pattern)}</span>\${depBadge}\`;
          item.onclick = () => { selectContract(c.id); closeSidebar(); };
          listEl.appendChild(item);
        }
      }
    }

    function patternLabel(p) {
      if (typeof p === 'string') return p;
      if (p && typeof p === 'object') {
        if (p.service && p.rpc) return p.service + '/' + p.rpc;
        if (p.cmd) return p.cmd;
        return JSON.stringify(p);
      }
      return String(p);
    }

    function selectContract(id) {
      toggleId = 0;
      document.querySelectorAll('.contract-item').forEach(el => el.classList.toggle('active', el.dataset.id === id));
      const c = SPEC.contracts.find(x => x.id === id);
      if (!c) return;

      let html = '<div class="contract-detail">';
      html += \`<h2>\${c.summary || patternLabel(c.pattern)}</h2>\`;
      const isStream = c.streaming && c.streaming !== 'no_stream';
      html += \`<div class="contract-meta">\${c.controller}.\${c.method}() &middot; <span class="badge badge-\${c.transport}">\${c.transport}</span> <span class="badge badge-\${c.patternType}">\${c.patternType}</span>\`;
      if (isStream) html += ' <span class="badge" style="background:#164e63;color:var(--cyan)">STREAM</span>';
      if (c.deprecated) html += ' <span class="badge badge-deprecated">DEPRECATED</span>';
      html += '</div>';

      if (c.deprecated) html += '<div class="deprecated-banner">This handler is deprecated and may be removed in a future version.</div>';

      if (c.tags && c.tags.length) {
        html += '<div class="tags-row">' + c.tags.map(t => '<span class="badge badge-tag">' + esc(t) + '</span>').join('') + '</div>';
      }

      if (c.description) html += \`<div class="section"><p>\${c.description}</p></div>\`;

      // Execute section
      const scaffold = buildScaffold(c.request || []);
      const isGrpc = c.transport === 'grpc';
      const isEvent = c.patternType === 'event';

      if (isStream) {
        html += '<div class="section"><div class="section-title">Execute</div><div class="executor"><div style="color:var(--text-muted);font-size:12px">Streaming methods cannot be executed from the browser. Use a gRPC client like <b>grpcurl</b> or <b>Postman</b>.</div></div></div>';
      } else if (READ_ONLY) {
        html += '<div class="section"><div class="section-title">Payload</div><div class="executor"><div class="executor-field"><textarea id="payload" readonly>' + JSON.stringify(scaffold, null, 2) + '</textarea></div><div style="color:var(--text-muted);font-size:11px;margin-top:6px">Read-only mode — Execute is disabled.</div></div></div>';
      } else {
        const savedPayload = loadHistory(c.id);
        const payloadValue = savedPayload ?? JSON.stringify(scaffold, null, 2);
        const defaultMeta = JSON.stringify(DEFAULT_METADATA, null, 2);
        const metadataBlock = isGrpc
          ? '<div class="executor-field"><label class="executor-label">Metadata <span class="sj-comment">(gRPC headers)</span></label><textarea id="metadata" class="metadata-textarea" oninput="validateJson()">' + defaultMeta + '</textarea><div id="meta-error" class="json-error"></div></div>'
          : '';
        const historyKeys = MAX_HISTORY > 0 ? getHistoryKeys(c.id) : [];
        const historyBlock = historyKeys.length > 0
          ? '<div class="history-row"><span style="font-size:10px;color:var(--text-muted)">History:</span>' + historyKeys.map((k, i) => '<button class="btn-history" onclick="loadHistoryEntry(\\'' + c.id + '\\',' + i + ')">' + (i + 1) + '</button>').join('') + '<button class="btn-history" onclick="clearHistory(\\'' + c.id + '\\')">clear</button></div>'
          : '';
        html += \`<div class="section"><div class="section-title">Execute</div><div class="executor">
          \${metadataBlock}
          <div class="executor-field"><label class="executor-label">Payload</label><textarea id="payload" oninput="validateJson()">\${payloadValue}</textarea><div id="json-error" class="json-error"></div></div>
          \${historyBlock}
          <button class="btn-execute" id="btn-exec" onclick="executeContract('\${c.id}', \${isGrpc}, \${isEvent})">Execute</button>
          <div id="response-area"></div>
        </div></div>\`;
      }

      // Then schemas (collapsible sections)
      if (c.request && c.request.length) {
        html += '<div class="section">' + collapsibleSection('Request Schema', renderSchema(c.request, 0), 'schema-json') + '</div>';
      }
      if (c.response && c.response.length) {
        html += '<div class="section">' + collapsibleSection('Response Schema', renderSchema(c.response, 0), 'schema-json') + '</div>';
      }

      html += '</div>';
      mainEl.innerHTML = html;
    }

    // --- Schema JSON renderer with collapse toggles ---

    let sectionId = 0;
    function collapsibleSection(title, content, contentClass) {
      const sid = 'sec' + (sectionId++);
      return '<div class="section-header" onclick="toggleSection(\\''+sid+'\\')">'
        + '<span class="section-chevron" id="'+sid+'-chev">&#9662;</span>'
        + '<span class="section-title">' + title + '</span>'
        + '</div>'
        + '<div class="section-body ' + (contentClass || '') + '" id="'+sid+'">' + content + '</div>';
    }

    function toggleSection(sid) {
      const body = document.getElementById(sid);
      const chev = document.getElementById(sid + '-chev');
      if (!body) return;
      body.classList.toggle('closed');
      if (chev) chev.classList.toggle('closed');
    }

    function renderSchema(params, depth) {
      if (!params || !params.length) return '<span class="sj-brace">{}</span>';
      const ind = indent(depth);
      const ind1 = indent(depth + 1);
      let out = '<span class="sj-brace">{</span>\\n';
      out += renderParamLines(params, depth + 1);
      out += ind + '<span class="sj-brace">}</span>';
      return out;
    }

    function renderParamLines(params, depth) {
      let out = '';
      const ind = indent(depth);
      for (let i = 0; i < params.length; i++) {
        const p = params[i];
        const comma = i < params.length - 1 ? '<span class="sj-brace">,</span>' : '';
        const badge = p.required !== false ? '<span class="sj-required"> *</span>' : '<span class="sj-optional"> ?</span>';
        const comment = p.description ? '  <span class="sj-comment">// ' + esc(p.description) + '</span>' : '';
        const hasChildren = p.children && p.children.length > 0;

        if (hasChildren) {
          const tid = 't' + (toggleId++);
          const openBrace = p.isArray ? '[{' : '{';
          const closeBrace = p.isArray ? '}]' : '}';
          const childCount = p.children.length;

          out += ind + '<span class="sj-toggle" onclick="toggle(\\''+tid+'\\')"><span class="sj-arrow" id="'+tid+'-arrow">\\u25BE</span>'
            + '<span class="sj-key">"' + esc(p.name) + '"</span></span>: '
            + '<span class="sj-brace">' + openBrace + '</span>'
            + badge + comment + '\\n';
          out += '<span class="sj-children" id="'+tid+'">';
          out += renderParamLines(p.children, depth + 1);
          out += ind + '<span class="sj-brace">' + closeBrace + '</span>' + comma;
          out += '</span>';
          out += '<span class="sj-children collapsed" id="'+tid+'-hint">'
            + ind + '<span class="sj-brace">' + closeBrace.replace(/[{}[\\]]/g, (m) => m) + '</span>'
            + '<span class="sj-collapsed-hint"> ' + childCount + ' field' + (childCount > 1 ? 's' : '') + ' </span>'
            + comma
            + '</span>';
          out += '\\n';
        } else if (p.isArray) {
          const itemType = p.type.replace('[]', '') || 'any';
          const cls = getTypeClass(itemType);
          out += ind + '<span class="sj-key">"' + esc(p.name) + '"</span>: <span class="sj-brace">[</span><span class="' + cls + '">' + esc(itemType) + '</span><span class="sj-brace">]</span>' + comma + badge + comment + '\\n';
        } else {
          const cls = getTypeClass(p.type);
          out += ind + '<span class="sj-key">"' + esc(p.name) + '"</span>: <span class="' + cls + '">' + esc(p.type) + '</span>' + comma + badge + comment + '\\n';
        }
      }
      return out;
    }

    function indent(n) { return '  '.repeat(n); }

    function toggle(id) {
      const children = document.getElementById(id);
      const hint = document.getElementById(id + '-hint');
      const arrow = document.getElementById(id + '-arrow');
      if (!children) return;
      const isCollapsed = children.classList.toggle('collapsed');
      if (hint) hint.classList.toggle('collapsed', !isCollapsed);
      if (arrow) arrow.classList.toggle('collapsed', isCollapsed);
    }

    function getTypeClass(type) {
      if (!type) return 'sj-type';
      const t = type.replace('[]', '');
      if (['number','float','double','int32','int64','uint32','uint64','sint32','sint64'].includes(t)) return 'sj-type-num';
      if (t === 'boolean' || t === 'bool') return 'sj-type-bool';
      if (t === 'string' || t === 'Date') return 'sj-type';
      return 'sj-type-obj';
    }

    function esc(s) {
      if (!s) return '';
      return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function buildScaffold(params) {
      const obj = {};
      for (const p of params) {
        if (p.isArray && p.children && p.children.length) {
          obj[p.name] = [buildScaffold(p.children)];
        } else if (p.children && p.children.length) {
          obj[p.name] = buildScaffold(p.children);
        } else if (p.isArray) {
          obj[p.name] = [];
        } else if (p.example !== undefined && p.example !== '') {
          obj[p.name] = p.example;
        } else if (p.type === 'string') {
          obj[p.name] = '';
        } else if (['number','double','float','int32','int64'].includes(p.type)) {
          obj[p.name] = 0;
        } else if (p.type === 'boolean' || p.type === 'bool') {
          obj[p.name] = false;
        } else {
          obj[p.name] = null;
        }
      }
      return obj;
    }

    function formatResponse(data) {
      if (data === null || data === undefined) return esc(String(data));
      if (typeof data !== 'object') return esc(JSON.stringify(data, null, 2));
      return syntaxHighlight(JSON.stringify(data, null, 2));
    }

    function syntaxHighlight(json) {
      return json.replace(/("(\\\\u[a-zA-Z0-9]{4}|\\\\[^u]|[^\\\\"])*")(\\s*:)?/g, (match, str, _, colon) => {
        if (colon) return '<span class="sj-key">' + esc(str) + '</span>:';
        return '<span class="sj-type">' + esc(str) + '</span>';
      }).replace(/\\b(true|false)\\b/g, '<span class="sj-type-bool">$1</span>')
        .replace(/\\b(null)\\b/g, '<span class="sj-comment">$1</span>')
        .replace(/\\b(-?\\d+\\.?\\d*)\\b/g, '<span class="sj-type-num">$1</span>');
    }

    // --- JSON validation ---
    function validateJsonField(fieldId, errorId) {
      const el = document.getElementById(fieldId);
      const errEl = document.getElementById(errorId);
      if (!el) return true;
      try {
        JSON.parse(el.value);
        if (errEl) errEl.textContent = '';
        return true;
      } catch (e) {
        if (errEl) errEl.textContent = e.message;
        return false;
      }
    }

    function validateJson() {
      const payloadOk = validateJsonField('payload', 'json-error');
      const metaEl = document.getElementById('metadata');
      const metaOk = metaEl ? validateJsonField('metadata', 'meta-error') : true;
      return payloadOk && metaOk;
    }

    // --- History (localStorage) ---
    const HISTORY_KEY = 'nestprobe:history';
    const MAX_HISTORY = ${maxHistory};

    function getHistory() {
      try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}'); } catch { return {}; }
    }

    function saveHistory(contractId, payload) {
      if (MAX_HISTORY <= 0) return;
      const all = getHistory();
      if (!all[contractId]) all[contractId] = [];
      const str = JSON.stringify(payload);
      all[contractId] = all[contractId].filter(h => JSON.stringify(h) !== str);
      all[contractId].unshift(payload);
      all[contractId] = all[contractId].slice(0, MAX_HISTORY);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(all));
    }

    function loadHistory(contractId) {
      const all = getHistory();
      const entries = all[contractId];
      if (entries && entries.length) return JSON.stringify(entries[0], null, 2);
      return null;
    }

    function getHistoryKeys(contractId) {
      const all = getHistory();
      return all[contractId] || [];
    }

    function loadHistoryEntry(contractId, index) {
      const all = getHistory();
      const entry = all[contractId]?.[index];
      if (entry) {
        const el = document.getElementById('payload');
        if (el) el.value = JSON.stringify(entry, null, 2);
        validateJson();
      }
    }

    function clearHistory(contractId) {
      const all = getHistory();
      delete all[contractId];
      localStorage.setItem(HISTORY_KEY, JSON.stringify(all));
      // Re-render to remove history buttons
      selectContract(contractId);
    }

    // --- Copy to clipboard ---
    let lastResponseRaw = null;

    function copyResponse() {
      if (!lastResponseRaw) return;
      const text = typeof lastResponseRaw === 'string' ? lastResponseRaw : JSON.stringify(lastResponseRaw, null, 2);
      navigator.clipboard.writeText(text).then(() => {
        const btn = document.getElementById('btn-copy');
        if (btn) { btn.textContent = 'copied'; btn.classList.add('copied'); setTimeout(() => { btn.textContent = 'copy'; btn.classList.remove('copied'); }, 1500); }
      });
    }

    // --- Execute ---
    async function executeContract(id, withMetadata, isEvent) {
      const btn = document.getElementById('btn-exec');
      const area = document.getElementById('response-area');
      const payloadEl = document.getElementById('payload');
      const metadataEl = document.getElementById('metadata');

      if (!validateJson()) return;

      btn.disabled = true;
      btn.textContent = 'Executing...';
      area.innerHTML = '';
      lastResponseRaw = null;

      try {
        const payload = JSON.parse(payloadEl.value);
        saveHistory(id, payload);

        const reqBody = { contractId: id, payload };
        if (withMetadata && metadataEl) {
          try { reqBody.metadata = JSON.parse(metadataEl.value); } catch {}
        }
        const res = await fetch(BASE + '/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reqBody),
        });
        const data = await res.json();
        lastResponseRaw = data.data || data.error;

        let cls, resBody;
        if (data.success && isEvent) {
          cls = 'response-event';
          resBody = 'Event emitted successfully. This is a fire-and-forget pattern — no response is expected from the handler.';
        } else if (data.success) {
          cls = 'response-success';
          resBody = formatResponse(data.data);
        } else {
          cls = 'response-error';
          resBody = formatError(data.error);
        }

        area.innerHTML = \`<div class="response-box \${cls}">\${resBody}</div><div class="response-toolbar"><span class="response-meta">\${data.durationMs}ms</span><button class="btn-copy" id="btn-copy" onclick="copyResponse()">copy</button></div>\`;
      } catch (e) {
        area.innerHTML = \`<div class="response-box response-error">\${esc(e.message)}</div>\`;
      }

      btn.disabled = false;
      btn.textContent = 'Execute';
    }

    function formatError(err) {
      if (!err) return esc('Unknown error');
      if (typeof err === 'string') return esc(err);

      let html = '<div class="error-header">';
      if (err.code !== undefined) html += '<span class="error-code">' + esc(String(err.code)) + '</span>';
      if (err.status) html += '<span class="error-code" style="background:#7c3aed">' + esc(err.status) + '</span>';

      // message can be string or array of strings (validation errors)
      const msg = err.message;
      if (Array.isArray(msg)) {
        html += '<span class="error-message">' + esc(msg[0]) + '</span>';
        html += '</div>';
        if (msg.length > 1) {
          html += '<div class="error-details" style="margin-top:4px">';
          for (const m of msg) {
            html += '<div style="padding:1px 0;color:var(--red)">&bull; ' + esc(m) + '</div>';
          }
          html += '</div>';
        }
      } else {
        html += '<span class="error-message">' + esc(msg || 'Error') + '</span>';
        html += '</div>';
      }

      if (err.details && typeof err.details === 'object') {
        html += '<div class="error-details">' + syntaxHighlight(JSON.stringify(err.details, null, 2)) + '</div>';
      }

      return html;
    }

    searchEl.addEventListener('input', (e) => renderList(e.target.value));
    renderList();
  </script>
</body>
</html>`;
}
