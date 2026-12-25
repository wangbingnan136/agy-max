import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const uiKitSrc = readFileSync(new URL('../lib/native-ui-kit.js', import.meta.url), 'utf8');
const bindingsSrc = readFileSync(new URL('../lib/native-bindings.js', import.meta.url), 'utf8');

function createMiniReact() {
  const states = [];
  let cursor = 0;
  let currentCtx = null;
  const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false) });
  const R = {
    Fragment: Symbol.for('react.fragment'),
    createElement: h,
    cloneElement: (el, extraProps) => ({ ...el, props: { ...(el.props || {}), ...(extraProps || {}) } }),
    forwardRef: fn => {
      const wrapped = props => fn(props, props?.ref || null);
      wrapped.$$typeof = Symbol.for('react.forward_ref');
      wrapped.render = fn;
      return wrapped;
    },
    createContext: init => {
      const ctx = { _val: init };
      ctx.Provider = ({ value, children }) => ({ type: '__CTX_PROVIDER__', props: { value }, children });
      return ctx;
    },
    useContext: () => currentCtx,
    useState: init => {
      const i = cursor++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
    },
    useEffect: () => {},
    useRef: v => ({ current: v })
  };
  const render = node => {
    cursor = 0;
    const expand = n => {
      if (n == null || typeof n === 'boolean' || typeof n === 'string' || typeof n === 'number') return n;
      if (Array.isArray(n)) return n.map(expand);
      if (n.type === '__CTX_PROVIDER__') {
        const prev = currentCtx;
        currentCtx = n.props.value;
        try { return { type: R.Fragment, props: {}, children: (n.children || []).map(expand) }; } finally { currentCtx = prev; }
      }
      if (typeof n.type === 'function') return expand(n.type({ ...(n.props || {}), children: n.children }));
      if (n.type && typeof n.type === 'object' && typeof n.type.render === 'function') {
        return expand(n.type.render({ ...(n.props || {}), children: n.children }, n.props?.ref || null));
      }
      return { ...n, children: (n.children || []).map(expand) };
    };
    return expand(node);
  };
  const findAll = (tree, pred, out = []) => {
    if (!tree || typeof tree !== 'object') return out;
    if (Array.isArray(tree)) { for (const c of tree) findAll(c, pred, out); return out; }
    if (pred(tree)) out.push(tree);
    for (const c of tree.children || []) findAll(c, pred, out);
    return out;
  };
  return { R, h, render, findAll, reset: () => { states.length = 0; cursor = 0; } };
}

