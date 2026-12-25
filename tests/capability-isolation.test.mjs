import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS } from '../lib/settings.mjs';

const busSrc = readFileSync(new URL('../packages/core/client-bus.js', import.meta.url), 'utf8');
const uiKitSrc = readFileSync(new URL('../lib/native-ui-kit.js', import.meta.url), 'utf8');
const panelsSrc = readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8');
const prismPanelsSrc = readFileSync(new URL('../lib/prism-panels.js', import.meta.url), 'utf8');

function setupPanelsHarness({ degraded = [], tabs = [], settingsGroups = [] } = {}) {
  const states = [];
  let hookIdx = 0;
  const h = (type, props, ...children) => ({
    type,
    props: props || {},
    children: children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false)
  });
  const R = {
    Fragment: Symbol.for('react.fragment'),
    createElement: h,
    cloneElement: (el, extra) => ({ ...el, props: { ...(el.props || {}), ...(extra || {}) } }),
    useState: init => {
      const i = hookIdx++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
    },
    useEffect: () => {},
    useRef: v => ({ current: v }),
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useId: () => 'id-1',
    useSyncExternalStore: (_, get) => get()
  };

  const ctx = vm.createContext({
    React: R,
    document: {
      head: { querySelector: () => null, append() {}, appendChild() {} },
      createElement: () => ({ dataset: {}, textContent: '', remove() {} })
    },
    location: { pathname: '/powertools' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    Intl,
    console: { error() {}, warn() {}, log() {} },
    __agyInstalledModules: ['demo-broken', 'demo-healthy'],
    __agyNativeCapabilities: {
      uiSource: 'builtin',
      core: {
        requestPipeline: true,
        stepRenderer: !degraded.includes('stepRenderer'),
        conversationMenu: !degraded.includes('conversationMenu'),
        nativeRoute: true
      },
      degraded,
      healthy: degraded.length === 0
    }
  });
  vm.runInContext(uiKitSrc, ctx);
  const ui = ctx.__agyCreateBuiltinUiKit(R);
  Object.assign(ctx, ui);
  vm.runInContext(busSrc, ctx);
  for (const t of tabs) ctx.__agyModuleBus.registerTab(t.moduleId, t.spec);
  for (const g of settingsGroups) ctx.__agyModuleBus.registerSettingsGroup(g.moduleId, g.spec);
  vm.runInContext(prismPanelsSrc, ctx);
  vm.runInContext(panelsSrc, ctx);

  const panels = ctx.__agyPanels({
    t: s => s,
    version: '1.6.7',
    defaults: DEFAULT_SETTINGS,
    options: () => ({ ...DEFAULT_SETTINGS, enabled: true }),
    hasModuleCenter: true,
    hasModule: id => ['demo-broken', 'demo-healthy'].includes(id),
    modules: () => [
      { id: 'demo-broken', active: true, source: 'store', installedVersion: '1.0.0', displayName: { 'zh-CN': '故障插件' }, description: { 'zh-CN': '测试' } },
      { id: 'demo-healthy', active: true, source: 'store', installedVersion: '1.0.0', displayName: { 'zh-CN': '正常插件' }, description: { 'zh-CN': '测试' } }
    ],
    loadModules: async () => {},
    settingsError: () => '',
    state: () => null,
    dashboard: () => null,
    capabilities: () => ({}),
    subscribe: () => () => {},
    revision: () => 1
  });

  const expand = node => {
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type({ ...(node.props || {}), children: node.children }));
    return { ...node, children: (node.children || []).map(expand) };
  };
  const render = node => { hookIdx = 0; states.length = 0; return expand(node); };
  const findAll = (tree, pred, out = []) => {
    if (!tree || typeof tree !== 'object') return out;
    if (Array.isArray(tree)) { for (const c of tree) findAll(c, pred, out); return out; }
    if (pred(tree)) out.push(tree);
    for (const c of tree.children || []) findAll(c, pred, out);
    return out;
  };
  return { ctx, panels, h, render, findAll };
}

test('a throwing plugin tab is isolated inside SafePluginRender without breaking the page header or tab bar', () => {
  const { ctx, panels, h, render, findAll } = setupPanelsHarness({
    tabs: [
      {
        moduleId: 'demo-broken',
        spec: {
          id: 'broken-tab',
          label: 'Broken',
          default: true,
          render: () => { throw new Error('boom in tab render'); }
        }
      },
      {
        moduleId: 'demo-healthy',
        spec: {
          id: 'ok-tab',
          label: 'Healthy',
          render: () => h('div', { 'data-testid': 'healthy-tab-body' }, 'All good')
        }
      }
    ]
  });

  const tree = render(h(panels.Page));
  assert.equal(findAll(tree, n => n.props?.['data-testid'] === 'agy-page-tabs').length, 1, 'tab bar still renders');
  assert.equal(findAll(tree, n => n.props?.['data-testid'] === 'agy-plugin-error-demo-broken').length, 1, 'isolated error card shown');
  const faults = ctx.__agyModuleBus.faults('demo-broken');
  assert.equal(faults.length, 1);
  assert.match(faults[0].message, /boom in tab render/);
  assert.equal(ctx.__agyModuleBus.faults('demo-healthy').length, 0);
});

