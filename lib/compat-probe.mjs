import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { patchWorkbenchScript } from './workbench-resource.mjs';
import { declaredNativeNames, readLocalBundle } from './native-cache.mjs';
import { devToolsPortFile } from './paths.mjs';
import { connectCdp, fetchCdpTargets } from './native-host.mjs';

// Mirrors native-bindings.js non-UI signature probes for fast offline static inspection of /main.js.
const CORE_PROBES = [
  { key: 'resolve', capability: 'requestPipeline', desc: 'Request config resolver', markers: ['lookupCustomModelInfo', 'customModelInfoOverride'] },
  { key: 'segment', capability: 'stepRenderer', desc: 'Step segment renderer', markers: ['getStepRendererConfig:', 'hasBeenCollapsed:', 'leadingSteps:'] },
  { key: 'menu', capability: 'conversationMenu', desc: 'Conversation context menu', markers: ['onRenameClick:', 'onRestoreClick:', 'onCreateGroup:'] },
  { key: 'I', capability: 'requestPipeline', desc: 'Cascade protobuf schemas', markers: ['CascadeConfigSchema'] },
  { key: 'Wb', capability: 'requestPipeline', desc: 'Protobuf message factory', markers: ['.$typeName', '.members', 'oneof', 'Object.create'] },
  { key: 'tc', capability: 'requestPipeline', desc: 'Protobuf clone helper', regex: /=\s*[\w$]+\(\s*[\w$]+\.CascadeConfigSchema\s*,/ }
];

const OPTIONAL_PROBES = [
  { key: 'um', capability: 'toast', desc: 'Native toast hook', markers: ['showNotification', 'plainTextFallback:', 'autoDismissMs:'] },
  { key: 'HU', capability: 'stepIndex', desc: 'Step index reader (has builtin fallback)', markers: ['sourceTrajectoryStepInfo?.stepIndex'] },
  { key: 'commonSchemas', capability: 'annotations', desc: 'Common protobuf schemas', markers: ['ContextScopeItemSchema', 'MediaSchema'] },
  { key: 'YF', capability: 'annotations', desc: 'Conversation annotations schema', markers: ['ConversationAnnotationsSchema'] },
  { key: 'IJ', capability: 'draftRestore', desc: 'Lexical state parser (draft restore)', markers: ['._dirtyElements', '._dirtyLeaves', '._parsed=!0'] },
  { key: 'LN', capability: 'draftRestore', desc: 'Draft serializer', markers: ['version:1', 'singleParagraph'] },
  { key: 'sidebarItems', capability: 'sidebar', desc: 'Sidebar list items builder', markers: ['onlyShowFirstFewConvos', 'show-more-'] },
  { key: 'sidebarData', capability: 'sidebar', desc: 'Sidebar data hook', markers: ['visibleConversationGroupSectionIds:', 'pinnedWorkspaces:'] },
  { key: 'projectHeader', capability: 'sidebar', desc: 'Project header menu', markers: ['archive-project-success', 'delete-project-success'] },
  { key: 'pinnedProjectsHook', capability: 'sidebar', desc: 'Pinned projects hook', markers: ['"pinnedProjectIds"'] },
  { key: 'composerMediaHandler', capability: 'composerMedia', desc: 'Composer media paste/drop handler', markers: ['handleMediaFiles:', 'handleMediaPaste:', 'webkitGetAsEntry'] },
  { key: 'composerMediaStrip', capability: 'composerMedia', desc: 'Composer attachment strip', markers: ['input-attachment-open', 'input-attachment-remove', 'selectedMedia:'] },
  { key: 'userStep', capability: 'messageMedia', desc: 'User message bubble renderer', markers: ['user-message-media-scroll', 'user-message-bubble', 'queuedMessageDecoratorsProps:'] },
  { key: 'userMediaList', capability: 'messageMedia', desc: 'User message media list', markers: ['retargetStagedUpload', 'pdfViewer', 'resolveUrl'] },
  { key: 'userMessageItems', capability: 'messageMedia', desc: 'User message inline items', markers: ['context-scope-mention', 'data-quotable-inline', 'renderLists:'] },
  { key: 'contextScopePill', capability: 'messageMedia', desc: 'Context scope pill', markers: ['wrapInline:', 'dynamicContext'] },
  { key: 'mediaLightbox', capability: 'messageMedia', desc: 'Native image lightbox', markers: ['originalFilePath:', 'onMediaError:', 'onPrevious:', 'onNext:', 'avatarSpacer'] },
  { key: 'readMediaHook', capability: 'messageMedia', desc: 'Media blob reader hook', markers: ['image/svg+xml', 'blobUrl:', 'retrigger:'] },
  { key: 'stepHandlerHook', capability: 'annotations', desc: 'Cortex step handler provider', markers: ['CortexStepHandlerProvider'] },
  { key: 'protoToJson', capability: 'annotations', desc: 'Protobuf JSON serializer', markers: ['prettySpaces??0', 'JSON.stringify('] },
  { key: 'createProjectFactory', capability: 'projectFactory', desc: 'Project creation factory', markers: ['projectResources:{resources:', 'isWorkspaceOnly:', 'AgentSettingPolicy'] },
  { key: 'projectSchema', capability: 'projectFactory', desc: 'Project protobuf schema', markers: ['exa.project_pb.Project'] },
  { key: 'projectResourceSchema', capability: 'projectFactory', desc: 'Project resource protobuf schema', markers: ['exa.project_pb.Resource'] }
];

const UI_DECOUPLED_COUNT = 18;

function checkRuleOnSource(source, rule) {
  if (!rule || typeof rule !== 'object') return false;
  const includes = Array.isArray(rule.includes) ? rule.includes.filter(x => typeof x === 'string') : [];
  if (!includes.length) return false;
  return includes.every(needle => source.includes(needle));
}

function evaluateProbe(source, probe, customBindings) {
  const customRaw = customBindings && typeof customBindings === 'object' ? customBindings[probe.key] : null;
  const customList = Array.isArray(customRaw) ? customRaw : customRaw ? [customRaw] : [];
  const customHit = customList.some(rule => checkRuleOnSource(source, rule));
  let builtinHit = false;
  if (probe.regex) {
    builtinHit = probe.regex.test(source);
  } else if (Array.isArray(probe.markers)) {
    builtinHit = probe.markers.every(m => source.includes(m));
  }
  const matched = customHit || builtinHit;
  const missingMarkers = !matched && Array.isArray(probe.markers)
    ? probe.markers.filter(m => !source.includes(m))
    : [];
  return {
    key: probe.key,
    capability: probe.capability,
    desc: probe.desc,
    matched,
    via: customHit ? 'compat-rule' : builtinHit ? 'builtin' : 'none',
    missingMarkers
  };
}

export function probeBundleSource(source, { compatRules = null, sourceLabel = 'bundle' } = {}) {
  const started = performance.now();
  const text = typeof source === 'string' ? source : '';
  const patchResult = patchWorkbenchScript(text);
  const patches = {
    iifeUnwrapped: Boolean(patchResult.iifeUnwrapped),
    darkPresetPatched: Boolean(patchResult.darkPresetPatched),
    menuPatched: Boolean(patchResult.menuPatched),
    liveSummaryPatched: Boolean(patchResult.liveSummaryPatched),
    i18nTimeoutPatched: Boolean(patchResult.i18nTimeoutPatched)
  };
  const customBindings = compatRules?.bindings || null;
  const core = CORE_PROBES.map(p => evaluateProbe(text, p, customBindings));
  const optional = OPTIONAL_PROBES.map(p => evaluateProbe(text, p, customBindings));
  const missingCore = core.filter(r => !r.matched);
  const missingOptional = optional.filter(r => !r.matched);
  const declaredCount = text ? declaredNativeNames(text).length : 0;
  const status = missingCore.length === CORE_PROBES.length
    ? 'broken'
    : missingCore.length > 0
      ? 'degraded'
      : 'pass';

  return {
    ok: status === 'pass',
    status,
    sourceLabel,
    bundleBytes: Buffer.byteLength(text, 'utf8'),
    declaredSymbols: declaredCount,
    durationMs: Math.round(performance.now() - started),
    patches,
    bindings: {
      uiDecoupledCount: UI_DECOUPLED_COUNT,
      core,
      optional
    },
    missingCore: missingCore.map(r => r.key),
    missingOptional: missingOptional.map(r => r.key),
    summary: {
      coreMatched: core.length - missingCore.length,
      coreTotal: core.length,
      optionalMatched: optional.length - missingOptional.length,
      optionalTotal: optional.length,
      patchesMatched: Object.values(patches).filter(Boolean).length,
      patchesTotal: Object.keys(patches).length
    }
  };
}

function readDevToolsPort(portFile) {
  try {
    const raw = readFileSync(portFile, 'utf8').trim();
    const [portStr = ''] = raw.split(/\r?\n/);
    const port = Number(portStr.trim());
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : 0;
  } catch {
    return 0;
  }
}

export async function probeLiveAntigravity({
  portFile = devToolsPortFile(),
  origin = '',
  compatRules = null,
  fetchTargets = fetchCdpTargets,
  fetchBundle = readLocalBundle,
  connect = connectCdp
} = {}) {
  let targetOrigin = origin;
  let liveWindow = null;
  let port = 0;

  if (!targetOrigin) {
    port = readDevToolsPort(portFile);
    if (!port) {
      throw new Error(`未发现运行中的 Antigravity DevTools 端口 (${portFile})；请先打开 Antigravity，或用 --bundle <main.js路径> 离线体检。`);
    }
    const targets = await fetchTargets('127.0.0.1', port);
    const page = (Array.isArray(targets) ? targets : []).find(t => {
      if (t?.type !== 'page' || typeof t.url !== 'string') return false;
      try {
        const u = new URL(t.url);
        return (u.protocol === 'http:' || u.protocol === 'https:')
          && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
      } catch {
        return false;
      }
    });
    if (!page) {
      throw new Error(`端口 ${port} 上未找到本机 Antigravity 窗口目标，可用 --bundle 或 --url 手动指定。`);
    }
    targetOrigin = new URL(page.url).origin;

    if (page.webSocketDebuggerUrl) {
      try {
        const cdp = await connect(page.webSocketDebuggerUrl);
        try {
          const evalRes = await cdp.send('Runtime.evaluate', {
            expression: `({clientVersion:navigator.userAgent.match(/Antigravity\\/([0-9.]+)/)?.[1]||'',unwrapped:Boolean(globalThis.__agyWorkbenchUnwrapped),projectSchemas:['projectSchema','projectResourceSchema'].filter(k=>Boolean(globalThis.__agyNativeBindings?.[k])),compatError:globalThis.__agyCompatibilityError||'',capabilities:globalThis.__agyNativeCapabilities||null,faults:globalThis.__agyModuleBus?.faults?.()||{},maxVersion:globalThis.__agyPowertools?.version||''})`,
            returnByValue: true
          });
          liveWindow = evalRes?.result?.value || null;
        } finally {
          cdp.socket?.close?.();
        }
      } catch {
        liveWindow = null;
      }
    }
  }

  const res = await fetchBundle(targetOrigin);
  if (res?.status !== 200 || typeof res.source !== 'string') {
    throw new Error(`从 ${targetOrigin}/main.js 读取脚本失败 (HTTP ${res?.status ?? 'unknown'})`);
  }
  const report = probeBundleSource(res.source, { compatRules, sourceLabel: `${targetOrigin}/main.js` });
  // The compiler may encode protobuf names. Confirm these two actual objects in
  // the connected renderer only. Offline probes continue to report missing markers.
  for (const item of report.bindings.optional) {
    if (!item.matched && ['projectSchema', 'projectResourceSchema'].includes(item.key)
        && liveWindow?.projectSchemas?.includes(item.key) && liveWindow.unwrapped && !liveWindow.compatError) {
      item.matched = true;
      item.via = 'live-binding';
      report.summary.optionalMatched++;
      report.missingOptional = report.missingOptional.filter(key => key !== item.key);
    }
  }
  return {
    ...report,
    origin: targetOrigin,
    port,
    liveWindow
  };
}

export function formatProbeReport(report) {
  const lines = [];
  const badge = report.status === 'pass' ? 'PASS' : report.status === 'degraded' ? 'DEGRADED' : 'BROKEN';
  lines.push(`[agy-max check:compat] ${badge} (${report.durationMs}ms)`);
  lines.push(`Source: ${report.sourceLabel} (${Math.round((report.bundleBytes || 0) / 1024)} KB, ${report.declaredSymbols || 0} symbols)`);
  if (report.liveWindow) {
    const lw = report.liveWindow;
    lines.push(`Live Window: Antigravity ${lw.clientVersion || 'unknown'} | Max ${lw.maxVersion || 'not-mounted'} | unwrapped=${lw.unwrapped}`);
    if (lw.compatError) lines.push(`Live Compat Error: ${lw.compatError}`);
    const faultIds = Object.keys(lw.faults || {});
    if (faultIds.length) lines.push(`Live Plugin Faults: ${faultIds.join(', ')}`);
  }
  lines.push(`UI Primitives: ${report.bindings.uiDecoupledCount}/${report.bindings.uiDecoupledCount} decoupled (builtin native-ui-kit)`);
  lines.push(`Patches: ${report.summary.patchesMatched}/${report.summary.patchesTotal}`);
  for (const [k, ok] of Object.entries(report.patches)) {
    lines.push(`  [${ok ? 'OK' : 'MISS'}] ${k}`);
  }
  lines.push(`Core Runtime Hooks: ${report.summary.coreMatched}/${report.summary.coreTotal}`);
  for (const item of report.bindings.core) {
    const extra = !item.matched && item.missingMarkers.length ? ` (missing: ${item.missingMarkers.join(', ')})` : item.via === 'compat-rule' ? ' [via compat-rule]' : '';
    lines.push(`  [${item.matched ? 'OK' : 'MISS'}] ${item.key} (${item.capability}) - ${item.desc}${extra}`);
  }
  lines.push(`Optional Hooks: ${report.summary.optionalMatched}/${report.summary.optionalTotal}`);
  for (const item of report.bindings.optional.filter(r => r.via === 'live-binding')) {
    lines.push('  [LIVE] ' + item.key + ' (renderer binding, static marker absent)');
  }
  if (report.missingOptional.length) {
    for (const item of report.bindings.optional.filter(r => !r.matched)) {
      const extra = item.missingMarkers.length ? ` (missing: ${item.missingMarkers.join(', ')})` : '';
      lines.push(`  [WARN] ${item.key} (${item.capability}) - ${item.desc}${extra}`);
    }
  } else {
    lines.push('  All optional hooks matched.');
  }
  return lines.join('\n');
}