test('native-ui-kit renders all 18 UI primitives without any Antigravity native components', () => {
  const { R, h, render, findAll, reset } = createMiniReact();
  const appended = [];
  const ctx = vm.createContext({
    React: R,
    document: {
      head: { querySelector: () => appended[0] || null, append: el => appended.push(el) },
      createElement: tag => ({ tag, dataset: {}, textContent: '' })
    }
  });
  vm.runInContext(uiKitSrc, ctx);
  const kit = ctx.__agyCreateBuiltinUiKit(R);
  for (const key of ctx.__agyBuiltinUiKeys) {
    assert.ok(kit[key], `missing UI primitive ${key}`);
  }

  // Button (Uy) + Icon (dq) + SettingRow (UP) + Switch (XP) + CardGroup (TP)
  let switchedTo = null;
  const tree = render(h(kit.TP, { 'data-testid': 'card' },
    h(kit.UP, {
      label: 'Test setting',
      description: 'Details',
      rightElement: h(kit.XP, { checked: false, onCheckedChange: v => { switchedTo = v; }, 'data-testid': 'sw' })
    }),
    h(kit.Uy, { variant: 'primary', size: 'sm', tooltip: 'Run', 'data-testid': 'btn' }, h(kit.dq, { name: 'bolt', size: 14 }), 'Go')));
  assert.equal(appended.length, 1, 'style tag injected once');
  const sw = findAll(tree, n => n.props?.['data-testid'] === 'sw')[0];
  assert.equal(sw.props.role, 'switch');
  assert.equal(sw.props['aria-checked'], false);
  sw.props.onClick({});
  assert.equal(switchedTo, true);
  const btn = findAll(tree, n => n.props?.['data-testid'] === 'btn')[0];
  assert.equal(btn.props['data-variant'], 'primary');
  assert.equal(btn.props.title, 'Run');
  const svgIcon = findAll(tree, n => n.type === 'svg' && n.props?.['data-icon-name'] === 'bolt')[0];
  assert.ok(svgIcon, 'dq renders self-contained inline SVG instead of missing icon font text');

  // Popover (HC/IC/JC/KC/GC) & Select (kT/lT/mT/nT)
  reset();
  let picked = '';
  let closed = false;
  const pop = render(h(kit.HC, { open: true, onOpenChange: v => { if (!v) closed = true; } },
    h(kit.IC, { asChild: true }, h('button', { 'data-testid': 'trig' }, 'Open')),
    h(kit.JC, { 'data-testid': 'pop' },
      h(kit.KC, { asChild: true }, h(kit.GC, { 'data-testid': 'mi', onClick: () => { picked = 'item1'; } }, 'Item 1')))));
  const mi = findAll(pop, n => n.props?.['data-testid'] === 'mi')[0];
  assert.ok(mi, 'popover content renders when open');
  mi.props.onClick({});
  assert.equal(picked, 'item1');
  assert.equal(closed, true);

  reset();
  let selectedOpt = '';
  const sel = render(h(kit.kT, { open: true, onOpenChange: () => {} },
    h(kit.lT, { asChild: true }, h('button', null, 'Choose')),
    h(kit.mT, { align: 'end' },
      h(kit.nT, { selected: true, 'data-testid': 'opt-a', onClick: () => { selectedOpt = 'a'; } }, 'Alpha'))));
  const optA = findAll(sel, n => n.props?.['data-testid'] === 'opt-a')[0];
  assert.equal(optA.props['aria-selected'], true);
  optA.props.onClick({});
  assert.equal(selectedOpt, 'a');

  // Collapsible (k0) & Section (VP) & Modal (Wz)
  reset();
  const modalTree = render(h(kit.Wz, { isOpen: true, title: 'Confirm', onClose: () => {} }, h('p', { 'data-testid': 'body' }, 'Hello')));
  assert.equal(findAll(modalTree, n => n.props?.['data-testid'] === 'body').length, 1);
  assert.equal(render(h(kit.Wz, { isOpen: false, title: 'Confirm' }, h('p', null, 'Hidden'))), null);
});

test('native-bindings boots cleanly with zero native UI components and reports partial capability degradation instead of hard failing', () => {
  const { R } = createMiniReact();
  const ctx = vm.createContext({
    React: R,
    document: { head: { querySelector: () => null, append() {} }, createElement: () => ({ dataset: {} }) },
    // Provide ONLY core runtime anchors (resolve + I + tc + Wb); ALL 18 UI components, menu, segment, IJ, LN, HU, createFileRoute are absent!
    cd: (schema, value) => ({ schema, value }),
    O: { CascadeConfigSchema: {} },
    wsd: (checkpointConfig = void 0) => { const x = cd(O.CascadeConfigSchema, checkpointConfig); return { lookupCustomModelInfo: 1, customModelInfoOverride: 1, x }; },
    Ac: () => { const o = Object.create(null); o.$typeName = 1; return [o.members, 'oneof']; }
  });
  vm.runInContext(uiKitSrc, ctx);
  vm.runInContext(bindingsSrc, ctx);

  const { bindings, names, capabilities } = ctx.__agyResolveNativeBindings([], { preferBuiltinUi: true });
  assert.equal(capabilities.uiSource, 'builtin');
  assert.equal(names.UP, 'builtin:UP');
  assert.equal(names.Uy, 'builtin:Uy');
  assert.equal(names.HU, 'builtin:HU');
  assert.equal(bindings.HU({ sourceTrajectoryStepInfo: { stepIndex: 7 } }), 7);
  assert.equal(capabilities.core.requestPipeline, true);
  assert.equal(capabilities.core.conversationMenu, false);
  assert.equal(capabilities.core.stepRenderer, false);
  assert.equal(capabilities.core.nativeRoute, false);
  assert.equal(capabilities.core.draftRestore, false);
  assert.deepEqual([...capabilities.degraded], ['stepRenderer', 'conversationMenu', 'nativeRoute']);
  assert.equal(capabilities.healthy, false);
});