test('a throwing plugin settings group is isolated and surfaces a fault badge on its card while degraded capabilities show a non-blocking banner', () => {
  const { ctx, panels, h, render, findAll } = setupPanelsHarness({
    degraded: ['conversationMenu'],
    settingsGroups: [
      {
        moduleId: 'demo-broken',
        spec: {
          id: 'settings',
          groups: [{ id: 'main', label: 'Main', render: () => { throw new Error('bad setting'); } }]
        }
      },
      {
        moduleId: 'demo-healthy',
        spec: {
          id: 'settings',
          groups: [{ id: 'main', label: 'Main', render: () => h('div', { 'data-testid': 'healthy-setting-ok' }) }]
        }
      }
    ]
  });

  assert.equal(ctx.__agyModuleBus.hasCapability('requestPipeline'), true);
  assert.equal(ctx.__agyModuleBus.hasCapability('conversationMenu'), false);

  // Trigger a fault on demo-broken via hook bus and verify ModulesCenter renders both degraded banner and fault badge
  ctx.__agyModuleBus.onHook('test.slot', 'demo-broken', () => { throw new Error('hook crashed'); });
  ctx.__agyModuleBus.runHookSync('test.slot', null);

  const marketTree = render(h(panels.ModulesCenter));
  assert.equal(findAll(marketTree, n => n.props?.['data-testid'] === 'agy-native-degraded-banner').length, 1);
  assert.equal(findAll(marketTree, n => n.props?.['data-testid'] === 'agy-module-fault-demo-broken').length, 1);
  assert.equal(findAll(marketTree, n => n.props?.['data-testid'] === 'agy-module-fault-demo-healthy').length, 0);

  // Unloading clears faults cleanly
  ctx.__agyModuleBus.unload('demo-broken');
  assert.equal(ctx.__agyModuleBus.faults('demo-broken').length, 0);
});

test('adapter.dom resolves hot-updatable compat-rules selectors and unified currentFiber/walkFiber helpers', () => {
  const clientSrc = readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8');
  const altFiber = { memoizedProps: { fresh: true }, return: null };
  const staleRoot = { stateNode: { current: { other: true } }, return: null };
  const rawFiber = { alternate: altFiber, memoizedProps: { fresh: false }, return: staleRoot };
  const altEl = { __reactInternalInstance$1: rawFiber, closest: sel => sel === '[data-future-view]' ? { id: 'future-view' } : null, matches: sel => sel === '[data-future-view]' };
  const futureView = { id: 'future-view' };
  const ctx = vm.createContext({
    document: {
      querySelector: sel => sel === '[data-future-view]' ? futureView : null,
      querySelectorAll: sel => sel === '[data-future-view]' ? [futureView] : []
    },
    __agyCompatRules: {
      version: '2026.12.25.1',
      selectors: { conversationView: ['[data-future-view]'] }
    },
    I: {}, tc: (_, v) => v, Wb: (_, v) => v
  });
  vm.runInContext(clientSrc, ctx);
  const dom = ctx.__agyNativeAdapter.dom;
  assert.equal(dom.query('conversationView'), futureView);
  assert.deepEqual([...dom.queryAll('conversationView')], [futureView]);
  assert.equal(dom.closest(altEl, 'conversationView')?.id, 'future-view');
  assert.equal(dom.matches(altEl, 'conversationView'), true);
  assert.equal(dom.fiber(altEl), rawFiber);
  assert.equal(dom.currentFiber(altEl), altFiber);
  assert.equal(dom.walkFiber(altEl, f => f === staleRoot), staleRoot);
});

test('stateful plugin settings and tab bodies keep their component identity across parent updates', () => {
  const body = panelsSrc.slice(panelsSrc.indexOf('const PluginErrorCard='), panelsSrc.indexOf('function Settings('));
  const ctx = vm.createContext({ R: { Component: class {} }, h: (type, props, child) => ({ type, props, child }) });
  const render = vm.runInContext('(() => {' + body + ';return SettingsGroupBody;})()', ctx);
  function update() {
    const group = render({ moduleId: 'demo', groupId: 'one', renderGroup: () => 'draft' });
    return group.type(group.props).child.type;
  }
  assert.equal(update(), update());
});
