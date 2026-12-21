import path from 'node:path';
import { parse } from '@babel/parser';

const JS_TS_EXTS = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts']);
const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'all', 'use']);
const MAX_CHUNK_CHARS = 3200; // ~750-800 tokens
const OVERLAP_LINES = 8;

function getBabelPlugins(ext) {
  const plugins = [
    'decorators-legacy',
    'classProperties',
    'classPrivateProperties',
    'classPrivateMethods',
    'dynamicImport',
    'exportDefaultFrom',
    'topLevelAwait',
  ];
  if (ext === '.ts' || ext === '.tsx' || ext === '.mts' || ext === '.cts') {
    plugins.push('typescript');
  }
  if (ext === '.jsx' || ext === '.tsx' || ext === '.js') {
    plugins.push('jsx');
  }
  return plugins;
}

function sliceLines(lines, startLine, endLine) {
  const s = Math.max(1, startLine);
  const e = Math.min(lines.length, endLine);
  return lines.slice(s - 1, e).join('\n');
}

function splitLargeBlock({ filePath, content, startLine, symbol, type }) {
  if (content.length <= MAX_CHUNK_CHARS) {
    const endLine = startLine + content.split('\n').length - 1;
    return [
      {
        path: filePath,
        startLine,
        endLine,
        page: null,
        type,
        symbol,
        text: content,
      },
    ];
  }

  const lines = content.split('\n');
  const chunks = [];
  let cursor = 0;
  let part = 1;

  while (cursor < lines.length) {
    let charCount = 0;
    let endIdx = cursor;
    while (endIdx < lines.length && (charCount + lines[endIdx].length + 1 <= MAX_CHUNK_CHARS || endIdx === cursor)) {
      charCount += lines[endIdx].length + 1;
      endIdx += 1;
    }

    const slice = lines.slice(cursor, endIdx).join('\n').trim();
    if (slice) {
      chunks.push({
        path: filePath,
        startLine: startLine + cursor,
        endLine: startLine + endIdx - 1,
        page: null,
        type,
        symbol: part === 1 ? symbol : `${symbol} (part ${part})`,
        text: slice,
      });
      part += 1;
    }

    if (endIdx >= lines.length) break;
    cursor = Math.max(cursor + 1, endIdx - OVERLAP_LINES);
  }

  return chunks;
}

function getMemberName(node) {
  if (!node) return '';
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression') {
    const obj = getMemberName(node.object);
    const prop = node.computed ? '' : getMemberName(node.property);
    return obj && prop ? `${obj}.${prop}` : obj || prop;
  }
  return '';
}

function detectRouteSymbol(callNode) {
  if (callNode?.type !== 'CallExpression') return null;
  const callee = callNode.callee;
  if (callee?.type !== 'MemberExpression' || callee.computed) return null;
  const method = callee.property?.type === 'Identifier' ? callee.property.name.toLowerCase() : '';
  if (!HTTP_METHODS.has(method)) return null;

  const target = getMemberName(callee.object);
  const looksLikeRouter = /(?:^|\.)(?:app|router|server|api|v\d+Router|\w*Router)$/i.test(target);
  if (!looksLikeRouter) return null;

  const firstArg = callNode.arguments?.[0];
  if (firstArg?.type === 'StringLiteral' && firstArg.value.startsWith('/')) {
    return `${method.toUpperCase()} ${firstArg.value}`;
  }
  return null;
}

function extractNodeSymbol(node) {
  if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') {
    if (node.declaration) {
      return extractNodeSymbol(node.declaration);
    }
    return null;
  }

  if (node.type === 'FunctionDeclaration') {
    return { symbol: node.id?.name || 'default function', kind: 'function' };
  }

  if (node.type === 'ClassDeclaration') {
    return { symbol: node.id?.name || 'default class', kind: 'class' };
  }

  if (node.type === 'VariableDeclaration' && node.declarations?.length > 0) {
    const decl = node.declarations[0];
    if (
      decl.id?.type === 'Identifier' &&
      decl.init &&
      ['ArrowFunctionExpression', 'FunctionExpression', 'ClassExpression'].includes(decl.init.type)
    ) {
      const kind = decl.init.type === 'ClassExpression' ? 'class' : 'function';
      return { symbol: decl.id.name, kind };
    }
  }

  if (node.type === 'ExpressionStatement') {
    const route = detectRouteSymbol(node.expression);
    if (route) {
      return { symbol: route, kind: 'route' };
    }
  }

  return null;
}

