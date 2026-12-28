// Nothing that is not live is shown (owner rule), checked for the three gated features of the 2026-12-28 round-8 audit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p: string) => readFileSync(p, 'utf8');

// content_publish_meta: no "after Meta's approval" teaser, and the panel only when publishing is enabled AND ready
const plan = rd('app/design/ContentPlan.jsx');
assert.doesNotMatch(plan, /ייפתח כאן אחרי האישור של Meta/);
assert.match(plan, /state\.publish\?\.enabled && state\.publish\?\.available !== false && \(\s*<PublishPanel/);
// CE.SDK: the POC and the advanced editor stay behind their flags
assert.match(rd('app/beautyos.jsx'), /\{CESDK_POC && <CesdkReelPoc/);
assert.match(rd('app/design/renderers/index.js'), /NEXT_PUBLIC_DESIGN_RENDERER/);
// wa-cloud: the automatic-messages row renders nothing until the status route says it is available
assert.match(rd('app/WaAutoMessagesSetting.jsx'), /available/);
console.log('5 checks passed');
