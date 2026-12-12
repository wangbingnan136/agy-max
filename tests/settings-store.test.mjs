import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSettingsStore } from '../lib/settings.mjs';

test('saving settings keeps keys this core does not know, while legacy keys are still migrated away', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-settings-'));
  try {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ futurePluginKey: { level: 7 }, longPasteAttach: true, compact: false }));
    const store = createSettingsStore(dir);
    assert.equal(Object.hasOwn(store.get(), 'futurePluginKey'), false);
    assert.throws(() => store.set({ futurePluginKey: 1 }), /设置选项无效/);
    store.set({ contextRing: false });
    const raw = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    assert.deepEqual(raw.futurePluginKey, { level: 7 });
    assert.equal(Object.hasOwn(raw, 'longPasteAttach'), false);
    assert.equal(raw.longPasteMode, 'attachment');
    assert.equal(raw.compact, false);
    assert.equal(raw.contextRing, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
