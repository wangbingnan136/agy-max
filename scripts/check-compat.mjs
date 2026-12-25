#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatProbeReport, probeBundleSource, probeLiveAntigravity } from '../lib/compat-probe.mjs';
import { createCompatRulesStore } from '../lib/compat-rules.mjs';

function parseArgs(argv) {
  const args = { bundle: '', url: '', rules: '', portFile: '', json: false, strict: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--bundle' && argv[i + 1]) args.bundle = argv[++i];
    else if (tok === '--url' && argv[i + 1]) args.url = argv[++i];
    else if (tok === '--rules' && argv[i + 1]) args.rules = argv[++i];
    else if (tok === '--port-file' && argv[i + 1]) args.portFile = argv[++i];
    else if (tok === '--json') args.json = true;
    else if (tok === '--strict') args.strict = true;
    else if (tok === '-h' || tok === '--help') args.help = true;
  }
  return args;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log([
    'Usage: npm run check:compat -- [options]',
    '  --bundle <path>     Offline check against a local Antigravity /main.js file',
    '  --url <origin>      Fetch /main.js from a local Antigravity origin (e.g. http://127.0.0.1:50786)',
    '  --rules <path>      Overlay a compat-rules.json file during the probe',
    '  --port-file <path>  Override DevToolsActivePort file path',
    '  --json              Output machine-readable JSON',
    '  --strict            Exit non-zero if any optional hook is missing too'
  ].join('\n'));
  process.exit(0);
}

let compatRules = null;
if (opts.rules) {
  compatRules = JSON.parse(readFileSync(resolve(opts.rules), 'utf8'));
} else {
  const stored = createCompatRulesStore().read();
  if (stored?.version) compatRules = stored;
}

try {
  const report = opts.bundle
    ? probeBundleSource(readFileSync(resolve(opts.bundle), 'utf8'), { compatRules, sourceLabel: resolve(opts.bundle) })
    : await probeLiveAntigravity({ origin: opts.url, portFile: opts.portFile || undefined, compatRules });

  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else console.log(formatProbeReport(report));

  const failed = !report.ok || (opts.strict && report.missingOptional.length > 0);
  process.exit(failed ? 1 : 0);
} catch (error) {
  if (opts.json) console.log(JSON.stringify({ ok: false, status: 'error', error: error?.message || String(error) }, null, 2));
  else console.error(`[agy-max check:compat] ERROR: ${error?.message || String(error)}`);
  process.exit(2);
}
