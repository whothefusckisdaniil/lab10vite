/**
 * Valve's two text formats, as far as the Midway of Madness files need them.
 *
 * KV1 ("DOTAAbilities" { "key" "value" … }): quoted (or bare) tokens and
 * braces, // comments, [$PLATFORM] conditions dropped. A repeated key keeps
 * its first value (as the game's loader does for localization).
 *
 * KV3 text (.vdata): `key = value`, { } objects, [ ] arrays with trailing
 * commas, strings, numbers, true/false/null, typed strings (panorama:"…",
 * resource_name:"…" → the string), // and /* *\/ comments, """multi-line""".
 */

export function parseKV1(src) {
  let i = 0;
  const n = src.length;
  function skip() {
    for (;;) {
      while (i < n && /\s|﻿/.test(src[i])) i++;
      if (src[i] === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      return;
    }
  }
  function token() {
    skip();
    if (i >= n) return null;
    const c = src[i];
    if (c === '{' || c === '}') { i++; return { brace: c }; }
    if (c === '"') {
      i++;
      let s = '';
      while (i < n && src[i] !== '"') {
        if (src[i] === '\\' && i + 1 < n) { const e = src[i + 1]; s += e === 'n' ? '\n' : e === 't' ? '\t' : e; i += 2; continue; }
        s += src[i++];
      }
      i++;
      return { s };
    }
    if (c === '[') { while (i < n && src[i] !== ']') i++; i++; return token(); } // [$WIN32] etc.
    let s = '';
    while (i < n && !/[\s{}"]/.test(src[i])) s += src[i++];
    return { s };
  }
  function object() {
    const out = {};
    for (;;) {
      const k = token();
      if (!k || k.brace === '}') return out;
      const v = token();
      if (!v) return out;
      const val = v.brace === '{' ? object() : v.s;
      if (!(k.s in out)) out[k.s] = val;
    }
  }
  return object();
}

/** A KV1 localization file's tokens, keys lowercased (the game looks them up without case). */
export function locTokens(src) {
  const root = parseKV1(src);
  const lang = root.lang ?? root.Lang ?? Object.values(root)[0];
  const tokens = lang?.Tokens ?? lang?.tokens ?? {};
  const out = new Map();
  for (const [k, v] of Object.entries(tokens)) if (typeof v === 'string' && !out.has(k.toLowerCase())) out.set(k.toLowerCase(), v);
  return out;
}

export function parseKV3(src) {
  let i = 0;
  const n = src.length;
  function skip() {
    for (;;) {
      while (i < n && /\s|﻿|,/.test(src[i])) i++;
      if (src.startsWith('<!--', i)) { i = src.indexOf('-->', i) + 3; continue; }
      if (src[i] === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (src[i] === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
      return;
    }
  }
  function str() {
    if (src.startsWith('"""', i)) { const e = src.indexOf('"""', i + 3); const s = src.slice(i + 3, e).replace(/^\r?\n/, '').replace(/\r?\n$/, ''); i = e + 3; return s; }
    i++;
    let s = '';
    while (i < n && src[i] !== '"') { if (src[i] === '\\' && i + 1 < n) { const e = src[i + 1]; s += e === 'n' ? '\n' : e; i += 2; continue; } s += src[i++]; }
    i++;
    return s;
  }
  function value() {
    skip();
    const c = src[i];
    if (c === '{') { i++; return object(); }
    if (c === '[') {
      i++;
      const arr = [];
      for (;;) { skip(); if (src[i] === ']') { i++; return arr; } arr.push(value()); }
    }
    if (c === '"') return str();
    let w = '';
    while (i < n && !/[\s,\]}=]/.test(src[i]) && src[i] !== '"') w += src[i++];
    if (src[i] === '"' && w.endsWith(':')) return str(); // panorama:"…", resource_name:"…"
    if (w === 'true') return true;
    if (w === 'false') return false;
    if (w === 'null') return null;
    if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(w)) return Number(w);
    return w;
  }
  function object() {
    const out = {};
    for (;;) {
      skip();
      if (i >= n || src[i] === '}') { i++; return out; }
      let k = '';
      if (src[i] === '"') k = str();
      else while (i < n && !/[\s=]/.test(src[i])) k += src[i++];
      skip();
      if (src[i] === '=') i++;
      out[k] = value();
    }
  }
  skip();
  if (src[i] === '{') { i++; return object(); }
  return {};
}
