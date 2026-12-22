// scripts/dawn-chrome.mjs, run offline: its fetch is replaced by a stub component — no network, no dependencies.
// Called from test.js: require('./test-chrome.js')(ok). It is the CI gate for the shared header/footer, so what
// matters is that it can never pass silently: no component, a component that fails, or one that says nothing.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, 'scripts', 'dawn-chrome.mjs');
const PRELOAD = 'data:text/javascript,' + encodeURIComponent(
  'globalThis.fetch = async (u) => { console.error("FETCH " + u); const s = Number(process.env.STUB_STATUS);' +
  ' return { ok: s < 400, status: s, text: async () => process.env.STUB_BODY }; };');

// Runs the wrapper with `body` served as the shared component. Returns { status, out, err, left } (left = temp files not cleaned).
function run(args, body, status) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openshort-chrome-test-'));
  try {
    const r = spawnSync(process.execPath, ['--import', PRELOAD, SCRIPT].concat(args), { encoding: 'utf8', timeout: 20000,
      env: Object.assign({}, process.env, { STUB_BODY: body, STUB_STATUS: String(status || 200), TMPDIR: tmp, TMP: tmp, TEMP: tmp }) });
    return { status: r.status, out: r.stdout, err: r.stderr, left: fs.readdirSync(tmp).filter(f => /^dawn-chrome-/.test(f)) };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

module.exports = function chromeTests(ok) {
  const ECHO = 'console.log("ARGS " + JSON.stringify(process.argv.slice(2)));';
  const good = run(['check'], ECHO + 'console.log("dawn-chrome: OK");');
  ok(good.status === 0 && /dawn-chrome: OK/.test(good.out), 'chrome check: component says OK → exit 0: ' + good.status + ' ' + good.err);
  ok(/FETCH https:\/\/dawnstudio\.app\/lib\/dawn-chrome\/v1\/dawn-chrome\.mjs/.test(good.err), 'chrome check: the component is fetched from its one shared home, not a local copy');
  ok(good.out.indexOf('ARGS ' + JSON.stringify(['check', __dirname])) !== -1, 'chrome check: component gets the command and this repo\'s root: ' + good.out);
  ok(good.left.length === 0, 'chrome check: downloaded component is cleaned up');
  ok(/ARGS \["check"/.test(run([], ECHO + 'console.log("dawn-chrome: OK");').out), 'chrome: no command → check, never sync (which writes files)');

  const down = run(['check'], '', 503);
  ok(down.status === 1 && /cannot fetch .*HTTP 503/.test(down.err), 'chrome check: component unreachable → exit 1 naming the status');
  const mute = run(['check'], '');
  ok(mute.status === 1 && /component did not run/.test(mute.err), 'chrome check: component exits 0 without saying OK → exit 1, not a silent pass');
  const drift = run(['check'], 'console.error("drift in index.html"); process.exit(3);');
  ok(drift.status === 3 && /drift in index\.html/.test(drift.err) && drift.left.length === 0, 'chrome check: component failure code and message pass through, temp still cleaned');
  ok(run(['check'], 'console.log("dawn-chrome: OK"); process.exit(1);').status === 1, 'chrome check: "OK" text does not hide a failing exit code');
  ok(run(['check'], 'console.log("dawn-chrome: OK"); process.kill(process.pid, "SIGKILL"); setTimeout(() => {}, 5000);').status === 1, 'chrome check: component killed by a signal → exit 1');
  const sync = run(['sync'], ECHO);
  ok(sync.status === 0 && /ARGS \["sync"/.test(sync.out), 'chrome sync: passed through, needs no OK line');
};
