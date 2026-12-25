import test from 'node:test';
import assert from 'node:assert/strict';
import { formatProbeReport, probeBundleSource, probeLiveAntigravity } from '../lib/compat-probe.mjs';

const HEALTHY_BUNDLE = `(function(){'use strict';
var l0={background:"#FFFFFF",foreground:"#0A0A0C",primary:"#2F75C3"},d0={background:"#070708",foreground:"#FFFFFF",primary:"#2F71E3"};
function s(a,b,c="cmi"){return a.map((d,f)=>{f=d.id||\`\${c}-\${f}\`;d.onClick&&b.set(f,d.onClick);var g={id:f,label:d.nativeLabel??d.label,type:"normal"};return g})}
function t(h,k,u,l,b){var p=V_(l,K_[l])?Rad(b,l):b??{};hbd(h,k,u,p);}
var x={className:"text-muted-foreground truncate min-w-0"},y={z:1,dataTestId:"worked-for-collapsible",defaultExpanded:!1,isActive:a};
async function lc(a,b,c,d){let h={};h.signal=AbortSignal.timeout(d);let k=await c(a,h);if(!k.ok)return console.warn(\`[i18n] Failed to fetch catalog for locale \${b}\`),null;}
var O={CascadeConfigSchema:{}};
function cd(s,v){return v}
function wsd(checkpointConfig=void 0){var x=cd(O.CascadeConfigSchema,checkpointConfig);return{lookupCustomModelInfo:1,customModelInfoOverride:1,x}}
function mCd(){return{getStepRendererConfig:1,hasBeenCollapsed:1,leadingSteps:1}}
function ATd(a,{onRenameClick:b,onRestoreClick:c,onCreateGroup:d}){return[a,b,c,d]}
function Ac(){var o=Object.create(null);o.$typeName=1;return[o.members,'oneof']}
}).call(this);`;

test('probeBundleSource reports pass on a complete Antigravity bundle and highlights 18 decoupled UI primitives', () => {
  const report = probeBundleSource(HEALTHY_BUNDLE, { sourceLabel: 'fixture/main.js' });
  assert.equal(report.ok, true);
  assert.equal(report.status, 'pass');
  assert.equal(report.bindings.uiDecoupledCount, 18);
  assert.deepEqual(report.missingCore, []);
  assert.equal(report.patches.iifeUnwrapped, true);
  assert.equal(report.patches.darkPresetPatched, true);
  assert.equal(report.patches.menuPatched, true);
  assert.equal(report.patches.i18nTimeoutPatched, true);
  const text = formatProbeReport(report);
  assert.match(text, /\[agy-max check:compat\] PASS/);
  assert.match(text, /18\/18 decoupled/);
});

test('probeBundleSource detects degraded hooks and resolves them via compatRules overlay', () => {
  const mutated = HEALTHY_BUNDLE.replace('onCreateGroup:', 'onCreateGroupV250:');
  const before = probeBundleSource(mutated);
  assert.equal(before.status, 'degraded');
  assert.deepEqual(before.missingCore, ['menu']);

  const after = probeBundleSource(mutated, {
    compatRules: {
      bindings: { menu: { includes: ['onRenameClick:', 'onRestoreClick:', 'onCreateGroupV250:'] } }
    }
  });
  assert.equal(after.status, 'pass');
  assert.deepEqual(after.missingCore, []);
  assert.equal(after.bindings.core.find(x => x.key === 'menu').via, 'compat-rule');
});

test('probeLiveAntigravity reads bundle and live window state via injected CDP hooks', async () => {
  const report = await probeLiveAntigravity({
    origin: 'http://127.0.0.1:50786',
    fetchBundle: async () => ({ status: 200, source: HEALTHY_BUNDLE })
  });
  assert.equal(report.ok, true);
  assert.equal(report.origin, 'http://127.0.0.1:50786');
});
