(() => {
  // Self-contained UI primitive kit for Antigravity Max and its plugins.
  // Replaces fragile minified Antigravity UI component scraping (Uy/XP/UP/TP/VP/dq/k0/Sy/Wz/HC-GC/kT-nT)
  // using Antigravity's existing CSS design tokens (--background, --foreground, --border, --primary, etc.).
  const STYLE_CSS = `
    .agy-uk-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:8px;font:inherit;font-weight:500;line-height:1.2;cursor:pointer;user-select:none;white-space:nowrap;border:1px solid transparent;background:transparent;color:var(--foreground);transition:background-color 120ms ease,color 120ms ease,border-color 120ms ease,opacity 120ms ease}
    .agy-uk-btn:focus-visible{outline:2px solid color-mix(in srgb,var(--primary,#2f71e3) 65%,transparent);outline-offset:1px}
    .agy-uk-btn:disabled{opacity:.48;cursor:not-allowed;pointer-events:none}
    .agy-uk-btn[data-variant="primary"]{background:var(--primary,#2f71e3);color:var(--primary-foreground,#fff);border-color:transparent}
    .agy-uk-btn[data-variant="primary"]:hover{filter:brightness(1.06)}
    .agy-uk-btn[data-variant="secondary"],.agy-uk-btn[data-variant="outline"]{background:color-mix(in srgb,var(--secondary,var(--foreground)) 12%,transparent);color:var(--foreground);border-color:var(--border,rgba(128,128,128,.25))}
    .agy-uk-btn[data-variant="secondary"]:hover,.agy-uk-btn[data-variant="outline"]:hover{background:color-mix(in srgb,var(--foreground) 10%,transparent)}
    .agy-uk-btn[data-variant="ghost"]:hover{background:color-mix(in srgb,var(--foreground) 8%,transparent)}
    .agy-uk-btn[data-variant="danger"],.agy-uk-btn[data-variant="destructive"]{background:var(--destructive,#dc2626);color:#fff;border-color:transparent}
    .agy-uk-btn[data-size="xs"]{height:24px;padding:0 8px;font-size:11.5px;border-radius:6px}
    .agy-uk-btn[data-size="sm"]{height:28px;padding:0 10px;font-size:12px}
    .agy-uk-btn[data-size="md"]{height:32px;padding:0 12px;font-size:13px}
    .agy-uk-btn[data-size="lg"]{height:36px;padding:0 14px;font-size:13.5px}
    .agy-uk-btn[data-size="icon"]{width:28px;height:28px;padding:0;border-radius:7px}
    .agy-uk-btn[data-size="icon-lg"]{width:34px;height:34px;padding:0;border-radius:9999px}
    .agy-uk-switch{position:relative;display:inline-flex;align-items:center;flex-shrink:0;width:36px;height:20px;padding:2px;border-radius:9999px;border:1px solid color-mix(in srgb,var(--border,rgba(128,128,128,.35)) 90%,transparent);background:color-mix(in srgb,var(--foreground) 16%,transparent);cursor:pointer;transition:background-color 140ms ease,border-color 140ms ease}
    .agy-uk-switch[data-state="checked"]{background:var(--primary,#2f71e3);border-color:transparent}
    .agy-uk-switch:disabled{opacity:.48;cursor:not-allowed}
    .agy-uk-switch:focus-visible{outline:2px solid color-mix(in srgb,var(--primary,#2f71e3) 65%,transparent);outline-offset:2px}
    .agy-uk-switch-thumb{display:block;width:14px;height:14px;border-radius:9999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transform:translateX(0);transition:transform 140ms cubic-bezier(.22,1,.36,1)}
    .agy-uk-switch[data-state="checked"] .agy-uk-switch-thumb{transform:translateX(16px)}
    .agy-uk-row{display:flex;flex-direction:column;gap:8px;padding:12px 14px;min-width:0}
    .agy-uk-row-main{display:flex;align-items:center;justify-content:space-between;gap:14px;min-width:0}
    .agy-uk-row-copy{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
    .agy-uk-row-label{font-size:13px;font-weight:500;line-height:1.4;color:var(--foreground)}
    .agy-uk-row-desc{font-size:12px;line-height:1.45;color:var(--muted-foreground)}
    .agy-uk-row-right{display:inline-flex;align-items:center;gap:8px;flex-shrink:0}
    .agy-uk-row-extra{min-width:0}
    .agy-uk-card{background:transparent;border-radius:12px;border:1px solid var(--border,rgba(128,128,128,.22));overflow:hidden}
    .agy-uk-card > * + *{border-top:1px solid var(--border,rgba(128,128,128,.18))}
    .agy-uk-section{display:flex;flex-direction:column;gap:8px}
    .agy-uk-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .agy-uk-section-title{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--muted-foreground);background:transparent;border:0;padding:0;cursor:pointer;text-align:left}
    .agy-uk-icon{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;line-height:1;user-select:none;vertical-align:middle}
    .agy-uk-collapse-btn{display:inline-flex;align-items:center;gap:6px;border:0;background:transparent;color:var(--muted-foreground);font:inherit;font-size:12px;font-weight:500;cursor:pointer;padding:2px 0}
    .agy-uk-collapse-btn:hover{color:var(--foreground)}
    .agy-uk-collapse-caret{display:inline-block;transition:transform 140ms ease;font-size:10px}
    .agy-uk-collapse-btn[aria-expanded="true"] .agy-uk-collapse-caret{transform:rotate(90deg)}
    .agy-uk-popover{position:fixed;z-index:2147483000;min-width:160px;max-width:calc(100vw - 20px);padding:6px;border-radius:10px;border:1px solid var(--border,rgba(128,128,128,.28));background:var(--popover,var(--card,var(--background,#18181b)));color:var(--popover-foreground,var(--foreground,#fafafa));box-shadow:0 12px 32px rgba(0,0,0,.24),0 2px 8px rgba(0,0,0,.14);outline:none}
    .agy-uk-menu-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:7px 9px;border:0;border-radius:7px;background:transparent;color:var(--foreground);font:inherit;font-size:12.5px;line-height:1.35;text-align:left;cursor:pointer;transition:background-color 110ms ease}
    .agy-uk-menu-item:hover:not(:disabled),.agy-uk-menu-item:focus-visible,.agy-uk-menu-item[data-highlighted="true"]{background:color-mix(in srgb,var(--foreground) 9%,transparent);outline:none}
    .agy-uk-menu-item[data-selected="true"]{font-weight:600;background:color-mix(in srgb,var(--primary,#2f71e3) 12%,transparent)}
    .agy-uk-menu-item:disabled{opacity:.45;cursor:not-allowed}
    .agy-uk-menu-item-main{display:inline-flex;align-items:center;gap:8px;min-width:0;flex:1}
    .agy-uk-menu-item-copy{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
    .agy-uk-menu-item-desc{font-size:11px;font-weight:400;color:var(--muted-foreground)}
    .agy-uk-menu-check{font-size:12px;color:var(--primary,#2f71e3);flex-shrink:0}
    .agy-uk-tooltip{position:fixed;z-index:2147483200;pointer-events:none;max-width:300px;padding:6px 9px;border-radius:7px;border:1px solid var(--border,rgba(128,128,128,.28));background:var(--popover,var(--background,#18181b));color:var(--popover-foreground,var(--foreground,#fafafa));font-size:11.5px;line-height:1.4;box-shadow:0 8px 22px rgba(0,0,0,.22)}
    .agy-uk-modal-backdrop{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.46);backdrop-filter:blur(2px)}
    .agy-uk-modal-card{width:100%;max-width:460px;max-height:calc(100vh - 32px);display:flex;flex-direction:column;gap:12px;padding:16px 18px;border-radius:12px;border:1px solid var(--border,rgba(128,128,128,.28));background:var(--background,#18181b);color:var(--foreground,#fafafa);box-shadow:0 20px 50px rgba(0,0,0,.35);overflow:hidden}
    .agy-uk-modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
    .agy-uk-modal-title{font-size:15px;font-weight:600;line-height:1.35;margin:0}
    .agy-uk-modal-body{overflow:auto;min-height:0}
  `;

  function ensureStyles() {
    try {
      if (typeof document === 'undefined' || !document.head || typeof document.createElement !== 'function') return;
      if (document.head.querySelector?.('style[data-agy-ui-kit-style]')) return;
      const el = document.createElement('style');
      if (el.dataset) el.dataset.agyUiKitStyle = '1';
      el.textContent = STYLE_CSS;
      if (typeof document.head.append === 'function') document.head.append(el);
      else if (typeof document.head.appendChild === 'function') document.head.appendChild(el);
    } catch {}
  }

  const ICON_PATHS = {
    search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-4.35-4.35'],
    close: ['M18 6L6 18', 'M6 6l12 12'],
    refresh: ['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6'],
    sync: ['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6'],
    tune: ['M4 7h10', 'M18 7h2', 'M14 5v4', 'M4 17h4', 'M12 17h8', 'M8 15v4', 'M4 12h16'],
    settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'],
    warning: ['M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z', 'M12 9v4', 'M12 17h.01'],
    error: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 8v4', 'M12 16h.01'],
    info: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 16v-4', 'M12 8h.01'],
    help: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'],
    add: ['M12 5v14', 'M5 12h14'],
    check: ['M20 6L9 17l-5-5'],
    block: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M4.93 4.93l14.14 14.14'],
    bolt: ['M13 2L3 14h7l-1 8 10-12h-7l1-8z'],
    keyboard_arrow_down: ['M6 9l6 6 6-6'],
    expand_more: ['M6 9l6 6 6-6'],
    keyboard_arrow_up: ['M18 15l-6-6-6 6'],
    expand_less: ['M18 15l-6-6-6 6'],
    chevron_left: ['M15 18l-6-6 6-6'],
    chevron_right: ['M9 18l6-6-6-6'],
    arrow_back: ['M19 12H5', 'M12 19l-7-7 7-7'],
    open_in_new: ['M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6', 'M15 3h6v6', 'M10 14L21 3'],
    more_horiz: ['M6 12h.01', 'M12 12h.01', 'M18 12h.01'],
    more_vert: ['M12 6h.01', 'M12 12h.01', 'M12 18h.01'],
    edit: ['M12 20h9', 'M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z'],
    delete: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M10 11v6', 'M14 11v6'],
    archive: ['M21 8v13H3V8', 'M1 3h22v5H1z', 'M10 12h4'],
    content_copy: ['M9 9h11v11H9z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
    description: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8', 'M8 17h6'],
    fork_left: ['M6 3v6', 'M6 9a4 4 0 0 0 4 4h4', 'M18 21v-6a4 4 0 0 0-4-4', 'M9 6L6 3 3 6'],
    folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
    folder_open: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1H3z', 'M3 10h18l-1.5 9a2 2 0 0 1-2 1.5h-11a2 2 0 0 1-2-1.5z'],
    attach_file: ['M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48'],
    download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
    upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
    code: ['M16 18l6-6-6-6', 'M8 6l-6 6 6 6'],
    terminal: ['M4 17l6-6-6-6', 'M12 19h8'],
    schedule: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 6v6l4 2'],
    smart_toy: ['M12 2v3', 'M5 8h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M9 13h.01', 'M15 13h.01', 'M9 16h6'],
    compare_arrows: ['M7 16l-4-4 4-4', 'M3 12h18', 'M17 8l4 4-4 4'],
    swap_horiz: ['M7 16l-4-4 4-4', 'M3 12h18', 'M17 8l4 4-4 4'],
    receipt_long: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6', 'M9 16h4'],
    payments: ['M3 6h18v12H3z', 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
    stacks: ['M12 2L2 7l10 5 10-5-10-5z', 'M2 12l10 5 10-5', 'M2 17l10 5 10-5'],
    token: ['M12 2L2 7l10 5 10-5-10-5z', 'M2 12l10 5 10-5', 'M2 17l10 5 10-5'],
    keep: ['M12 17v5', 'M9 4h6l1 6 3 2v2H5v-2l3-2z'],
    keep_off: ['M12 17v5', 'M9 4h6l1 6 3 2v2H5v-2l3-2z', 'M3 3l18 18'],
    dock_to_left: ['M3 4h18v16H3z', 'M9 4v16'],
    visibility: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
    visibility_off: ['M17.94 17.94A10.94 10.94 0 0 1 12 19c-6 0-10-7-10-7a18.45 18.45 0 0 1 5.06-5.94', 'M1 1l22 22'],
    link: ['M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 1 0-7.07-7.07L11 4.93', 'M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 1 0 7.07 7.07L13 19.07'],
    play_arrow: ['M8 5v14l11-7z'],
    stop: ['M6 6h12v12H6z']
  };
  const FALLBACK_ICON = ['M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0'];

  function singleChild(children) {
    if (Array.isArray(children)) return children.length === 1 ? children[0] : null;
    return children;
  }

  function cx(...parts) {
    return parts.filter(Boolean).join(' ');
  }

  function mergeHandlers(a, b) {
    if (!a) return b;
    if (!b) return a;
    return function mergedHandler(event) {
      a(event);
      if (!event?.defaultPrevented) b(event);
    };
  }

  function setRef(ref, value) {
    if (!ref) return;
    if (typeof ref === 'function') ref(value);
    else if (typeof ref === 'object') ref.current = value;
  }

  function mergeRefs(a, b) {
    if (!a) return b;
    if (!b) return a;
    return value => { setRef(a, value); setRef(b, value); };
  }

  function canUsePortal() {
    return typeof globalThis.ReactDOM?.createPortal === 'function'
      && typeof document !== 'undefined'
      && document.body?.nodeType === 1
      && typeof document.body.getBoundingClientRect === 'function';
  }

  function computeFloatingPos(rect, placement, boxW = 240, boxH = 220) {
    if (!rect || (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0)) {
      return null;
    }
    const vw = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' && Number.isFinite(window.innerHeight) ? window.innerHeight : 800;
    const pad = 8;
    const gap = 6;
    const raw = String(placement || 'bottom-start');
    const [side, align = 'center'] = raw.split('-');
    let top = rect.bottom + gap;
    let left = rect.left;

    if (side === 'top') {
      top = rect.top - boxH - gap;
      if (top < pad) top = Math.min(vh - boxH - pad, rect.bottom + gap);
    } else if (side === 'bottom') {
      top = rect.bottom + gap;
      if (top + boxH > vh - pad && rect.top - boxH - gap >= pad) top = rect.top - boxH - gap;
    } else if (side === 'left') {
      left = rect.left - boxW - gap;
      top = align === 'end' ? rect.bottom - boxH : rect.top;
    } else if (side === 'right') {
      left = rect.right + gap;
      top = align === 'end' ? rect.bottom - boxH : rect.top;
    }

    if (side === 'top' || side === 'bottom') {
      if (align === 'end') left = rect.right - boxW;
      else if (align === 'center') left = rect.left + (rect.width - boxW) / 2;
      else left = rect.left;
    }

    left = Math.max(pad, Math.min(left, Math.max(pad, vw - boxW - pad)));
    top = Math.max(pad, Math.min(top, Math.max(pad, vh - boxH - pad)));
    return { top: Math.round(top), left: Math.round(left) };
  }

  globalThis.__agyCreateBuiltinUiKit = function createBuiltinUiKit(ReactInput) {
    const R = ReactInput || globalThis.React;
    const h = R && typeof R.createElement === 'function'
      ? R.createElement
      : (type, props, ...children) => ({ type, props: props || {}, children });
    const useState = R && typeof R.useState === 'function'
      ? R.useState
      : init => [typeof init === 'function' ? init() : init, () => {}];
    const useEffect = R && typeof R.useEffect === 'function' ? R.useEffect : () => {};
    const useRef = R && typeof R.useRef === 'function' ? R.useRef : v => ({ current: v });
    const hasCtx = Boolean(R && typeof R.createContext === 'function' && typeof R.useContext === 'function');
    const FloatingCtx = hasCtx ? R.createContext(null) : null;
    let fallbackFloatingState = null;

    const readFloating = () => (FloatingCtx ? R.useContext(FloatingCtx) : fallbackFloatingState);
    const wrapRef = render => (R && typeof R.forwardRef === 'function' ? R.forwardRef(render) : props => render(props, null));

    const Uy = wrapRef(function AgyButton(props, ref) {
      ensureStyles();
      const {
        variant = 'ghost',
        size = 'sm',
        type = 'button',
        tooltip,
        title,
        asChild,
        className,
        paddingClassName,
        computedAriaLabel,
        children,
        ...rest
      } = props || {};
      const resolvedTitle = title ?? (typeof tooltip === 'string' ? tooltip : undefined);
      const cls = cx('agy-uk-btn', paddingClassName, className);
      const childEl = singleChild(children);
      if (asChild && childEl && typeof childEl === 'object' && R?.cloneElement) {
        return R.cloneElement(childEl, {
          ...rest,
          ref: mergeRefs(childEl.ref, ref),
          title: childEl.props?.title ?? resolvedTitle,
          'aria-label': childEl.props?.['aria-label'] ?? rest['aria-label'] ?? computedAriaLabel,
          className: cx(cls, childEl.props?.className)
        });
      }
      return h('button', {
        ...rest,
        ref,
        type,
        title: resolvedTitle,
        'aria-label': rest['aria-label'] ?? computedAriaLabel,
        'data-variant': variant,
        'data-size': size,
        className: cls
      }, children);
    });

    function XP(props) {
      ensureStyles();
      const {
        checked,
        defaultChecked = false,
        onCheckedChange,
        disabled = false,
        className,
        onClick,
        ...rest
      } = props || {};
      const [inner, setInner] = useState(Boolean(defaultChecked));
      const isControlled = checked !== undefined;
      const isChecked = isControlled ? Boolean(checked) : Boolean(inner);
      const toggle = event => {
        if (disabled) return;
        const next = !isChecked;
        if (!isControlled) setInner(next);
        onCheckedChange?.(next);
        onClick?.(event);
      };
      return h('button', {
        ...rest,
        type: 'button',
        role: 'switch',
        disabled,
        'aria-checked': isChecked,
        'data-state': isChecked ? 'checked' : 'unchecked',
        className: cx('agy-uk-switch', className),
        onClick: toggle
      }, h('span', { className: 'agy-uk-switch-thumb', 'aria-hidden': 'true' }));
    }

    function UP(props) {
      ensureStyles();
      const {
        label,
        description,
        rightElement,
        extraContent,
        descriptionId,
        className,
        children,
        ...rest
      } = props || {};
      return h('div', { ...rest, className: cx('agy-uk-row', className) },
        h('div', { className: 'agy-uk-row-main' },
          h('div', { className: 'agy-uk-row-copy' },
            label != null && h('div', { className: 'agy-uk-row-label' }, label),
            description != null && description !== '' && h('div', { id: descriptionId, className: 'agy-uk-row-desc' }, description)),
          rightElement != null && h('div', { className: 'agy-uk-row-right' }, rightElement)),
        extraContent != null && h('div', { className: 'agy-uk-row-extra' }, extraContent),
        children);
    }

    function TP(props) {
      ensureStyles();
      const { className, children, ...rest } = props || {};
      return h('div', { ...rest, className: cx('agy-card agy-uk-card', className) }, children);
    }

    function VP(props) {
      ensureStyles();
      const {
        title,
        headerRight,
        defaultCollapsed = false,
        forceExpanded = false,
        className,
        children,
        ...rest
      } = props || {};
      const [collapsed, setCollapsed] = useState(Boolean(defaultCollapsed));
      const open = forceExpanded || !collapsed;
      return h('section', { ...rest, className: cx('agy-uk-section', className) },
        (title != null || headerRight != null) && h('div', { className: 'agy-uk-section-head' },
          title != null && h('button', {
            type: 'button',
            className: 'agy-uk-section-title',
            'aria-expanded': open,
            onClick: () => { if (!forceExpanded) setCollapsed(prev => !prev); }
          }, title),
          headerRight),
        open ? children : null);
    }

    function dq(props) {
      ensureStyles();
      const { name = '', size = 16, className, style, fill, ...rest } = props || {};
      const key = String(name || '').trim();
      const paths = ICON_PATHS[key] || FALLBACK_ICON;
      const numeric = Number.isFinite(Number(size)) ? Number(size) : 16;
      const isDots = key === 'more_horiz' || key === 'more_vert';
      return h('svg', {
        'aria-hidden': 'true',
        viewBox: '0 0 24 24',
        width: numeric,
        height: numeric,
        fill: 'none',
        stroke: fill || 'currentColor',
        strokeWidth: isDots ? 2.8 : 1.9,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'data-icon-name': key || undefined,
        ...rest,
        className: cx('agy-uk-icon', className),
        style: { width: `${numeric}px`, height: `${numeric}px`, flexShrink: 0, ...(style || {}) }
      }, ...paths.map((d, i) => h('path', { key: i, d })));
    }

    function k0(props) {
      ensureStyles();
      const {
        trigger,
        triggerVisible = true,
        defaultExpanded = false,
        onCollapseComplete,
        dataTestId,
        className,
        children,
        ...rest
      } = props || {};
      const [expanded, setExpanded] = useState(Boolean(defaultExpanded));
      const toggle = () => {
        setExpanded(prev => {
          const next = !prev;
          if (!next) onCollapseComplete?.();
          return next;
        });
      };
      return h('div', { ...rest, 'data-testid': dataTestId || rest['data-testid'], className },
        triggerVisible !== false && h('button', {
          type: 'button',
          className: 'agy-uk-collapse-btn',
          'aria-expanded': expanded,
          onClick: toggle
        },
          h('span', { className: 'agy-uk-collapse-caret', 'aria-hidden': 'true' }, '▸'),
          h('span', null, trigger)),
        expanded ? children : null);
    }

    function Sy(props) {
      ensureStyles();
      const { id, place = 'top', className, children } = props || {};
      const [anchor, setAnchor] = useState(null);
      useEffect(() => {
        if (!id || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
        const findTrigger = target => {
          for (let el = target?.closest?.('[data-tooltip-id]'); el; el = el.parentElement?.closest?.('[data-tooltip-id]')) {
            if (el.getAttribute('data-tooltip-id') === String(id)) return el;
          }
          return null;
        };
        const onEnter = ev => {
          const el = findTrigger(ev.target);
          if (!el || typeof el.getBoundingClientRect !== 'function') return;
          setAnchor(el.getBoundingClientRect());
        };
        const onLeave = ev => {
          if (findTrigger(ev.target)) setAnchor(null);
        };
        document.addEventListener('pointerenter', onEnter, true);
        document.addEventListener('pointerleave', onLeave, true);
        document.addEventListener('focusin', onEnter, true);
        document.addEventListener('focusout', onLeave, true);
        return () => {
          document.removeEventListener('pointerenter', onEnter, true);
          document.removeEventListener('pointerleave', onLeave, true);
          document.removeEventListener('focusin', onEnter, true);
          document.removeEventListener('focusout', onLeave, true);
        };
      }, [id]);
      if (!anchor || children == null) return null;
      const pos = computeFloatingPos(anchor, place, 240, 40) || { top: 8, left: 8 };
      const node = h('div', {
        id,
        role: 'tooltip',
        className: cx('agy-uk-tooltip', className),
        style: { top: `${pos.top}px`, left: `${pos.left}px` }
      }, children);
      return canUsePortal() ? globalThis.ReactDOM.createPortal(node, document.body) : node;
    }

    function Wz(props) {
      ensureStyles();
      const {
        isOpen,
        onClose,
        title,
        className,
        innerContentClassName,
        children
      } = props || {};
      useEffect(() => {
        if (!isOpen || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
        const onKey = ev => {
          if (ev.key === 'Escape') {
            ev.preventDefault?.();
            onClose?.();
          }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
      }, [isOpen, onClose]);
      if (!isOpen) return null;
      const modal = h('div', {
        className: 'agy-uk-modal-backdrop',
        onMouseDown: ev => { if (ev.target === ev.currentTarget) onClose?.(); }
      },
        h('div', {
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': typeof title === 'string' ? title : undefined,
          className: cx('agy-uk-modal-card', className)
        },
          title != null && h('div', { className: 'agy-uk-modal-head' },
            h('strong', { className: 'agy-uk-modal-title' }, title),
            onClose && h(Uy, { variant: 'ghost', size: 'icon', 'aria-label': 'Close', onClick: onClose }, h(dq, { name: 'close', size: 16 }))),
          h('div', { className: cx('agy-uk-modal-body', innerContentClassName) }, children)));
      return canUsePortal() ? globalThis.ReactDOM.createPortal(modal, document.body) : modal;
    }

    function FloatingRoot(props) {
      ensureStyles();
      const { open: controlledOpen, defaultOpen = false, onOpenChange, placement = 'bottom-start', children } = props || {};
      const [uncontrolledOpen, setUncontrolledOpen] = useState(Boolean(defaultOpen));
      const isControlled = controlledOpen !== undefined;
      const open = isControlled ? Boolean(controlledOpen) : Boolean(uncontrolledOpen);
      const triggerRef = useRef(null);
      const contentRef = useRef(null);
      const setOpen = next => {
        const val = Boolean(next);
        if (!isControlled) setUncontrolledOpen(val);
        onOpenChange?.(val);
      };
      useEffect(() => {
        if (!open || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
        const onPointerDown = ev => {
          const target = ev.target;
          if (triggerRef.current?.contains?.(target) || contentRef.current?.contains?.(target)) return;
          setOpen(false);
        };
        const onKeyDown = ev => {
          if (ev.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown, true);
        };
      }, [open]);

      const ctxVal = { open, setOpen, close: () => setOpen(false), placement, triggerRef, contentRef };
      if (FloatingCtx) return h(FloatingCtx.Provider, { value: ctxVal }, children);
      const prev = fallbackFloatingState;
      fallbackFloatingState = ctxVal;
      try {
        return h(R?.Fragment || 'div', null, children);
      } finally {
        fallbackFloatingState = prev;
      }
    }

    function FloatingTrigger(props) {
      const { asChild, children, onClick, className, ...rest } = props || {};
      const ctx = readFloating();
      const handleClick = ev => {
        ctx?.setOpen?.(!ctx.open);
        onClick?.(ev);
      };
      const triggerAttrs = {
        'aria-expanded': Boolean(ctx?.open),
        'data-state': ctx?.open ? 'open' : 'closed'
      };
      const childEl = singleChild(children);
      if (asChild && childEl && typeof childEl === 'object' && R?.cloneElement) {
        return R.cloneElement(childEl, {
          ...rest,
          ...triggerAttrs,
          ref: mergeRefs(childEl.ref, ctx?.triggerRef),
          onClick: mergeHandlers(childEl.props?.onClick, handleClick),
          className: cx(childEl.props?.className, className)
        });
      }
      return h('button', {
        ...rest,
        ...triggerAttrs,
        type: 'button',
        ref: ctx?.triggerRef,
        className,
        onClick: handleClick
      }, children);
    }

    function FloatingContent(props) {
      ensureStyles();
      const {
        className,
        style,
        align,
        placement: ownPlacement,
        arrowNavigable,
        keepMounted,
        children,
        ...rest
      } = props || {};
      const ctx = readFloating();
      const isOpen = ctx ? ctx.open : true;
      const [coords, setCoords] = useState(null);
      const effectivePlacement = ownPlacement || (align === 'end' ? 'bottom-end' : align === 'start' ? 'bottom-start' : ctx?.placement || 'bottom-start');

      useEffect(() => {
        if (!isOpen) return;
        const update = () => {
          const rect = ctx?.triggerRef?.current?.getBoundingClientRect?.();
          const box = ctx?.contentRef?.current?.getBoundingClientRect?.();
          const pos = computeFloatingPos(rect, effectivePlacement, box?.width || 240, box?.height || 220);
          if (pos) setCoords(pos);
        };
        update();
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('resize', update);
          window.addEventListener('scroll', update, true);
          return () => {
            window.removeEventListener('resize', update);
            window.removeEventListener('scroll', update, true);
          };
        }
      }, [isOpen, effectivePlacement]);

      if (!isOpen && !keepMounted) return null;
      const handleKeyDown = ev => {
        rest.onKeyDown?.(ev);
        if (!arrowNavigable || !ctx?.contentRef?.current?.querySelectorAll) return;
        if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
        const buttons = [...ctx.contentRef.current.querySelectorAll('button:not(:disabled),[role="menuitem"]:not([aria-disabled="true"])')];
        if (!buttons.length) return;
        ev.preventDefault?.();
        const cur = buttons.indexOf(document.activeElement);
        const next = ev.key === 'ArrowDown' ? (cur + 1) % buttons.length : (cur - 1 + buttons.length) % buttons.length;
        buttons[next]?.focus?.();
      };
      const mergedStyle = {
        ...(coords ? { top: `${coords.top}px`, left: `${coords.left}px` } : {}),
        ...(!isOpen ? { display: 'none' } : {}),
        ...(style || {})
      };
      const panel = h('div', {
        ...rest,
        ref: ctx?.contentRef,
        className: cx('agy-uk-popover', className),
        style: mergedStyle,
        onKeyDown: handleKeyDown
      }, children);
      return canUsePortal() ? globalThis.ReactDOM.createPortal(panel, document.body) : panel;
    }

    function KC(props) {
      const { asChild, children, onClick, ...rest } = props || {};
      const ctx = readFloating();
      const handleClick = ev => {
        onClick?.(ev);
        ctx?.close?.();
      };
      const childEl = singleChild(children);
      if (asChild && childEl && typeof childEl === 'object' && R?.cloneElement) {
        return R.cloneElement(childEl, {
          ...rest,
          onClick: mergeHandlers(childEl.props?.onClick, handleClick)
        });
      }
      return h('span', { ...rest, onClick: handleClick }, children);
    }

    function GC(props) {
      ensureStyles();
      const { icon, secondaryAction, disabled, className, children, onClick, ...rest } = props || {};
      return h('button', {
        ...rest,
        type: 'button',
        role: rest.role || 'menuitem',
        disabled,
        className: cx('agy-uk-menu-item', className),
        onClick
      },
        h('span', { className: 'agy-uk-menu-item-main' },
          icon,
          h('span', { className: 'agy-uk-menu-item-copy' }, children)),
        secondaryAction);
    }

    function nT(props) {
      ensureStyles();
      const {
        selected = false,
        highlighted = false,
        description,
        action,
        disabled = false,
        className,
        children,
        onClick,
        ...rest
      } = props || {};
      const ctx = readFloating();
      return h('button', {
        ...rest,
        type: 'button',
        role: rest.role || 'option',
        'aria-selected': Boolean(selected),
        'data-selected': selected ? 'true' : undefined,
        'data-highlighted': highlighted ? 'true' : undefined,
        disabled,
        className: cx('agy-uk-menu-item', className),
        onClick: ev => {
          onClick?.(ev);
          ctx?.close?.();
        }
      },
        h('span', { className: 'agy-uk-menu-item-copy' },
          h('span', null, children),
          description && h('span', { className: 'agy-uk-menu-item-desc' }, description)),
        action || (selected ? h('span', { className: 'agy-uk-menu-check', 'aria-hidden': 'true' }, '✓') : null));
    }

    return {
      HC: FloatingRoot,
      IC: FloatingTrigger,
      JC: FloatingContent,
      KC,
      GC,
      Uy,
      XP,
      UP,
      TP,
      VP,
      dq,
      k0,
      Sy,
      kT: FloatingRoot,
      lT: FloatingTrigger,
      mT: FloatingContent,
      nT,
      Wz,
      ensureStyles
    };
  };

  globalThis.__agyBuiltinUiKeys = ['HC', 'IC', 'JC', 'KC', 'GC', 'Uy', 'XP', 'UP', 'TP', 'VP', 'dq', 'k0', 'Sy', 'kT', 'lT', 'mT', 'nT', 'Wz'];
})();
