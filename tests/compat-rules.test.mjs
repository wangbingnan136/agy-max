import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCompatRulesStore, parseSignedCompatRules, sanitizeCompatRules } from '../lib/compat-rules.mjs';
import { nativeSource } from '../lib/native-host.mjs';
import { makeSigner } from './helpers/plugin-fixtures.mjs';

const signer = makeSigner();
const stranger = makeSigner();

test('parseSignedCompatRules verifies Ed25519 signature, rejects tampering, and strips unsafe keys', () => {
  const payload = {
    format: 1,
    kind: 'agy-max-compat-rules',
    version: '2026.12.25.1',
    bindings: {
      menu: { includes: ['onRenameClick:', 'futureToken'], maxLength: 2000 },
      __proto__: { includes: ['evil'] },
      'bad key': { includes: ['ignored'] }
    },
    selectors: {
      composerStrip: ['[data-testid="model-selector-trigger"]']
    },
    modelAliases: {
      MODEL_FUTURE: 'Future Model'
    }
  };
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const sig = JSON.stringify(signer.sign(bytes));

  const parsed = parseSignedCompatRules(bytes, sig, signer.keys);
  assert.equal(parsed.version, '2026.12.25.1');
  assert.deepEqual(parsed.bindings.menu, [{ includes: ['onRenameClick:', 'futureToken'], maxLength: 2000 }]);
  assert.equal(Object.hasOwn(parsed.bindings, '__proto__'), false);
  assert.equal(Object.hasOwn(parsed.bindings, 'bad key'), false);
  assert.deepEqual(parsed.selectors.composerStrip, ['[data-testid="model-selector-trigger"]']);
  assert.equal(parsed.modelAliases.MODEL_FUTURE, 'Future Model');

  assert.throws(() => parseSignedCompatRules(bytes, JSON.stringify(stranger.sign(bytes)), signer.keys), /签名无效/);
  assert.throws(() => parseSignedCompatRules(Buffer.from(bytes.toString('utf8').replace('2026.12.25.1', '9.9.9')), sig, signer.keys), /签名无效/);
  assert.throws(() => sanitizeCompatRules({ format: 2, kind: 'wrong' }), /不支持的兼容规则格式/);
});

test('createCompatRulesStore refreshes over HTTP, verifies on disk read, and bumps nativeSource buildHash', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-compat-rules-'));
  try {
    const v1 = Buffer.from(JSON.stringify({
      format: 1,
      kind: 'agy-max-compat-rules',
      version: '2026.12.25.1',
      bindings: { menu: [{ includes: ['onRenameClick:'] }] }
    }), 'utf8');
    const v1Sig = JSON.stringify(signer.sign(v1));
    const url = 'https://example.test/compat-rules.json';
    const fetcher = async target => {
      if (target === url) return new Response(v1, { status: 200 });
      if (target === `${url}.sig`) return new Response(v1Sig, { status: 200 });
      return new Response('missing', { status: 404 });
    };

    const store = createCompatRulesStore({ dataDir: dir, trustedKeys: signer.keys, rulesUrl: url, fetcher });
    assert.equal(store.status().loaded, false);

    const res = await store.refresh();
    assert.equal(res.ok, true);
    assert.equal(res.updated, true);
    assert.equal(res.version, '2026.12.25.1');
    assert.equal(store.status().loaded, true);

    assert.equal((await store.refresh()).updated, false);
    const revised = Buffer.from(JSON.stringify({ ...JSON.parse(v1), modelAliases: { M: 'Renamed' } }));
    const sameVersion = createCompatRulesStore({ dataDir: dir, trustedKeys: signer.keys, rulesUrl: url,
      fetcher: async target => new Response(target === url ? revised : JSON.stringify(signer.sign(revised))) });
    assert.equal((await sameVersion.refresh()).updated, true, 'same version with new content must reload');
    assert.equal(sameVersion.read().modelAliases.M, 'Renamed');
    const store2 = createCompatRulesStore({ dataDir: dir, trustedKeys: signer.keys, rulesUrl: url, fetcher });
    assert.equal(store2.read().version, '2026.12.25.1');

    const baseSrc = nativeSource('http://127.0.0.1:5000', []);
    const ruledSrc = nativeSource('http://127.0.0.1:5000', [], { compatRules: store2.read() });
    const hashOf = src => src.match(/__agyNativeBuildHash="([0-9a-f]+)"/)[1];
    assert.notEqual(hashOf(baseSrc), hashOf(ruledSrc), 'updating compat rules changes buildHash for automatic hot reload');
    assert.match(ruledSrc, /globalThis\.__agyCompatRules=/);

    // Tamper on disk -> read() rejects tampered file, surfaces error once in status(), and returns empty rules cleanly
    writeFileSync(store2.rulesPath, '{"format":1,"kind":"agy-max-compat-rules","version":"tampered"}');
    const warnings = [];
    const store3 = createCompatRulesStore({ dataDir: dir, trustedKeys: signer.keys, rulesUrl: url, fetcher, onError: msg => warnings.push(msg) });
    assert.equal(store3.read().version, '');
    assert.equal(store3.read().version, '');
    assert.equal(warnings.length, 1);
    assert.match(store3.status().error, /签名无效/);
    store3.importSigned(v1, v1Sig);
    assert.equal(store3.status().error, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
