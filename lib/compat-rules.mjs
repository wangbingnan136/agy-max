import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { TRUSTED_PLUGIN_KEYS, verifySignature } from '../packages/core/plugin-trust.mjs';
import { pluginDataDir } from './paths.mjs';

export const COMPAT_RULES_MAX_BYTES = 512 * 1024;
export const DEFAULT_COMPAT_RULES_URL = 'https://github.com/wangbingnan136/agy-max-plugins/releases/latest/download/compat-rules.json';
export const EMPTY_COMPAT_RULES = Object.freeze({
  format: 1,
  kind: 'agy-max-compat-rules',
  version: '',
  updatedAt: '',
  bindings: Object.freeze({}),
  selectors: Object.freeze({}),
  modelAliases: Object.freeze({})
});

const SAFE_KEY_RE = /^[A-Za-z_$][\w$.-]{0,127}$/;
const BANNED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function cleanStringList(raw, maxItems = 12, maxLen = 256) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.length > 0 && item.length <= maxLen) {
      out.push(item);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

function sanitizeBindingRule(rule) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return null;
  const clean = {};
  const includes = cleanStringList(rule.includes, 12, 200);
  if (includes.length) clean.includes = includes;
  const notIncludes = cleanStringList(rule.notIncludes, 8, 200);
  if (notIncludes.length) clean.notIncludes = notIncludes;
  if (typeof rule.startsWith === 'string' && rule.startsWith && rule.startsWith.length <= 200) clean.startsWith = rule.startsWith;
  const displayNames = cleanStringList(rule.displayNames, 8, 120);
  if (displayNames.length) clean.displayNames = displayNames;
  if (Number.isInteger(rule.maxLength) && rule.maxLength > 0 && rule.maxLength <= 50000) clean.maxLength = rule.maxLength;
  if (Number.isInteger(rule.minLength) && rule.minLength > 0 && rule.minLength <= 50000) clean.minLength = rule.minLength;
  if (typeof rule.paramStartsWith === 'string' && rule.paramStartsWith && rule.paramStartsWith.length <= 120) clean.paramStartsWith = rule.paramStartsWith;
  const paramIncludes = cleanStringList(rule.paramIncludes, 8, 120);
  if (paramIncludes.length) clean.paramIncludes = paramIncludes;
  const paramNotIncludes = cleanStringList(rule.paramNotIncludes, 8, 120);
  if (paramNotIncludes.length) clean.paramNotIncludes = paramNotIncludes;
  return Object.keys(clean).length ? clean : null;
}

export function sanitizeCompatRules(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('兼容规则格式无效');
  }
  if (raw.format !== 1 || raw.kind !== 'agy-max-compat-rules') {
    throw new Error('不支持的兼容规则格式');
  }
  const version = typeof raw.version === 'string' && raw.version.length <= 64 ? raw.version.trim() : '';
  if (!version) throw new Error('兼容规则缺少版本号');
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt.length <= 64 ? raw.updatedAt.trim() : '';

  const bindings = Object.create(null);
  if (raw.bindings && typeof raw.bindings === 'object' && !Array.isArray(raw.bindings)) {
    for (const [key, value] of Object.entries(raw.bindings)) {
      if (!SAFE_KEY_RE.test(key) || BANNED_KEYS.has(key)) continue;
      const list = (Array.isArray(value) ? value : [value]).slice(0, 4).map(sanitizeBindingRule).filter(Boolean);
      if (list.length) bindings[key] = list;
    }
  }

  const selectors = Object.create(null);
  if (raw.selectors && typeof raw.selectors === 'object' && !Array.isArray(raw.selectors)) {
    for (const [key, value] of Object.entries(raw.selectors)) {
      if (!SAFE_KEY_RE.test(key) || BANNED_KEYS.has(key)) continue;
      const list = cleanStringList(Array.isArray(value) ? value : [value], 12, 256);
      if (list.length) selectors[key] = list;
    }
  }

  const modelAliases = Object.create(null);
  if (raw.modelAliases && typeof raw.modelAliases === 'object' && !Array.isArray(raw.modelAliases)) {
    for (const [key, value] of Object.entries(raw.modelAliases)) {
      if (!SAFE_KEY_RE.test(key) || BANNED_KEYS.has(key)) continue;
      if (typeof value === 'string' && value.trim() && value.length <= 120) {
        modelAliases[key] = value.trim();
      }
    }
  }

  return {
    format: 1,
    kind: 'agy-max-compat-rules',
    version,
    updatedAt,
    bindings: { ...bindings },
    selectors: { ...selectors },
    modelAliases: { ...modelAliases }
  };
}