function extractClassMembers(classNode, className, lines, filePath) {
  const chunks = [];
  const bodyItems = classNode.body?.body || [];
  for (const item of bodyItems) {
    if (!item.loc) continue;
    if (item.type === 'ClassMethod' || item.type === 'ClassPrivateMethod') {
      const name = item.key?.name || item.key?.id?.name || 'method';
      const text = sliceLines(lines, item.loc.start.line, item.loc.end.line);
      chunks.push(
        ...splitLargeBlock({
          filePath,
          content: text,
          startLine: item.loc.start.line,
          symbol: `${className}.${name}`,
          type: 'code',
        })
      );
    }
  }
  return chunks;
}

export function chunkTextByLines(filePath, content, type = 'code') {
  const trimmed = content.trim();
  if (!trimmed) return [];
  return splitLargeBlock({
    filePath,
    content,
    startLine: 1,
    symbol: path.basename(filePath),
    type,
  });
}

export function chunkJsTsFile(filePath, content) {
  const ext = path.extname(filePath).toLowerCase();
  if (!content.trim()) return [];

  let ast;
  try {
    ast = parse(content, {
      sourceType: 'unambiguous',
      allowReturnOutsideFunction: true,
      allowImportExportEverywhere: true,
      allowSuperOutsideMethod: true,
      errorRecovery: true,
      plugins: getBabelPlugins(ext),
    });
  } catch {
    return chunkTextByLines(filePath, content, 'code');
  }

  const lines = content.split('\n');
  const chunks = [];
  const coveredLines = new Set();

  function markCovered(startLine, endLine) {
    for (let l = startLine; l <= endLine; l += 1) {
      coveredLines.add(l);
    }
  }

  for (const stmt of ast.program.body) {
    if (!stmt.loc) continue;
    const startLine = stmt.loc.start.line;
    const endLine = stmt.loc.end.line;
    const info = extractNodeSymbol(stmt);

    if (!info) continue;

    const text = sliceLines(lines, startLine, endLine);
    const declNode =
      stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportDefaultDeclaration'
        ? stmt.declaration
        : stmt;

    if (info.kind === 'class' && text.length > MAX_CHUNK_CHARS && declNode?.type === 'ClassDeclaration') {
      const memberChunks = extractClassMembers(declNode, info.symbol, lines, filePath);
      if (memberChunks.length > 0) {
        chunks.push(...memberChunks);
        markCovered(startLine, endLine);
        continue;
      }
    }

    chunks.push(
      ...splitLargeBlock({
        filePath,
        content: text,
        startLine,
        symbol: info.symbol,
        type: info.kind === 'route' ? 'route' : 'code',
      })
    );
    markCovered(startLine, endLine);
  }

  // Group remaining top-level lines (imports, constants, config exports) so context isn't lost
  let rangeStart = null;
  const flushRange = (endLine) => {
    if (rangeStart === null) return;
    const text = sliceLines(lines, rangeStart, endLine);
    if (text.trim().length >= 30) {
      chunks.push(
        ...splitLargeBlock({
          filePath,
          content: text,
          startLine: rangeStart,
          symbol: `${path.basename(filePath)}:module`,
          type: 'code',
        })
      );
    }
    rangeStart = null;
  };

  for (let lineNo = 1; lineNo <= lines.length; lineNo += 1) {
    if (!coveredLines.has(lineNo)) {
      if (rangeStart === null) rangeStart = lineNo;
    } else if (rangeStart !== null) {
      flushRange(lineNo - 1);
    }
  }
  flushRange(lines.length);

  if (chunks.length === 0) {
    return chunkTextByLines(filePath, content, 'code');
  }

  chunks.sort((a, b) => a.startLine - b.startLine);
  return chunks;
}

export function chunkCodeFile(filePath, content) {
  const ext = path.extname(filePath).toLowerCase();
  if (JS_TS_EXTS.has(ext)) {
    return chunkJsTsFile(filePath, content);
  }
  const type = ext === '.md' || ext === '.mdx' || ext === '.txt' ? 'doc' : 'code';
  return chunkTextByLines(filePath, content, type);
}
