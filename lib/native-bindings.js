(() => {
  const UI_KEYS = ['HC', 'IC', 'JC', 'KC', 'GC', 'Uy', 'XP', 'UP', 'TP', 'VP', 'dq', 'k0', 'Sy', 'kT', 'lT', 'mT', 'nT', 'Wz'];
  const FALLBACK_HU = meta => meta?.sourceTrajectoryStepInfo?.stepIndex ?? meta?.stepIndex;

  function makeDeclarativePredicate(rule) {
    if (!rule || typeof rule !== 'object') return null;
    const includes = Array.isArray(rule.includes) ? rule.includes.filter(x => typeof x === 'string') : [];
    const notIncludes = Array.isArray(rule.notIncludes) ? rule.notIncludes.filter(x => typeof x === 'string') : [];
    const startsWith = typeof rule.startsWith === 'string' ? rule.startsWith : '';
    const displayNames = Array.isArray(rule.displayNames) ? rule.displayNames.filter(x => typeof x === 'string') : [];
    const maxLength = Number.isFinite(rule.maxLength) ? rule.maxLength : 0;
    const minLength = Number.isFinite(rule.minLength) ? rule.minLength : 0;
    const paramStartsWith = typeof rule.paramStartsWith === 'string' ? rule.paramStartsWith : '';
    const paramIncludes = Array.isArray(rule.paramIncludes) ? rule.paramIncludes.filter(x => typeof x === 'string') : [];
    const paramNotIncludes = Array.isArray(rule.paramNotIncludes) ? rule.paramNotIncludes.filter(x => typeof x === 'string') : [];
    if (!includes.length && !startsWith && !displayNames.length && !paramStartsWith && !paramIncludes.length) return null;
    return (s, v) => {
      if (displayNames.length && !displayNames.includes(v?.displayName)) return false;
      if (startsWith && !s.startsWith(startsWith)) return false;
      if (maxLength && s.length >= maxLength) return false;
      if (minLength && s.length < minLength) return false;
      for (const needle of includes) if (!s.includes(needle)) return false;
      for (const banned of notIncludes) if (s.includes(banned)) return false;
      if (paramStartsWith || paramIncludes.length || paramNotIncludes.length) {
        const i = s.indexOf('=>');
        const p = i > 2 && s.startsWith('({') ? s.slice(2, i).trim() : '';
        if (!p.endsWith('})')) return false;
        if (paramStartsWith && !p.startsWith(paramStartsWith)) return false;
        for (const needle of paramIncludes) if (!p.includes(needle)) return false;
        for (const banned of paramNotIncludes) if (p.includes(banned)) return false;
      }
      return true;
    };
  }

  function rulesForKey(customRules, key) {
    const raw = customRules && typeof customRules === 'object' ? customRules[key] : null;
    if (!raw) return [];
    const list = Array.isArray(raw) ? raw : [raw];
    return list.map(makeDeclarativePredicate).filter(Boolean);
  }

  globalThis.__agyResolveNativeBindings = function (declaredNames = [], options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const customRules = opts.compatRules?.bindings || globalThis.__agyCompatRules?.bindings || null;
    const builtinUi = typeof globalThis.__agyCreateBuiltinUiKit === 'function'
      ? globalThis.__agyCreateBuiltinUiKit(globalThis.React)
      : null;
    const preferBuiltinUi = Boolean(builtinUi && opts.preferBuiltinUi === true);

    const entries = Object.entries(Object.getOwnPropertyDescriptors(globalThis))
      .filter(([, d]) => 'value' in d)
      .map(([name, d]) => ({ name, value: d.value }));
    const seen = new Set(entries.map(e => e.name));
    for (const name of declaredNames) {
      if (/^[A-Za-z_$][\w$]*$/.test(name) && !seen.has(name)) {
        try { entries.push({ name, value: (0, eval)(name) }); seen.add(name); } catch {}
      }
    }
    const callable = value => {
      try {
        for (let i = 0; i < 3 && value && typeof value !== 'function'; i++) {
          if (value.$$typeof === Symbol.for('react.forward_ref')) value = value.render;
          else if (value.$$typeof === Symbol.for('react.memo')) value = value.type;
          else return null;
        }
        return typeof value === 'function' ? value : null;
      } catch { return null; }
    };
    const body = value => {
      const fn = callable(value);
      return fn ? Function.prototype.toString.call(fn) : '';
    };
    const functions = entries
      .filter(e => e.name !== '__agyResolveNativeBindings' && e.name !== '__agyCreateBuiltinUiKit')
      .map(e => ({ ...e, callable: callable(e.value), source: body(e.value) }))
      .filter(e => e.source);

    const names = {};
    const bindings = { B: globalThis.React };
    const missing = [];
    const uiMissing = [];
    const uiNativeMatched = [];
    const uiBuiltinUsed = [];

    const matchWithRules = (key, defaultTest) => {
      const extraTests = rulesForKey(customRules, key);
      const tests = extraTests.length ? [...extraTests, defaultTest] : [defaultTest];
      let lastNames = [];
      for (const test of tests) {
        if (typeof test !== 'function') continue;
        const matches = functions.filter(e => test(e.source, e.value));
        const unique = [...new Map(matches.map(e => [e.callable, e])).values()];
        if (unique.length === 1) return { hit: unique[0], candidates: [unique[0].name] };
        lastNames = unique.map(e => e.name);
      }
      return { hit: null, candidates: lastNames };
    };

    const findUi = (key, test) => {
      if (preferBuiltinUi && builtinUi?.[key]) {
        names[key] = `builtin:${key}`;
        bindings[key] = builtinUi[key];
        uiBuiltinUsed.push(key);
        return;
      }
      const { hit, candidates } = matchWithRules(key, test);
      if (hit) {
        names[key] = hit.name;
        bindings[key] = hit.value;
        uiNativeMatched.push(key);
        return;
      }
      if (builtinUi?.[key]) {
        names[key] = `builtin-fallback:${key}`;
        bindings[key] = builtinUi[key];
        uiBuiltinUsed.push(key);
        uiMissing.push(`${key} (${candidates.join(',') || 'missing'})`);
        return;
      }
      missing.push(`${key} (${candidates.join(',') || 'missing'})`);
    };

    const findCore = (key, test, { fallback = null, fallbackName = '' } = {}) => {
      const { hit, candidates } = matchWithRules(key, test);
      if (hit) {
        names[key] = hit.name;
        bindings[key] = hit.value;
        return true;
      }
      if (fallback !== null) {
        names[key] = fallbackName || `builtin:${key}`;
        bindings[key] = fallback;
        return false;
      }
      missing.push(`${key} (${candidates.join(',') || 'missing'})`);
      return false;
    };

    const findOptional = (key, test) => {
      const { hit } = matchWithRules(key, test);
      if (hit) {
        names[key] = hit.name;
        bindings[key] = hit.value;
        return true;
      }
      return false;
    };

    // --- UI Primitives (decoupled via lib/native-ui-kit.js; never block startup) ---
    findUi('HC', s => s.includes('defaultOpen:') && s.includes('matchTriggerWidth:') && s.includes('disableMobileSheet:'));
    findUi('IC', s => s.includes('startDragTracking:') && s.includes('popover-trigger-element') && s.includes('asChild:'));
    findUi('JC', s => s.includes('arrowNavigable:') && s.includes('matchTriggerWidth:') && (s.includes('scrollContainerClassName:') || s.includes('collisionAvoidance:') || s.includes('contentRef.current=')));
    findUi('KC', s => s.includes('asChild:') && s.includes('isMobile:') && s.includes('setIsOpen:') && !s.includes('openOnMouseDown:') && s.length < 900);
    findUi('GC', s => s.includes('tooltipPlace:') && s.includes('secondaryAction:') && s.includes('main-row-trigger'));
    findUi('Uy', s => s.includes('paddingClassName:') && s.includes('computedAriaLabel:') && s.includes('asChild:'));
    findUi('XP', s => s.includes('onCheckedChange:') && s.includes('aria-describedby') && s.includes('role:"switch"'));
    findUi('UP', s => {
      const i = s.indexOf('=>'), p = i > 2 && s.startsWith('({') ? s.slice(2, i).trim() : '';
      return p.startsWith('label:') && p.endsWith('})') && p.includes('rightElement:') && p.includes('extraContent:') && p.includes('descriptionId:') && !p.includes('options:');
    });
    findUi('TP', s => s.includes('agy-card bg-transparent rounded-xl border border-border overflow-hidden divide-y divide-border') && s.length < 400);
    findUi('VP', s => s.includes('headerRight:') && s.includes('defaultCollapsed:') && s.includes('forceExpanded:'));
    findUi('dq', s => s.startsWith('({name:') && s.includes('google-symbols') && s.includes('Icon'));
    findUi('k0', s => s.startsWith('({trigger:') && s.includes('triggerVisible:') && s.includes('onCollapseComplete:') && s.includes('defaultExpanded:'));
    findUi('Sy', (s, v) => v.displayName === 'CompactTooltipBaseUi' || v.displayName === 'CompactTooltip');
    findUi('kT', s => s.includes('ownsHighlight:') && s.includes('onHighlightExit:') && s.includes('onSearchQueryChange:'));
    findUi('lT', s => s.includes('asChild:') && s.includes('openOnHover:') && s.includes('closeDelay:') && s.includes('"data-no-drag"') && s.length < 1000);
    findUi('mT', s => s.includes('collisionBoundary:') && s.includes('pad:') && s.includes('alignOffset:') && s.includes('keepMounted:'));
    findUi('nT', s => s.includes('highlighted:') && s.includes('selected:') && s.includes('action:') && s.includes('description:') && s.includes('managedHighlight:'));
    findUi('Wz', s => s.startsWith('({children:') && s.includes('closeButtonPosition:') && s.includes('scrollToBottomOnOpen:'));

    // --- Runtime & Host Hooks (capability-layered) ---
    const toastHit = matchWithRules('um', s => s.includes('showNotification') && s.includes('plainTextFallback:') && s.includes('autoDismissMs:') && s.includes('primaryActionLabel:')).hit;
    if (toastHit) {
      bindings.um = toastHit.value;
      names.um = toastHit.name;
    }
    // 2.39+: the hook needs its dispatch argument and returns undefined without it; use the app's own no-argument wrapper.
    if (names.um) {
      const ret = `return ${names.um}(`;
      const wrapper = functions.find(e => e.source.length < 200 && /^(?:\(\)\s*=>|function\s*[\w$]*\s*\(\s*\))/.test(e.source) && e.source.includes(ret));
      if (wrapper) { bindings.um = wrapper.value; names.um = wrapper.name; }
    }

    findCore('HU', s => s.includes('sourceTrajectoryStepInfo?.stepIndex') && s.length < 150, {
      fallback: FALLBACK_HU,
      fallbackName: 'builtin:HU'
    });
    const hasResolve = findCore('resolve', s => s.includes('lookupCustomModelInfo') && s.includes('customModelInfoOverride') && /checkpointConfig\s*=\s*void 0/.test(s) && s.length < 900);
    const hasSegment = findCore('segment', s => s.includes('getStepRendererConfig:') && s.includes('hasBeenCollapsed:') && s.includes('leadingSteps:'));
    const hasMenu = findCore('menu', s => /^function\s+[\w$]+\(\w+,\{onRenameClick:/.test(s) && s.includes('onRestoreClick:') && s.includes('onCreateGroup:'));

    const schemas = entries.filter(e => { try { return e.value && typeof e.value === 'object' && Object.getOwnPropertyDescriptor(e.value, 'CascadeConfigSchema')?.value; } catch { return false; } });
    const hasI = schemas.length === 1;
    if (hasI) { bindings.I = schemas[0].value; names.I = schemas[0].name; }
    else missing.push('protobuf schemas');

    const commonSchemas = entries.filter(e => { try { return e.value && typeof e.value === 'object' && Object.getOwnPropertyDescriptor(e.value, 'ContextScopeItemSchema')?.value && Object.getOwnPropertyDescriptor(e.value, 'MediaSchema')?.value; } catch { return false; } });
    if (commonSchemas.length === 1) { bindings.commonSchemas = commonSchemas[0].value; names.commonSchemas = commonSchemas[0].name; }

    const annSchemas = entries.filter(e => { try { return e.value && typeof e.value === 'object' && Object.getOwnPropertyDescriptor(e.value, 'ConversationAnnotationsSchema')?.value; } catch { return false; } });
    if (annSchemas.length === 1) { bindings.YF = annSchemas[0].value; names.YF = annSchemas[0].name; }

    findOptional('sidebarItems', s => s.includes('onlyShowFirstFewConvos') && s.includes('show-more-') && (s.includes('type:"show-more"') || s.includes('See all (')));
    findOptional('pinnedProjectsHook', s => s.includes('"pinnedProjectIds"'));
    if (names.pinnedProjectsHook) {
      findOptional('togglePinProjectHook', s => s.includes(`${names.pinnedProjectsHook}()`) && s.includes('.includes(') && s.includes('.filter(') && s.length < 450);
    }
    findOptional('sidebarData', s => s.includes('visibleConversationGroupSectionIds:') && s.includes('pinnedWorkspaces:') && !s.includes('customHeaderRenderer'));
    findOptional('projectHeader', s => s.includes('archive-project-success') && s.includes('delete-project-success') && (s.includes('Project options') || s.includes('onArchiveClick:')));
    findOptional('MUa', s => s.includes('ContextScopeItemSchema') && s.includes('absoluteUri:') && !s.includes('switch(') && s.length < 220 && /^\s*function\s+[\w$]+\(\w+,\w+\)\{[\w$]+\(\w+,/.test(s));
    findOptional('Shd', s => s.includes('ContextScopeItemSchema') && /scopeItem:\{case:[A-Za-z_$]/.test(s) && s.includes('absoluteUri:') && !s.includes('switch(') && s.length < 200);
    findOptional('Gy', s => s.includes('.isCollapsed()') && s.includes('.insertNodes(') && s.includes('discrete:!0') && s.length < 300);
    findOptional('composerMediaHandler', s => s.includes('handleMediaFiles:') && s.includes('handleMediaPaste:') && s.includes('webkitGetAsEntry'));
    findOptional('composerMediaStrip', s => s.includes('input-attachment-open') && s.includes('input-attachment-remove') && s.includes('selectedMedia:'));
    findOptional('userStep', s => s.includes('user-message-media-scroll') && s.includes('user-message-bubble') && s.includes('user-message-content') && s.includes('queuedMessageDecoratorsProps:'));
    findOptional('userMediaList', s => s.includes('retargetStagedUpload') && s.includes('pdfViewer') && s.includes('resolveUrl') && s.includes('nowrap:'));
    findOptional('userMessageItems', s => s.includes('context-scope-mention') && s.includes('data-quotable-inline') && s.includes('renderLists:'));
    findOptional('contextScopePill', s => s.includes('wrapInline:') && s.includes('dynamicContext') && s.length < 220);
    findOptional('mediaLightbox', s => s.includes('originalFilePath:') && s.includes('onMediaError:') && s.includes('onPrevious:') && s.includes('onNext:') && s.includes('avatarSpacer'));
    findOptional('readMediaHook', s => s.includes('image/svg+xml') && s.includes('blobUrl:') && s.includes('retrigger:') && s.length < 1800);
    findOptional('stepHandlerHook', s => s.includes('CortexStepHandlerProvider') && s.length < 250);
    findOptional('protoToJson', s => s.includes('prettySpaces??0') && s.includes('JSON.stringify(') && s.length < 150);
    findOptional('createProjectFactory', s => s.includes('projectResources:{resources:') && s.includes('isWorkspaceOnly:') && s.includes('AgentSettingPolicy') && s.length < 600);

    for (const entry of entries) {
      try {
        const tn = entry.value && typeof entry.value === 'object' && typeof entry.value.typeName === 'string' ? entry.value.typeName : '';
        if (tn === 'exa.project_pb.Project' && !bindings.projectSchema) { bindings.projectSchema = entry.value; names.projectSchema = entry.name; }
        else if (tn === 'exa.project_pb.Resource' && !bindings.projectResourceSchema) { bindings.projectResourceSchema = entry.value; names.projectResourceSchema = entry.name; }
      } catch {}
    }

    const clone = bindings.resolve && body(bindings.resolve).match(/=\s*([\w$]+)\(\s*[\w$]+\.CascadeConfigSchema\s*,/);
    const cloneValue = clone && entries.find(e => e.name === clone[1])?.value;
    if (typeof cloneValue === 'function') { bindings.tc = cloneValue; names.tc = clone[1]; }
    else missing.push('protobuf clone');

    const hasWb = findCore('Wb', s => /\.\$typeName\s*=/.test(s) && s.includes('.members') && s.includes('oneof') && s.includes('Object.create'));

    if (typeof globalThis.createFileRoute === 'function') {
      bindings.VD = optionsArg => globalThis.createFileRoute('/powertools')(optionsArg);
      names.VD = 'createFileRoute';
    } else {
      bindings.VD = null;
      missing.push('route factory');
    }

    // Only used to restore an edited draft after a failed send; never blocks startup.
    findOptional('IJ', s => s.includes('._dirtyElements') && s.includes('._dirtyLeaves') && s.includes('._parsed=!0') && s.includes('JSON.parse'));
    findOptional('LN', s => s.includes('JSON.stringify') && s.includes('version:1') && (s.includes('contextScope') && s.includes('chunk.case') || s.includes('singleParagraph') && s.includes('type:"root"')));

    const coreAnchorsMatched = [hasResolve, hasI, hasWb, hasSegment, hasMenu].filter(Boolean).length;
    const hardBlocked = coreAnchorsMatched === 0 || (opts.strict === true && missing.length > 0);
    if (hardBlocked) {
      throw Error('Antigravity compatibility: ' + (missing.length ? missing.join('; ') : 'no core runtime anchors matched'));
    }

    const caps = {
      requestPipeline: Boolean(bindings.resolve && bindings.I && bindings.tc && bindings.Wb),
      stepRenderer: Boolean(bindings.segment),
      conversationMenu: Boolean(bindings.menu),
      nativeRoute: Boolean(bindings.VD),
      toast: Boolean(bindings.um),
      draftRestore: Boolean(bindings.IJ && bindings.LN),
      sidebar: Boolean(bindings.sidebarItems || bindings.sidebarData || bindings.projectHeader),
      composerMedia: Boolean(bindings.composerMediaHandler || bindings.composerMediaStrip),
      messageMedia: Boolean(bindings.userStep || bindings.userMediaList || bindings.mediaLightbox),
      projectFactory: Boolean(bindings.createProjectFactory && bindings.projectSchema),
      annotations: Boolean(bindings.YF || bindings.commonSchemas)
    };
    const coreCapabilityKeys = ['requestPipeline', 'stepRenderer', 'conversationMenu', 'nativeRoute'];
    const degraded = coreCapabilityKeys.filter(k => !caps[k]);
    const uiSource = preferBuiltinUi
      ? 'builtin'
      : uiBuiltinUsed.length === 0 ? 'native' : uiNativeMatched.length === 0 ? 'builtin' : 'mixed';
    const capabilities = {
      uiSource,
      uiKeys: UI_KEYS,
      core: caps,
      missing: [...missing],
      uiMissing: [...uiMissing],
      degraded,
      healthy: degraded.length === 0
    };

    bindings.names = {
      resolve: names.resolve,
      segment: names.segment,
      menu: names.menu,
      sidebarItems: names.sidebarItems,
      sidebarData: names.sidebarData,
      projectHeader: names.projectHeader,
      pinnedProjectsHook: names.pinnedProjectsHook,
      togglePinProjectHook: names.togglePinProjectHook,
      composerMediaHandler: names.composerMediaHandler,
      composerMediaStrip: names.composerMediaStrip,
      userStep: names.userStep,
      userMediaList: names.userMediaList,
      userMessageItems: names.userMessageItems,
      contextScopePill: names.contextScopePill,
      mediaLightbox: names.mediaLightbox,
      readMediaHook: names.readMediaHook,
      stepHandlerHook: names.stepHandlerHook,
      protoToJson: names.protoToJson,
      commonSchemas: names.commonSchemas
    };
    bindings.capabilities = capabilities;
    return { bindings, names, capabilities };
  };
})();