test('native-bindings still throws hard compatibility error when zero core runtime anchors match', () => {
  const { R } = createMiniReact();
  const ctx = vm.createContext({
    React: R,
    document: { head: { querySelector: () => null, append() {} }, createElement: () => ({ dataset: {} }) }
  });
  vm.runInContext(uiKitSrc, ctx);
  vm.runInContext(bindingsSrc, ctx);
  assert.throws(() => ctx.__agyResolveNativeBindings([], { preferBuiltinUi: true }), /^Error: Antigravity compatibility:/);
});

test('native-bindings supports declarative custom compatRules overrides without eval', () => {
  const { R } = createMiniReact();
  const ctx = vm.createContext({
    React: R,
    document: { head: { querySelector: () => null, append() {} }, createElement: () => ({ dataset: {} }) },
    cd: (schema, value) => ({ schema, value }),
    O: { CascadeConfigSchema: {} },
    wsd: (checkpointConfig = void 0) => { const x = cd(O.CascadeConfigSchema, checkpointConfig); return { lookupCustomModelInfo: 1, customModelInfoOverride: 1, x }; },
    Ac: () => { const o = Object.create(null); o.$typeName = 1; return [o.members, 'oneof']; },
    // Renamed future menu builder that does not match built-in signature
    futureMenuV250: (convId, opts) => ({ convId, opts, __futureMenuMarker250: true })
  });
  vm.runInContext(uiKitSrc, ctx);
  vm.runInContext(bindingsSrc, ctx);

  const withoutRule = ctx.__agyResolveNativeBindings([], { preferBuiltinUi: true });
  assert.equal(withoutRule.capabilities.core.conversationMenu, false);

  const withRule = ctx.__agyResolveNativeBindings([], {
    preferBuiltinUi: true,
    compatRules: {
      bindings: {
        menu: { includes: ['__futureMenuMarker250'] }
      }
    }
  });
  assert.equal(withRule.capabilities.core.conversationMenu, true);
  assert.equal(withRule.names.menu, 'futureMenuV250');
});

test('tooltips compare literal ids and ignore unrelated nested triggers', () => {
  const { R, h, render } = createMiniReact();
  const listeners = {};
  const ctx = vm.createContext({ document: {
    addEventListener: (name, fn) => { listeners[name] = fn; },
    head: { querySelector: () => ({}) }
  } });
  R.useEffect = effect => effect();
  vm.runInContext(uiKitSrc, ctx);
  const { Sy } = ctx.__agyCreateBuiltinUiKit(R);
  const id = 'price"\\line\n2';
  const tip = () => render(h(Sy, { id }, 'Price'));
  assert.equal(tip(), null);
  const trigger = value => ({
    closest(selector) { assert.equal(selector, '[data-tooltip-id]'); return this; },
    getAttribute: key => key === 'data-tooltip-id' ? value : null,
    getBoundingClientRect: () => ({ top: 30, left: 5, right: 9, bottom: 40, width: 4, height: 10 })
  });
  listeners.focusin({ target: trigger('other') });
  assert.equal(tip(), null);
  listeners.focusin({ target: trigger(id) });
  assert.equal(tip().props.role, 'tooltip');
  listeners.focusout({ target: trigger(id) });
  assert.equal(tip(), null);
});
