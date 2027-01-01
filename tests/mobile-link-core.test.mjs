import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { createHookBus } from '../packages/core/hook-bus.mjs';
import { createSettingsStore, DEFAULT_SETTINGS, registerPluginSettings } from '../lib/settings.mjs';
import { nativeSource } from '../lib/native-host.mjs';
import { createPairingManager } from '../lib/mobile-link/pairing.mjs';
import { createFileBridge, localPathCandidates, openLocalFile } from '../lib/mobile-link/file-bridge.mjs';
import { createSessionBridge, extractReplySuggestions, normalizeQuota, stepToChatItems, stepsToChatItems } from '../lib/mobile-link/session-bridge.mjs';
import { selectAdvertiseAddrs } from '../lib/mobile-link/transport.mjs';
import { createMobileLinkController, registerModule as registerMobileLink } from '../lib/mobile-link/service.mjs';
import { PLUGIN_SETTINGS as MOBILE_LINK_SETTINGS } from '../lib/mobile-link/settings.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('built-in mobile-link persists pairing and temp files strictly under module_data/mobile-link and migrates legacy file', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mobile-core-'));
  try {
    // 1. Fresh pairing writes strictly to module_data/mobile-link/mobile-link.json
    const p1 = createPairingManager({ dataDir });
    p1.load();
    assert.equal(existsSync(join(dataDir, 'mobile-link.json')), false);
    assert.equal(existsSync(join(dataDir, 'module_data', 'mobile-link', 'mobile-link.json')), false);
    p1.ensurePersisted();
    const targetPath = join(dataDir, 'module_data', 'mobile-link', 'mobile-link.json');
    assert.equal(existsSync(targetPath), true);
    assert.equal(existsSync(join(dataDir, 'mobile-link.json')), false, 'must not pollute root dataDir');
    if (process.platform !== 'win32') {
      assert.equal(statSync(targetPath).mode & 0o777, 0o600);
    }
    const id1 = p1.getIdentity().id;
    p1.dispose();

    // 2. Legacy dataDir/mobile-link.json migrates smoothly when new path is absent
    const legacyDir = mkdtempSync(join(tmpdir(), 'agy-mobile-legacy-'));
    try {
      const legacyPayload = readFileSync(targetPath, 'utf8');
      writeFileSync(join(legacyDir, 'mobile-link.json'), legacyPayload, { mode: 0o600 });
      const p2 = createPairingManager({ dataDir: legacyDir });
      p2.load();
      assert.equal(p2.getIdentity().id, id1, 'identity recovered from legacy root file');
      p2.updateConfig({ mobileLinkDeviceName: 'Migrated Mac' });
      assert.equal(existsSync(join(legacyDir, 'module_data', 'mobile-link', 'mobile-link.json')), true);
      p2.dispose();
    } finally {
      rmSync(legacyDir, { recursive: true, force: true });
    }

    // 3. File bridge uses module_data/mobile-link/uploads and downloads-tmp and writes private 0600 uploads
    const fb = createFileBridge({ dataDir, getProjectRoute: () => null });
    assert.equal(fb.uploadBaseDir, join(dataDir, 'module_data', 'mobile-link', 'uploads'));
    assert.equal(fb.downloadTmpBaseDir, join(dataDir, 'module_data', 'mobile-link', 'downloads-tmp'));
    const up = await fb.upload({ name: 'note.txt', data: Buffer.from('hello').toString('base64') });
    assert.equal(existsSync(up.path), true);
    assert.ok(up.path.startsWith(join(dataDir, 'module_data', 'mobile-link', 'uploads')));
    if (process.platform !== 'win32') {
      assert.equal(statSync(up.path).mode & 0o777, 0o600);
    }
    fb.dispose();

    // 4. Linear-time legacy reply_suggestion parser handles valid blocks and ReDoS inputs safely
    const parsed = extractReplySuggestions('Done.\n<reply_suggestion>Run tests</reply_suggestion>\n<reply_suggestion>Ship it</reply_suggestion>\n');
    assert.equal(parsed.text, 'Done.');
    assert.deepEqual(parsed.suggest, ['Run tests', 'Ship it']);
    const t0 = Date.now();
    const adversarial = '<reply_suggestion>' + '</reply_suggestion><reply_suggestion>'.repeat(2000) + 'tail';
    const advRes = extractReplySuggestions(adversarial);
    assert.ok(Date.now() - t0 < 200, 'linear parser must not backtrack on adversarial reply_suggestion input');
    assert.equal(advRes.suggest.length, 0);
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('built-in mobile-link service registers core RPCs on HookBus and works with zero external plugins', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mobile-svc-'));
  const releaseSettings = registerPluginSettings(MOBILE_LINK_SETTINGS);
  const bus = createHookBus();
  try {
    const settings = createSettingsStore(dataDir);
    const controller = await registerMobileLink(bus, {
      dataDir,
      home: dataDir,
      pluginRoot: REPO_ROOT,
      settings,
      hubWindows: { list: () => [], evalIn: async () => null }
    });
    const res = await bus.dispatchRpc('mobileLink.getState', { method: 'mobileLink.getState' });
    assert.equal(res.handled, true);
    assert.equal(res.reply.ok, true);
    assert.equal(res.reply.enabled, false);
    assert.equal(res.reply.status, 'off');
    assert.equal(res.reply.directPort, 47200);

    const updated = await bus.dispatchRpc('mobileLink.setConfig', {
      method: 'mobileLink.setConfig',
      deviceName: 'Core Mac',
      directPort: 47255
    });
    assert.equal(updated.handled, true);
    assert.equal(updated.reply.deviceName, 'Core Mac');
    assert.equal(updated.reply.directPort, 47255);
    assert.equal(settings.get().mobileLinkDeviceName, 'Core Mac');
    assert.equal(settings.get().mobileLinkDirectPort, 47255);

    await controller.dispose();
    await bus.clear();
  } finally {
    releaseSettings();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('built-in mobile-link bridgeCtx reads ctx.remote dynamically after remote bridge loads or reloads', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mobile-remote-live-'));
  const releaseSettings = registerPluginSettings(MOBILE_LINK_SETTINGS);
  const bus = createHookBus();
  let currentRemote = null;
  let capturedCtx = null;
  try {
    const settings = createSettingsStore(dataDir);
    const controller = await createMobileLinkController({
      bus,
      ctx: {
        dataDir,
        home: dataDir,
        pluginRoot: REPO_ROOT,
        settings,
        hubWindows: { list: () => [], evalIn: async () => null },
        get remote() { return currentRemote; }
      },
      deps: {
        createSessionBridge: ({ ctx }) => {
          capturedCtx = ctx;
          return { start() {}, dispose() {}, attachPeer() {}, detachPeer() {}, getSnapshot: () => ({ projects: [], sessions: [] }) };
        }
      }
    });
    assert.equal(capturedCtx.remote, null);
    const bridgeV1 = { id: 'v1' };
    currentRemote = bridgeV1;
    assert.equal(capturedCtx.remote, bridgeV1);
    const bridgeV2 = { id: 'v2' };
    currentRemote = bridgeV2;
    assert.equal(capturedCtx.remote, bridgeV2);
    await controller.dispose();
    await bus.clear();
  } finally {
    releaseSettings();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('built-in mobile-client and mobile-link UI run cleanly on API 4 core without any external plugins', async () => {
  const src = nativeSource('https://127.0.0.1:5000', [], { activeModules: [], initialSettings: DEFAULT_SETTINGS });
  assert.doesNotThrow(() => new vm.Script(src));
  assert.ok(src.includes('__agyCreateMobileAdapter'), 'built-in mobile-client.js is bundled in core');
  assert.ok(src.includes('__agyCreateMobileLink'), 'built-in mobile-link.js is bundled in core');

  const registeredControllers = [];
  const svc = {
    forkConversation: async () => ({}),
    deleteAgentMessage: async () => ({})
  };
  const fakeStore = {
    getState: () => ({
      sidebarProjects: { projects: [{ id: 'p1', name: 'demo', folderUris: ['file:///tmp/demo'] }] },
      trajectorySummaries: { summaries: {} }
    }),
    dispatch: () => {}
  };
  const rootEl = {
    '__reactFiber$1': {
      tag: 10,
      memoizedProps: { value: svc },
      return: { tag: 10, memoizedProps: { value: { store: fakeStore } }, return: null }
    }
  };
  const ctx = vm.createContext({
    document: { querySelector: () => rootEl, querySelectorAll: () => [] },
    location: { pathname: '/' },
    __agyModuleBus: {
      registerController: (...args) => registeredControllers.push(args)
    }
  });
  vm.runInContext(readFileSync(join(REPO_ROOT, 'lib', 'native-client.js'), 'utf8'), ctx);
  vm.runInContext(readFileSync(join(REPO_ROOT, 'lib', 'mobile-link', 'mobile-client.js'), 'utf8'), ctx);
  vm.runInContext(readFileSync(join(REPO_ROOT, 'lib', 'mobile-link', 'mobile-link.js'), 'utf8'), ctx);

  // Built-in mobile-link must NOT register as a plugin settings drawer controller
  assert.equal(registeredControllers.length, 0, 'mobile-link is built-in core, not a plugin controller');
  assert.ok(ctx.__agyMobileAdapter && ctx.__agyMobileAdapter.active);

  // Calling optional-plugin features degrades cleanly without TypeError
  const ctxChoice = await ctx.__agyMobileAdapter.mobileChoose('cid-1', 'context', '500000');
  assert.equal(ctxChoice.ok, false);
  assert.equal(ctxChoice.unsupported, true);

  // Queue management uses core kit lock safely
  const qBusyLock = ctx.__agyNativeAdapter.kit.acquireConversationLock('cid-q');
  const busyRes = await ctx.__agyMobileAdapter.mobileManageQueue('cid-q', 'cancelQueued', { id: 'm1' });
  assert.equal(busyRes.ok, false);
  assert.equal(busyRes.busy, true);
  qBusyLock();

  // Standalone top-level tab renderer works cleanly
  const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat() });
  const R = { createElement: h, Fragment: Symbol.for('react.fragment') };
  const ctrl = ctx.__agyCreateMobileLink({
    request: async () => ({ ok: true, enabled: false, status: 'off', phones: [] }),
    options: () => ({ language: 'zh-CN' }),
    uiText: zh => zh
  });
  const node = ctrl.renderTabPanel({
    R,
    h,
    t: s => s,
    text: zh => zh,
    Select: p => h('div', p),
    UP: p => h('div', p),
    TP: p => h('div', p),
    Uy: p => h('button', p, p.children),
    XP: p => h('input', p),
    options: { language: 'zh-CN' }
  });
  assert.equal(node?.props?.['data-testid'], 'agy-mobile-link-settings');

  ctrl.dispose();
  ctx.__agyMobileAdapter.dispose();
  ctx.__agyNativeAdapter.dispose();
});

const waitFor = async (predicate, timeoutMs = 1500) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('timed out waiting for session update');
};
const applyUpdate = (current, update) => [
  ...current.slice(0, update.start),
  ...(Array.isArray(update.items) ? update.items : [])
].slice(0, update.count);

test('completed subagents are never hoisted or pinned to session tail while running subagents stay visible', async () => {
  // 1. Compacted-out subagents (no in-place swarm(add) step): only running ones append to tail
  const compactedSteps = [
    { stepIndex: 10, type: 'user', text: 'Latest question', status: 'done' },
    { stepIndex: 11, type: 'assistant', text: 'Latest answer', status: 'done' }
  ];
  const subagents = [
    { id: 'sub-old-done', name: 'transport', status: 'done', startedAtMs: 1_780_000_000_000, toolCount: 241 },
    { id: 'sub-old-err', name: 'bridge', status: 'error', startedAtMs: 1_780_000_001_000, toolCount: 12 },
    { id: 'sub-active', name: 'verifier', status: 'running', startedAtMs: 1_780_000_002_000, toolCount: 3 }
  ];
  const itemsCompacted = stepsToChatItems(compactedSteps, { subagents, live: false });
  const tailAgentIds = itemsCompacted.filter(it => it.t === 'agent').map(it => it.id);
  assert.deepEqual(tailAgentIds, ['sub-active'], 'only running compacted-out subagent should append to tail');

  // 2. In-place completed subagent inside current steps still renders at its timeline position
  const inPlaceSteps = [
    { stepIndex: 0, type: 'user', text: 'Start swarm', status: 'done' },
    { stepIndex: 1, type: 'tool', toolName: 'swarm', status: 'done', args: { action: 'add', name: 'transport' }, result: 'added transport' },
    { stepIndex: 2, type: 'assistant', text: 'All done', status: 'done' }
  ];
  const itemsInPlace = stepsToChatItems(inPlaceSteps, {
    subagents: [{ id: 'sub-old-done', name: 'transport', status: 'done', startedAtMs: 1_780_000_000_000, toolCount: 241 }],
    live: false
  });
  const inPlaceTypes = itemsInPlace.map(it => (it.t === 'agent' ? `agent:${it.id}:${it.status}` : it.t));
  assert.deepEqual(inPlaceTypes, ['user', 'agent:sub-old-done:succeeded', 'text']);

  // 3. Windowed open + mid-follow completion transition + clean reopen
  let activeRunning = true;
  const mockMobileAdapter = {
    active: true,
    mobileListWorkspace: () => ({
      ok: true,
      projects: [{ id: 'p-1', name: 'demo', folderUri: 'file:///tmp/demo', path: '/tmp/demo' }],
      conversations: [{ id: 'c-hoist', projectId: 'p-1', title: 'Hoist Check', updatedAtMs: 1_780_000_100_000, status: 'idle' }],
      models: []
    }),
    mobileReadSession: async () => ({
      ok: true,
      cascadeId: 'c-hoist',
      steps: [
        { stepIndex: 0, type: 'user', text: 'Turn 1', status: 'done' },
        { stepIndex: 1, type: 'tool', toolName: 'swarm', status: 'done', args: { action: 'add', name: 'oldworker' }, result: 'added' },
        { stepIndex: 2, type: 'tool', toolName: 'swarm', status: 'done', args: { action: 'add', name: 'liveworker' }, result: 'added' },
        { stepIndex: 3, type: 'user', text: 'Turn 2', status: 'done' },
        { stepIndex: 4, type: 'assistant', text: 'Reply 2', status: 'done' },
        { stepIndex: 5, type: 'user', text: 'Turn 3', status: 'done' },
        { stepIndex: 6, type: 'assistant', text: 'Reply 3', status: 'done' }
      ],
      live: { running: false, waiting: false },
      subagents: [
        { id: 'sub-old', name: 'oldworker', status: 'done', startedAtMs: 1_780_000_000_000 },
        { id: 'sub-live', name: 'liveworker', status: activeRunning ? 'running' : 'done', startedAtMs: 1_780_000_005_000 }
      ]
    }),
    mobileReadSubagents: async (_cid, { ids = [] } = {}) => ({
      ok: true,
      cascadeId: 'c-hoist',
      subagents: [
        { id: 'sub-old', name: 'oldworker', status: 'done', startedAtMs: 1_780_000_000_000, steps: [] },
        { id: 'sub-live', name: 'liveworker', status: activeRunning ? 'running' : 'done', startedAtMs: 1_780_000_005_000, steps: [] }
      ].filter(s => !ids.length || ids.includes(s.id))
    })
  };

  const emitted = [];
  const fakePeer = {
    remote: 'phone-hoist',
    emit: async (ev, data) => { emitted.push({ ev, data }); },
    onEvent: () => () => {},
    onClose: () => () => {}
  };
  const bridge = createSessionBridge({
    ctx: {
      hubWindows: {
        list: () => [{ targetId: 'win-h', open: true, connected: true }],
        evalIn: async (_tid, expr) => new Function('globalThis', `return (${expr});`)({
          __agyNativeAdapter: { active: true },
          __agyMobileAdapter: mockMobileAdapter
        })
      }
    },
    statePollMs: 0,
    sessionPollMs: 25,
    subagentActivePollMs: 20,
    subagentIdlePollMs: 20,
    subagentInitialWaitMs: 500
  });
  bridge.attachPeer(fakePeer, { acks: false });
  try {
    await bridge.handleRpc(fakePeer, 'state', {});
    // Window of 4 shows only Turn 2/3 tail; old completed sub-old must NOT be hoisted, live sub-live MUST be hoisted
    const opened = await bridge.handleRpc(fakePeer, 'open', { session: 'c-hoist', window: 4 });
    const openAgents = opened.items.filter(it => it.t === 'agent').map(it => `${it.id}:${it.status}`);
    assert.deepEqual(openAgents, ['sub-live:running'], 'windowed open should hoist only running subagents');

    // When sub-live finishes mid-follow, it remains visible as done without vanishing abruptly
    activeRunning = false;
    await waitFor(() => emitted.some(e => e.ev === 'session' && Array.isArray(e.data?.items)));
    const latestUpdate = [...emitted].reverse().find(e => e.ev === 'session' && Array.isArray(e.data?.items));
    assert.ok(latestUpdate, 'expected follow update when subagent finishes');
    const finishedAgent = latestUpdate.data.items.find(it => it.t === 'agent' && it.id === 'sub-live');
    assert.equal(finishedAgent?.status, 'succeeded', 'hoisted subagent finishing mid-follow should transition to succeeded in place');

    // Reopening the session later starts a fresh follow: neither completed subagent is hoisted to the tail
    await bridge.handleRpc(fakePeer, 'close', { session: 'c-hoist' });
    const reopened = await bridge.handleRpc(fakePeer, 'open', { session: 'c-hoist', window: 4 });
    const reopenAgents = reopened.items.filter(it => it.t === 'agent');
    assert.deepEqual(reopenAgents, [], 'reopening session must not pin completed subagents to the tail');
  } finally {
    bridge.dispose();
  }
});

test('windowed follow preserves history order and keeps a visible window after session rewind', async () => {

  const cases = [
    { remaining: 3, visible: ['message-1', 'message-2'], reopened: ['message-1', 'message-2'] },
    { remaining: 4, visible: ['message-2', 'message-3'], reopened: ['message-2', 'message-3'] },
    { remaining: 5, visible: ['message-3', 'message-4'], reopened: ['message-3', 'message-4'] },
    { remaining: 6, visible: ['message-4', 'message-5'], reopened: ['message-4', 'message-5'] }
  ];

  for (const item of cases) {
    let total = 6;
    const emitted = [];
    const peer = {
      remote: `phone-rewind-${item.remaining}`,
      emit: async (type, data) => {
        if (type === 'session') emitted.push(data);
      },
      onEvent: () => () => {},
      onClose: () => () => {}
    };
    const adapter = {
      active: true,
      mobileListWorkspace: () => ({
        projects: [{ id: 'project', name: 'sample', path: '/tmp/demo', folderUri: 'file:///tmp/demo' }],
        conversations: [{ id: 'c-rewind', projectId: 'project', title: 'chat', status: 'idle', updatedAtMs: 1 }],
        models: []
      }),
      mobileReadSession: async () => ({
        ok: true,
        cascadeId: 'c-rewind',
        steps: Array.from({ length: total }, (_, index) => ({
          type: 'user',
          text: `message-${index}`,
          stepIndex: index,
          status: 'done'
        })),
        live: { running: false, waiting: false },
        hasEarlier: false,
        subagents: []
      }),
      mobileReadSubagents: async () => ({ ok: true, cascadeId: 'c-rewind', subagents: [] })
    };
    const bridge = createSessionBridge({
      ctx: {
        hubWindows: {
          list: () => [{ targetId: 'win-rewind', open: true, connected: true }],
          evalIn: async (_targetId, expr) => new Function('globalThis', `return (${expr});`)({
            __agyNativeAdapter: { active: true },
            __agyMobileAdapter: adapter
          })
        }
      },
      statePollMs: 0,
      sessionPollMs: 20
    });
    bridge.attachPeer(peer, { acks: false });
    try {
      await bridge.handleRpc(peer, 'state', {});
      const opened = await bridge.handleRpc(peer, 'open', { session: 'c-rewind', window: 2 });
      assert.deepEqual(opened.items.map(x => x.text), ['message-4', 'message-5']);

      total = item.remaining;
      if (item.remaining === 6) {
        await new Promise(resolve => setTimeout(resolve, 70));
        assert.equal(emitted.length, 0, 'unchanged history must not emit a clearing update');
      } else {
        await waitFor(() => emitted.length > 0);
      }

      let visible = opened.items;
      for (const update of emitted) {
        assert.ok(update.count > 0, `rewind to ${item.remaining} must not clear the visible window`);
        visible = applyUpdate(visible, update);
      }
      assert.deepEqual(visible.map(x => x.text), item.visible);

      const earlier = await bridge.handleRpc(peer, 'earlier', { session: 'c-rewind', count: 50 });
      const expectedEarlier = Array.from({ length: item.remaining - visible.length }, (_, index) => `message-${index}`);
      assert.deepEqual(earlier.items.map(x => x.text), expectedEarlier, 'earlier paging must stay in ascending history order');
      assert.equal(earlier.earlier, false);
      assert.deepEqual(
        [...earlier.items, ...visible].map(x => x.text),
        Array.from({ length: item.remaining }, (_, index) => `message-${index}`)
      );

      const reopened = await bridge.handleRpc(peer, 'open', { session: 'c-rewind', window: 2 });
      assert.deepEqual(reopened.items.map(x => x.text), item.reopened);
    } finally {
      bridge.dispose();
    }
  }
});

test('capped subagent detail refresh preserves previously loaded completed agents in place', async () => {

  const baseSteps = [
    { stepIndex: 0, type: 'user', text: 'Run a worker', status: 'done' },
    { stepIndex: 1, type: 'tool', toolName: 'swarm', status: 'done', args: { action: 'add', name: 'worker' }, result: 'added' },
    { stepIndex: 2, type: 'assistant', text: 'Worker completed', status: 'done' }
  ];
  const oldCompleted = {
    id: 'sub-1',
    name: 'worker',
    status: 'done',
    startedAtMs: 1_780_000_000_000,
    result: 'RESULT_KEPT_IN_OLD_CACHE',
    steps: []
  };
  const latestCompleted = Array.from({ length: 8 }, (_, index) => ({
    id: `sub-new-${index}`,
    name: `latest-${index}`,
    status: 'done',
    startedAtMs: 1_780_000_000_001 + index,
    result: `latest result ${index}`,
    steps: []
  }));
  let expanded = false;
  let rewound = false;
  let detailCalls = 0;
  const detailRequests = [];
  const emitted = [];
  const peer = {
    remote: 'phone-nine',
    emit: async (type, data) => {
      if (type === 'session') emitted.push(data);
    },
    onEvent: () => () => {},
    onClose: () => () => {}
  };
  const adapter = {
    active: true,
    mobileListWorkspace: () => ({
      projects: [{ id: 'p1', name: 'demo', path: '/tmp/synthetic', folderUri: 'file:///tmp/synthetic' }],
      conversations: [{ id: 'c-nine', projectId: 'p1', title: 'old worker', updatedAtMs: 1, status: 'idle' }],
      models: []
    }),
    mobileReadSession: async () => ({
      ok: true,
      cascadeId: 'c-nine',
      steps: expanded
        ? (rewound ? baseSteps.slice(0, 1) : baseSteps).concat(latestCompleted.map((agent, index) => ({
          stepIndex: index + 3,
          type: 'tool',
          toolName: 'swarm',
          status: 'done',
          args: { action: 'add', name: agent.name },
          result: 'added'
        })))
        : baseSteps,
      live: { running: false, waiting: false },
      subagents: rewound ? latestCompleted : expanded ? [oldCompleted, ...latestCompleted] : [oldCompleted]
    }),
    mobileReadSubagents: async (_cascadeId, opts) => {
      detailCalls++;
      detailRequests.push({ ...opts });
      return {
        ok: true,
        cascadeId: 'c-nine',
        subagents: (detailCalls === 1 ? [oldCompleted] : [...latestCompleted, oldCompleted])
          .slice(0, opts.maxSubagents)
      };
    }
  };
  const bridge = createSessionBridge({
    ctx: {
      hubWindows: {
        list: () => [{ targetId: 'win-nine', open: true, connected: true }],
        evalIn: async (_targetId, expr) => new Function('globalThis', `return (${expr});`)({
          __agyNativeAdapter: { active: true },
          __agyMobileAdapter: adapter
        })
      }
    },
    statePollMs: 0,
    sessionPollMs: 20,
    subagentActivePollMs: 10,
    subagentIdlePollMs: 10,
    subagentInitialWaitMs: 500
  });
  bridge.attachPeer(peer, { acks: false });
  try {
    await bridge.handleRpc(peer, 'state', {});
    const opened = await bridge.handleRpc(peer, 'open', { session: 'c-nine' });
    assert.deepEqual(
      opened.items.filter(x => x.t === 'agent').map(x => ({ id: x.id, result: x.result })),
      [{ id: 'sub-1', result: 'RESULT_KEPT_IN_OLD_CACHE' }]
    );

    expanded = true;
    await waitFor(() => emitted.some(update =>
      Array.isArray(update.items) && update.items.some(x => x.t === 'agent' && x.id === 'sub-new-7')
    ));
    await new Promise(resolve => setTimeout(resolve, 50));

    let visible = opened.items;
    for (const update of emitted) visible = applyUpdate(visible, update);
    const agentItems = visible.filter(x => x.t === 'agent');
    assert.deepEqual(
      agentItems.map(x => x.id),
      ['sub-1', ...latestCompleted.map(x => x.id)],
      'old completed agent and all eight newer agents must stay in their in-place timeline order'
    );
    assert.equal(agentItems[0].result, 'RESULT_KEPT_IN_OLD_CACHE');
    assert.equal(visible[1].t, 'agent', 'old completed agent must remain at its original swarm(add) position');
    assert.equal(visible.filter(x => x.t === 'tool' && x.target === 'Spawn @worker').length, 0);
    assert.ok(detailRequests.length > 1);
    assert.ok(detailRequests.every(req => req.maxSubagents === 8), 'subagent detail request cap must remain 8');

    rewound = true;
    latestCompleted[0] = { ...latestCompleted[0], name: 'worker' };
    const priorCalls = detailCalls;
    await waitFor(() => detailCalls >= priorCalls + 2);
    await bridge.handleRpc(peer, 'close', { session: 'c-nine' });
    const reopened = await bridge.handleRpc(peer, 'open', { session: 'c-nine' });
    const current = reopened.items.filter(item => item.t === 'agent');
    assert.deepEqual(current.map(item => item.id), latestCompleted.map(agent => agent.id));
    assert.equal(current[0].result, 'latest result 0');
  } finally {
    bridge.dispose();
  }
});

test('subagent session caches evict least-recently-used sessions to stay bounded', async () => {
  const conversations = Array.from({ length: 65 }, (_, index) => ({
    id: `c-lru-${index}`,
    projectId: 'p1',
    title: `Session ${index}`,
    updatedAtMs: index + 1,
    status: 'idle'
  }));
  const detailCalls = new Map();
  const peer = {
    remote: 'phone-lru',
    emit: async () => {},
    onEvent: () => () => {},
    onClose: () => () => {}
  };
  const adapter = {
    active: true,
    mobileListWorkspace: () => ({
      projects: [{ id: 'p1', name: 'demo', path: '/tmp/demo', folderUri: 'file:///tmp/demo' }],
      conversations,
      models: []
    }),
    mobileReadSession: async cascadeId => ({
      ok: true,
      cascadeId,
      steps: [{ stepIndex: 0, type: 'user', text: 'hello', status: 'done' }],
      live: { running: false, waiting: false },
      subagents: []
    }),
    mobileReadSubagents: async cascadeId => {
      detailCalls.set(cascadeId, (detailCalls.get(cascadeId) || 0) + 1);
      return { ok: true, cascadeId, subagents: [] };
    }
  };
  const bridge = createSessionBridge({
    ctx: {
      hubWindows: {
        list: () => [{ targetId: 'win-lru', open: true, connected: true }],
        evalIn: async (_targetId, expr) => new Function('globalThis', `return (${expr});`)({
          __agyNativeAdapter: { active: true },
          __agyMobileAdapter: adapter
        })
      }
    },
    statePollMs: 0,
    sessionPollMs: 60_000,
    subagentInitialWaitMs: 500
  });
  bridge.attachPeer(peer, { acks: false });
  try {
    await bridge.handleRpc(peer, 'state', {});
    for (const conv of conversations) {
      await bridge.handleRpc(peer, 'open', { session: conv.id });
      await bridge.handleRpc(peer, 'close', { session: conv.id });
    }

    await bridge.handleRpc(peer, 'open', { session: conversations[0].id });
    assert.equal(detailCalls.get(conversations[0].id), 2, 'oldest session cache should be evicted after the LRU limit');
    await bridge.handleRpc(peer, 'close', { session: conversations[0].id });

    await bridge.handleRpc(peer, 'open', { session: conversations.at(-1).id });
    assert.equal(detailCalls.get(conversations.at(-1).id), 1, 'recent session cache should remain warm');
    await bridge.handleRpc(peer, 'close', { session: conversations.at(-1).id });
  } finally {
    bridge.dispose();
  }
});

test('phone quota picks the Claude and GPT pool for Claude models like the desktop panel does', () => {
  const now = Date.UTC(2026, 11, 20);
  const raw = {
    ok: true,
    fetchedAtMs: now,
    account: { email: 'a@example.test' },
    groups: [
      { id: 'gemini', displayName: 'Gemini Models', description: 'Models within this group: Gemini 4 Carbon, Gemini 4 Neon, Orchestrator', models: ['Gemini 4 Carbon', 'Gemini 4 Neon', 'Orchestrator'], buckets: [
        { bucketId: 'gemini-weekly', window: 'weekly', minutes: 10080, left: 40, resets: now + 3e8 },
        { bucketId: 'gemini-5h', window: '5h', minutes: 300, left: 70, resets: now + 1e7 }
      ] },
      { id: '3p', displayName: 'Claude and GPT models', description: '', models: [], buckets: [
        { bucketId: '3p-weekly', window: 'weekly', minutes: 10080, left: 100, resets: null },
        { bucketId: '3p-5h', window: '5h', minutes: 300, left: 100, resets: null }
      ] }
    ]
  };
  const names = meta => normalizeQuota(raw, { ...meta, now }).accounts[0].windows.map(w => `${w.name}:${w.left}`);
  for (const modelLabel of ['Claude Opus 5.5 (Orchestrator)', 'Fable 5.2', 'Claude Opus 5.5 (High)', 'GPT-OSS 120B (Medium)']) {
    assert.deepEqual(names({ modelLabel, modelId: 'MODEL_X' }), ['Claude and GPT:100', 'Claude and GPT:100'], modelLabel);
  }
  assert.deepEqual(names({ modelLabel: 'Gemini 4 Neon', modelId: 'MODEL_Y' }), ['Gemini:40', 'Gemini:70']);
  assert.deepEqual(names({ modelLabel: '', modelId: 'claude-opus-5-5-high' }), ['Claude and GPT:100', 'Claude and GPT:100']);
});

test('file bridge blocks mixed-slash UNC and NT object device prefixes before touching disk', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-fb-unc-'));
  const projectDir = join(dataDir, 'proj');
  mkdirSync(projectDir, { recursive: true });
  writeFileSync(join(projectDir, 'ok.txt'), 'ok', 'utf8');
  const fb = createFileBridge({
    dataDir,
    getProjectRoute: () => ({ kind: 'local', path: projectDir })
  });
  try {
    for (const badPath of [
      '\\\\evil.example\\share\\secret.txt',
      '//evil.example/share/secret.txt',
      '\\/evil.example\\share\\secret.txt',
      '/\\evil.example/share/secret.txt',
      '\\\\.\\pipe\\secret',
      '\\/\\.\\pipe\\secret',
      '\\/\\?\\UNC\\evil.example\\share\\secret.txt',
      '/\\?\\UNC\\evil.example\\share\\secret.txt',
      '\\??\\UNC\\evil.example\\share\\secret.txt',
      '/??/UNC/evil.example/share/secret.txt',
      'file://evil.example/share/secret.txt'
    ]) {
      await assert.rejects(
        () => fb.read({ project: 'p1', path: badPath }),
        /Device paths are forbidden|UNC network paths are forbidden|Remote file URI host is forbidden/,
        `expected read rejection for ${badPath}`
      );
      await assert.rejects(
        () => fb.folder({ project: 'p1', path: badPath }),
        /Device paths are forbidden|UNC network paths are forbidden|Remote file URI host is forbidden/,
        `expected folder rejection for ${badPath}`
      );
    }
    const ok = await fb.read({ project: 'p1', path: 'ok.txt' });
    assert.equal(ok.text, 'ok');
  } finally {
    fb.dispose();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('file bridge normalizes Windows drive-letter leading slashes, line anchors, and brain artifacts safely', async () => {
  const tmpHome = mkdtempSync(join(tmpdir(), 'agy-fb-win-'));
  const dataDir = join(tmpHome, 'data');
  const projectDir = join(tmpHome, 'projA');
  const otherProjDir = join(tmpHome, 'projB');
  const brainDir = join(tmpHome, '.gemini', 'antigravity', 'brain', 'conv-1');
  const sysGenDir = join(brainDir, '.system_generated', 'logs');
  mkdirSync(join(projectDir, 'work-notes'), { recursive: true });
  mkdirSync(otherProjDir, { recursive: true });
  mkdirSync(brainDir, { recursive: true });
  mkdirSync(sysGenDir, { recursive: true });

  const reportFile = join(projectDir, 'work-notes', 'report 1.md');
  const otherFile = join(otherProjDir, 'cross.md');
  const artifactFile = join(brainDir, 'walkthrough.md');
  const transcriptFile = join(sysGenDir, 'transcript.jsonl');
  writeFileSync(reportFile, '# Report\nhello', 'utf8');
  writeFileSync(otherFile, '# Cross', 'utf8');
  writeFileSync(artifactFile, '# Walkthrough', 'utf8');
  writeFileSync(transcriptFile, '{"secret":1}\n', 'utf8');

  const fb = createFileBridge({
    dataDir,
    homeDir: tmpHome,
    getProjectRoute: id => (id === 'pA' ? { kind: 'local', path: projectDir } : null),
    getAllProjectRoutes: () => [
      { kind: 'local', path: projectDir },
      { kind: 'local', path: otherProjDir }
    ]
  });
  try {
    const posixReport = reportFile.replace(/\\/g, '/');
    // Line anchor + percent-encoded space
    const encodedPosix = posixReport.replace('report 1.md', 'report%201.md');
    const rAnchor = await fb.read({ project: 'pA', path: `${encodedPosix}#L1-L2` });
    assert.equal(rAnchor.text, '# Report\nhello');

    if (process.platform === 'win32') {
      // Leading slash before drive letter (e.g. /D:/... parsed from file:///D:/...)
      const rLead = await fb.read({ project: 'pA', path: `/${posixReport}` });
      assert.equal(rLead.text, '# Report\nhello');
      const rLeadAnchor = await fb.read({ project: 'pA', path: `/${encodedPosix}#L10` });
      assert.equal(rLeadAnchor.text, '# Report\nhello');
    }

    // Read-only Antigravity brain artifact even without a project id (Outside of Project)
    const rBrain = await fb.read({ project: '', path: artifactFile });
    assert.equal(rBrain.text, '# Walkthrough');

    // Cross-project read within authorized local project list
    const rCross = await fb.read({ project: 'pA', path: otherFile });
    assert.equal(rCross.text, '# Cross');

    // Internal .system_generated logs under brain must remain blocked
    await assert.rejects(
      () => fb.read({ project: '', path: transcriptFile }),
      /Access to sensitive path is denied/
    );
  } finally {
    fb.dispose();
    rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('stepToChatItems hydrates local brain user-uploaded image URIs while blocking outside paths', () => {
  const tmpRoot = mkdtempSync(join(tmpdir(), 'agy-img-hydrate-'));
  const brainDir = join(tmpRoot, 'brain');
  const uploadDir = join(brainDir, 'conv-1', '.user_uploaded');
  const sysDir = join(brainDir, 'conv-1', '.system_generated');
  const outsideDir = join(tmpRoot, 'outside');
  mkdirSync(uploadDir, { recursive: true });
  mkdirSync(sysDir, { recursive: true });
  mkdirSync(outsideDir, { recursive: true });

  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
    'base64'
  );
  const okImg = join(uploadDir, 'shot.png');
  const sysImg = join(sysDir, 'internal.png');
  const outsideImg = join(outsideDir, 'secret.png');
  writeFileSync(okImg, tinyPng);
  writeFileSync(sysImg, tinyPng);
  writeFileSync(outsideImg, tinyPng);

  try {
    const items = stepToChatItems({
      case: 'userInput',
      text: '看截图',
      images: [
        { mimeType: 'image/png', displayName: 'shot.png', uri: okImg },
        { mimeType: 'image/png', displayName: 'internal.png', uri: sysImg },
        { mimeType: 'image/png', displayName: 'secret.png', uri: outsideImg }
      ]
    }, { brainDir });
    assert.equal(items.length, 1);
    assert.equal(items[0].t, 'user');
    assert.equal(items[0].images?.length, 1);
    assert.equal(items[0].images[0].type, 'image/png');
    assert.equal(items[0].images[0].name, 'shot.png');
    assert.equal(items[0].images[0].data, tinyPng.toString('base64'));
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('selectAdvertiseAddrs filters virtual/TUN adapters and APIPA addresses while preserving LAN and public IPs', () => {
  const res = selectAdvertiseAddrs({
    discoveredAddrs: [
      '192.168.31.77:47200',
      '192.168.48.1:47200',
      '198.18.0.1:47200',
      '169.254.12.34:47200',
      '[240e:1234::1]:47200'
    ],
    interfaces: {
      'WLAN': [{ address: '192.168.31.77', family: 'IPv4', internal: false }],
      'VMware Network Adapter VMnet1': [{ address: '192.168.48.1', family: 'IPv4', internal: false }],
      'FlClash': [{ address: '198.18.0.1', family: 'IPv4', internal: false }]
    }
  });
  assert.deepEqual(res.lanAddrs, ['192.168.31.77:47200']);
  assert.deepEqual(res.publicAddrs, ['[240e:1234::1]:47200']);
});

test('windowed follow fetches older host chunks when earlier() exceeds initially sliced tail', async () => {
  const allSteps = Array.from({ length: 12 }, (_, idx) => ({
    stepIndex: idx,
    type: 'user',
    text: `msg-${idx}`,
    status: 'done'
  }));
  const readCalls = [];
  const adapter = {
    mobileListWorkspace: async () => ({
      ok: true,
      projects: [{ id: 'p1', name: 'Demo', path: '/tmp/demo' }],
      conversations: [{ id: 'c1', projectId: 'p1', title: 'BigChat', updatedAtMs: 1000 }],
      models: []
    }),
    mobileReadSession: async (_cid, opts = {}) => {
      readCalls.push(opts);
      const end = Number.isInteger(opts.before) ? opts.before : allSteps.length;
      const start = Math.max(0, end - 4);
      return {
        ok: true,
        cascadeId: 'c1',
        status: 'idle',
        totalSteps: allSteps.length,
        startOffset: start,
        hasEarlier: start > 0,
        steps: allSteps.slice(start, end),
        live: { running: false, waiting: false },
        choices: [],
        changes: [],
        tasks: [],
        subagents: []
      };
    },
    mobileReadSubagents: async () => ({ ok: true, cascadeId: 'c1', subagents: [] })
  };
  const bridge = createSessionBridge({
    ctx: {
      hubWindows: {
        list: () => [{ targetId: 'win-big', open: true, connected: true }],
        evalIn: async (_targetId, expr) => new Function('globalThis', `return (${expr});`)({
          __agyNativeAdapter: { active: true },
          __agyMobileAdapter: adapter
        })
      }
    },
    sessionPollMs: 60000,
    statePollMs: 0
  });
  const peer = { id: 'phone-1', emit: () => {} };
  bridge.attachPeer(peer, { acks: false });
  try {
    await bridge.handleRpc(peer, 'state', {});
    const opened = await bridge.handleRpc(peer, 'open', { session: 'c1', window: 4 });
    assert.equal(opened.earlier, true);
    assert.deepEqual(opened.items.map(it => it.text), ['msg-8', 'msg-9', 'msg-10', 'msg-11']);

    const page1 = await bridge.handleRpc(peer, 'earlier', { session: 'c1', count: 4 });
    assert.equal(page1.earlier, true);
    assert.deepEqual(page1.items.map(it => it.text), ['msg-4', 'msg-5', 'msg-6', 'msg-7']);

    const page2 = await bridge.handleRpc(peer, 'earlier', { session: 'c1', count: 4 });
    assert.equal(page2.earlier, false);
    assert.deepEqual(page2.items.map(it => it.text), ['msg-0', 'msg-1', 'msg-2', 'msg-3']);
    assert.equal(readCalls.some(c => c.before === 8), true);
    assert.equal(readCalls.some(c => c.before === 4), true);
  } finally {
    bridge.dispose();
  }
});

test('mobile read denies internal files even when a project contains the entire brain directory', async t => {
  const homeDir = mkdtempSync(join(tmpdir(), 'agy-mobile-private-'));
  const brain = join(homeDir, '.gemini', 'antigravity', 'brain');
  const files = join(brain, 'conv', '.system_generated');
  mkdirSync(files, { recursive: true });
  const log = join(files, 'transcript.jsonl');
  writeFileSync(log, 'internal');
  const note = join(brain, 'conv', 'report.md');
  writeFileSync(note, 'report');
  const fb = createFileBridge({ homeDir, dataDir: join(homeDir, 'data'), getProjectRoute: () => ({ path: homeDir }) });
  t.after(() => { fb.dispose(); rmSync(homeDir, { recursive: true, force: true }); });
  await assert.rejects(fb.read({ project: 'home', path: log }), /sensitive/);
  await assert.rejects(fb.download({ project: 'home', path: log }), /sensitive/);
  assert.equal((await fb.read({ project: 'home', path: note + ':3:10' })).text, 'report');
  const [item] = stepToChatItems({ case: 'userInput', text: 'note', images: [{ mimeType: 'image/png', uri: note }] }, { brainDir: brain });
  assert.equal(item.images?.length || 0, 0, 'a caller-supplied image type cannot turn a document into an attachment');
});

test('large mobile conversations keep the requested tail and forget reverted steps and earlier-page boundaries', async t => {
  const summary = { status: 1, stepCount: 405, lastModifiedTime: { seconds: 1 } };
  const steps = Array.from({ length: 405 }, (_, i) => ({ status: 3, step: { case: 'userInput', value: { userResponse: 'm' + i } } }));
  let reads = 0;
  const svc = {
    async getCascadeTrajectory() { reads++; return { status: 1, trajectory: { trajectoryId: 'traj', steps: steps.slice() } }; },
    async *streamAgentStateUpdates() {
      yield { update: { status: 1 } };
      yield { update: { trajectoryId: 'traj', status: 1, mainTrajectoryUpdate: { stepsUpdate: { totalLength: steps.length, steps: steps.slice(-6) } } } };
    }
  };
  const ctx = vm.createContext({ AbortController, setTimeout, clearTimeout });
  vm.runInContext(readFileSync(join(REPO_ROOT, 'lib/mobile-link/mobile-client.js'), 'utf8'), ctx);
  const adapter = ctx.__agyCreateMobileAdapter({
    service: () => svc, executionState: () => null, capabilities: () => ({}), subagents: () => [], liveContextUsage: () => null,
    store: () => ({ getState: () => ({ trajectorySummaries: { summaries: { c1: summary } } }) })
  });
  t.after(() => adapter.dispose());
  const first = await adapter.mobileReadSession('c1', { window: 3 });
  assert.equal(first.fastPath, true);
  assert.equal(first.startOffset, 402);
  assert.deepEqual(Array.from(first.steps, row => row.text), ['m402', 'm403', 'm404']);
  const earlier = await adapter.mobileReadSession('c1', { window: 2, before: 402 });
  assert.deepEqual(Array.from(earlier.steps, row => row.text), ['m400', 'm401']);
  assert.equal(reads, 1);
  assert.equal((await adapter.mobileReadSession('c1', { sinceStep: 0, window: 3 })).steps.length, 405);
  assert.equal((await adapter.mobileReadSession('c1')).steps.length, 405);
  steps.length = summary.stepCount = 401;
  summary.lastModifiedTime.seconds++;
  const afterRevert = await adapter.mobileReadSession('c1', { window: 3 });
  assert.equal(afterRevert.totalSteps, 401);
  assert.deepEqual(Array.from(afterRevert.steps, row => row.text), ['m398', 'm399', 'm400']);
  steps.push({ status: 3, step: { case: 'userInput', value: { userResponse: 'new' } } });
  summary.stepCount++;
  summary.lastModifiedTime.seconds++;
  assert.equal((await adapter.mobileReadSession('c1', { sinceStep: 398 })).steps.at(-1).text, 'new');
  let unsubscribed = 0, disposed = 0;
  svc.createAgentStateProviderForConvo = () => ({
    getState: () => ({ status: 1 }),
    onDidChange: () => () => { unsubscribed++; },
    dispose: () => { disposed++; }
  });
  const pending = adapter.mobileReadSession('c1', { window: 3 });
  adapter.dispose();
  await assert.rejects(pending, /卸载/);
  await assert.rejects(adapter.mobileReadSession('c1'), /卸载/);
  assert.equal(unsubscribed, 1);
  assert.equal(disposed, 1);
});

test('Windows file link candidates retain drive letters and exclude alternate streams', () => {
  assert.deepEqual(localPathCandidates('/D:/work/report.md:12:2', 'win32'), ['D:/work/report.md']);
  assert.ok(localPathCandidates('/D:/work/a%20b.md#L2', 'win32').includes('D:/work/a b.md'));
  assert.throws(() => localPathCandidates('C:/work/report.md:stream', 'win32'), /Invalid local path/);
  assert.throws(() => localPathCandidates('file://remote/share/picture.png', 'win32'), /Remote file/);
  assert.deepEqual(localPathCandidates('/tmp/report:part1', 'darwin'), ['/tmp/report:part1']);
});

test('mobile file reads reject a replaced file and keep the verified descriptor for downloads', async t => {
  const homeDir = mkdtempSync(join(tmpdir(), 'agy-mobile-reads-'));
  const fb = createFileBridge({ homeDir, dataDir: join(homeDir, 'data'), getProjectRoute: () => ({ path: homeDir }) });
  t.after(() => { fb.dispose(); rmSync(homeDir, { recursive: true, force: true }); });
  const path = join(realpathSync.native(homeDir), 'report.md');
  const replacement = join(homeDir, 'replacement.md');
  writeFileSync(path, 'report', { flag: 'wx' });
  writeFileSync(replacement, 'change', { flag: 'wx' });
  const original = statSync(path);
  renameSync(replacement, path);
  assert.throws(() => openLocalFile(path, original), /changed or unavailable/);
  const params = { project: 'local', path };
  const chunks = await fb.download({ ...params, pieces: true });
  const bytes = [];
  for await (const chunk of chunks.bytes) bytes.push(chunk);
  assert.equal(Buffer.concat(bytes).toString(), 'change');
  assert.equal((await fb.download(params)).data, Buffer.from('change').toString('base64'));
  const image = join(homeDir, 'image.png');
  writeFileSync(image, Buffer.from([137, 80, 78, 71]));
  const preview = await fb.image({ ...params, path: image });
  assert.equal(preview.type, 'image/png');
  assert.equal((await fb.image({ ...params, path: image, stamp: preview.stamp })).unchanged, true);
});

test('send idempotency persists across sessionBridge restarts, handles concurrent retries, TTL expiry, corrupt files, and unpair cleanup', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-taken-sends-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));

  let clock = 1_700_000_000_000;
  let sendCount = 0;
  let failNext = false;
  let releaseInFlight = null;

  const makeBridge = (opts = {}) => createSessionBridge({
    ctx: {
      dataDir,
      hubWindows: {
        list: () => [{ targetId: 'win-send', open: true, connected: true }],
        evalIn: async (_targetId, expr) => {
          const adapter = {
            mobileListWorkspace: async () => ({
              ok: true,
              projects: [{ id: 'p1', name: 'Demo', path: dataDir }],
              conversations: [{ id: 'c1', projectId: 'p1', title: 'Chat', updatedAtMs: clock }],
              models: []
            }),
            mobileSendMessage: async (cid, payload) => {
              if (failNext) {
                failNext = false;
                return { ok: false, error: 'transient send failure' };
              }
              if (releaseInFlight) {
                await new Promise(resolve => { releaseInFlight = resolve; });
              }
              sendCount++;
              return { ok: true, cascadeId: cid, text: payload.text };
            }
          };
          return new Function('globalThis', `return (${expr});`)({
            __agyNativeAdapter: { active: true },
            __agyMobileAdapter: adapter
          });
        }
      }
    },
    statePollMs: 0,
    sessionPollMs: 60000,
    now: () => clock,
    ...opts
  });

  const peer = { remote: 'phone-stable-id', emit: () => {} };
  const storePath = join(dataDir, 'module_data', 'mobile-link', 'taken-sends.json');

  // 1. Failed send is NOT persisted; retry succeeds and writes strictly under module_data/mobile-link
  const b1 = makeBridge({ takenSendsLimit: 3, takenSendsTtlMs: 60_000 });
  b1.attachPeer(peer, { acks: false });
  await b1.handleRpc(peer, 'state', {});
  failNext = true;
  await assert.rejects(() => b1.handleRpc(peer, 'send', { id: 'msg-1', session: 'c1', text: 'hello' }), /transient send failure/);
  assert.equal(sendCount, 0);
  assert.equal(existsSync(storePath), false);

  // Concurrent duplicate RPC while first send is in flight calls mobileSendMessage only once
  releaseInFlight = () => {};
  const pA = b1.handleRpc(peer, 'send', { id: 'msg-1', session: 'c1', text: 'hello' });
  const pB = b1.handleRpc(peer, 'send', { id: 'msg-1', session: 'c1', text: 'hello' });
  await new Promise(resolve => setTimeout(resolve, 15));
  const release = releaseInFlight;
  releaseInFlight = null;
  release();
  const [resA, resB] = await Promise.all([pA, pB]);
  assert.deepEqual(resA, { session: 'c1' });
  assert.deepEqual(resB, { session: 'c1' });
  assert.equal(sendCount, 1);
  assert.equal(existsSync(storePath), true);
  if (process.platform !== 'win32') {
    assert.equal(statSync(storePath).mode & 0o777, 0o600);
  }
  b1.dispose();

  // 2. Restarted bridge deduplicates replay of msg-1 without re-sending
  const b2 = makeBridge({ takenSendsLimit: 3, takenSendsTtlMs: 60_000 });
  b2.attachPeer(peer, { acks: false });
  await b2.handleRpc(peer, 'state', {});
  const replayed = await b2.handleRpc(peer, 'send', { id: 'msg-1', session: 'c1', text: 'hello' });
  assert.deepEqual(replayed, { session: 'c1' });
  assert.equal(sendCount, 1, 'replayed message after restart must not resend');

  // 3. Bounded LRU cap (limit=3) and TTL expiry
  await b2.handleRpc(peer, 'send', { id: 'msg-2', session: 'c1', text: 'two' });
  await b2.handleRpc(peer, 'send', { id: 'msg-3', session: 'c1', text: 'three' });
  await b2.handleRpc(peer, 'send', { id: 'msg-4', session: 'c1', text: 'four' });
  assert.equal(sendCount, 4);
  const persisted = JSON.parse(readFileSync(storePath, 'utf8'));
  assert.equal(persisted.entries.length, 3);
  assert.deepEqual(persisted.entries.map(e => e.key), [
    'phone-stable-id/msg-2',
    'phone-stable-id/msg-3',
    'phone-stable-id/msg-4'
  ]);

  // 4. forgetPeerSends clears the phone's persisted records on unpair
  assert.equal(b2.forgetPeerSends('phone-stable-id'), true);
  assert.deepEqual(JSON.parse(readFileSync(storePath, 'utf8')).entries, []);

  // 5. Expired entries are pruned after TTL
  await b2.handleRpc(peer, 'send', { id: 'msg-ttl', session: 'c1', text: 'ttl' });
  assert.equal(sendCount, 5);
  clock += 61_000;
  await b2.handleRpc(peer, 'send', { id: 'msg-ttl', session: 'c1', text: 'ttl' });
  assert.equal(sendCount, 6, 'expired idempotency key should be accepted again');
  b2.dispose();

  // 6. Corrupt store file fails open without throwing on startup
  writeFileSync(storePath, '{not valid json', 'utf8');
  const b3 = makeBridge({ takenSendsLimit: 3, takenSendsTtlMs: 60_000 });
  b3.attachPeer(peer, { acks: false });
  await b3.handleRpc(peer, 'state', {});
  await b3.handleRpc(peer, 'send', { id: 'msg-after-corrupt', session: 'c1', text: 'ok' });
  assert.equal(sendCount, 7);
  b3.dispose();
});