export function parseSignedCompatRules(rulesBytes, signatureText, keys = TRUSTED_PLUGIN_KEYS) {
  const buf = Buffer.isBuffer(rulesBytes) ? rulesBytes : Buffer.from(String(rulesBytes || ''), 'utf8');
  if (!buf.length || buf.length > COMPAT_RULES_MAX_BYTES) {
    throw new Error('兼容规则体积超出限制');
  }
  let signature;
  try { signature = JSON.parse(String(signatureText || '')); } catch { signature = null; }
  if (!verifySignature(buf, signature, keys)) {
    throw new Error('兼容规则签名无效或来源不受信任');
  }
  let parsed;
  try { parsed = JSON.parse(buf.toString('utf8')); } catch {
    throw new Error('兼容规则 JSON 解析失败');
  }
  return sanitizeCompatRules(parsed);
}

async function fetchBoundedBytes(fetcher, url, maxBytes = COMPAT_RULES_MAX_BYTES) {
  const res = await fetcher(url, { redirect: 'follow' });
  if (!res?.ok) throw new Error(`下载兼容规则失败 (HTTP ${res?.status ?? 'unknown'})`);
  const declared = Number(res.headers?.get?.('content-length') || 0);
  if (declared > maxBytes) throw new Error('兼容规则文件过大');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error('兼容规则文件过大');
  return buf;
}

function writeAtomic(filePath, content) {
  const temp = `${filePath}.${randomUUID()}.tmp`;
  writeFileSync(temp, content);
  renameSync(temp, filePath);
}

export function createCompatRulesStore({
  dataDir = pluginDataDir(),
  trustedKeys = TRUSTED_PLUGIN_KEYS,
  rulesUrl = DEFAULT_COMPAT_RULES_URL,
  fetcher = globalThis.fetch,
  onError = null
} = {}) {
  const rulesPath = join(dataDir, 'compat-rules.json');
  const sigPath = join(dataDir, 'compat-rules.json.sig');
  let cached = null;
  let lastError = '';
  let lastWarnedError = '';

  function reportError(message) {
    const text = String(message || '兼容规则读取失败');
    lastError = text;
    if (text === lastWarnedError) return;
    lastWarnedError = text;
    if (typeof onError === 'function') {
      try { onError(text); } catch {}
    } else {
      console.warn(`[agy-max] 兼容规则加载失败，已回退内置默认规则：${text}`);
    }
  }

  function read() {
    if (cached) return cached;
    const hasRules = existsSync(rulesPath);
    const hasSig = existsSync(sigPath);
    if (!hasRules && !hasSig) {
      lastError = '';
      lastWarnedError = '';
      return EMPTY_COMPAT_RULES;
    }
    if (!hasRules || !hasSig) {
      reportError(hasRules ? '缺少 compat-rules.json.sig 签名文件' : '缺少 compat-rules.json 规则文件');
      return EMPTY_COMPAT_RULES;
    }
    try {
      const parsed = parseSignedCompatRules(readFileSync(rulesPath), readFileSync(sigPath, 'utf8'), trustedKeys);
      cached = parsed;
      lastError = '';
      lastWarnedError = '';
      return parsed;
    } catch (error) {
      reportError(error?.message || String(error));
      return EMPTY_COMPAT_RULES;
    }
  }

  function importSigned(rulesBytes, signatureText) {
    const buf = Buffer.isBuffer(rulesBytes) ? rulesBytes : Buffer.from(String(rulesBytes || ''), 'utf8');
    const sigText = typeof signatureText === 'string' ? signatureText : JSON.stringify(signatureText);
    const parsed = parseSignedCompatRules(buf, sigText, trustedKeys);
    mkdirSync(dataDir, { recursive: true });
    writeAtomic(rulesPath, buf);
    writeAtomic(sigPath, sigText);
    cached = parsed;
    lastError = '';
    lastWarnedError = '';
    return parsed;
  }

  async function refresh() {
    if (typeof fetcher !== 'function') throw new Error('当前环境不支持在线刷新兼容规则');
    const previous = read();
    const prevVersion = previous.version || '';
    const [rulesBuf, sigBuf] = await Promise.all([
      fetchBoundedBytes(fetcher, rulesUrl, COMPAT_RULES_MAX_BYTES),
      fetchBoundedBytes(fetcher, `${rulesUrl}.sig`, 16 * 1024)
    ]);
    const parsed = importSigned(rulesBuf, sigBuf.toString('utf8'));
    return {
      ok: true,
      updated: JSON.stringify(parsed) !== JSON.stringify(previous),
      previousVersion: prevVersion,
      version: parsed.version,
      bindingCount: Object.keys(parsed.bindings).length,
      selectorCount: Object.keys(parsed.selectors).length,
      modelAliasCount: Object.keys(parsed.modelAliases).length
    };
  }

  function status() {
    const current = read();
    return {
      loaded: Boolean(current.version),
      version: current.version || '',
      updatedAt: current.updatedAt || '',
      bindingCount: Object.keys(current.bindings || {}).length,
      selectorCount: Object.keys(current.selectors || {}).length,
      modelAliasCount: Object.keys(current.modelAliases || {}).length,
      ...(lastError ? { error: lastError } : {})
    };
  }

  return { read, importSigned, refresh, status, rulesPath, sigPath };
}
