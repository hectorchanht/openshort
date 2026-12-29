// functions/_middleware.js + _routes.json, run offline: the gate that keeps repo-only files off the public site.
// Called from test.js: await require('./test-publish.js')(ok). CI's shared dawn-publish tool checks the file list and
// the live site; this checks the function's own behaviour, and that no page asks for a file the gate would 404.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const S = require('./shorts.js');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const PAGES = { 'index.html': '/', 'feed/index.html': '/feed/', '404.html': '/404' };

// The function is an ES module with bare JSON imports, which only the Pages bundler accepts (Node 20 does not),
// so its imports are replaced by the same two files and its exports are collected.
function loadGate(config) {
  const names = [];
  const src = read('functions/_middleware.js')
    .replace(/^import (\w+) from '\.\.\/([\w.-]+)';$/gm, (_, name, file) => 'const ' + name + ' = FILES[' + JSON.stringify(file) + '];')
    .replace(/^export (async function|function|const) (\w+)/gm, (_, kind, name) => { names.push(name); return kind + ' ' + name; });
  const FILES = { '_routes.json': JSON.parse(read('_routes.json')), 'dawn-publish.json': config || JSON.parse(read('dawn-publish.json')) };
  return vm.runInNewContext('(function(){' + src + '\nreturn {' + names.join() + '};})()', { FILES, URL, Response }, { filename: 'functions/_middleware.js' });
}

// One request through the gate. passed = handed on to Pages; asset = what the gate read itself.
async function ask(gate, url, method) {
  const seen = { passed: false, asset: null };
  const res = await gate.onRequest({
    request: new Request('https://openshort.dawnstudio.app' + url, { method: method || 'GET' }),
    env: { ASSETS: { fetch: async (u) => { seen.asset = new URL(u).pathname; return new Response('NOT FOUND PAGE', { status: 200, headers: { etag: 'x' } }); } } },
    next: async () => { seen.passed = true; return new Response('SITE'); }
  });
  return Object.assign(seen, { res, body: await res.text() });
}

function repoFiles(dir) {
  return fs.readdirSync(path.join(__dirname, dir), { withFileTypes: true }).reduce((out, d) => {
    if (['.git', '.claude', '.codegraph', 'node_modules'].includes(d.name)) return out;
    const rel = dir ? dir + '/' + d.name : d.name;
    return out.concat(d.isDirectory() ? repoFiles(rel) : [rel]);
  }, []);
}

module.exports = async function publishTests(ok) {
  const gate = loadGate();
  ok(typeof gate.onRequest === 'function' && gate.onRequest === gate.publish, 'publish gate: Pages\' onRequest entry is the gate itself');
  ok(JSON.parse(read('_routes.json')).include.join() === '/*', 'publish gate: the function runs for every path not on the allowlist');

  // repo-only files never leave the repo
  const repoOnly = repoFiles('').filter(f => /^(\.|test|tools\/|scripts\/|functions\/|README|_routes|dawn-publish)/.test(f));
  ok(repoOnly.includes('test.js') && repoOnly.some(f => /^\.planning\//.test(f)) && repoOnly.includes('functions/_middleware.js'), 'publish gate: the repo-only file list is not empty');
  const leaks = [];
  for (const f of repoOnly) { const r = await ask(gate, '/' + f); if (r.passed || r.res.status !== 404) leaks.push(f); }
  ok(leaks.length === 0, 'publish gate: every repo-only file answers 404: ' + leaks.join());
  for (const u of ['/.git/config', '/.env', '/tools/', '/README', '/test.js?x=/shorts.js', '/feed/../test.js', '/feedback', '/shorts.js.map', '/nope']) {
    const r = await ask(gate, u);
    ok(!r.passed && r.res.status === 404, 'publish gate: ' + u + ' answers 404');
  }

  // the 404 answer itself
  const no = await ask(gate, '/test.js');
  ok(no.asset === '/404' && no.body === 'NOT FOUND PAGE', 'publish gate: a blocked path shows the site\'s own 404 page, never the asked-for file');
  ok(no.res.headers.get('cache-control') === 'no-store' && /^text\/html/.test(no.res.headers.get('content-type')) && no.res.headers.get('x-content-type-options') === 'nosniff', 'publish gate: the 404 is HTML, not cached, not sniffed');
  const head = await ask(gate, '/test.js', 'HEAD');
  ok(head.res.status === 404 && head.res.body === null, 'publish gate: HEAD on a blocked path → 404 with no body');

  // the site still answers, in every spelling Pages redirects from
  for (const u of ['/', '/index.html', '/feed', '/feed/', '/feed/index.html', '/feed/?hall=opent1&s=a', '/404.html', '/shorts.js', '/buttons.css', '/og.png', '/favicon.svg']) {
    const r = await ask(gate, u);
    ok(r.passed && r.body === 'SITE' && r.asset === null, 'publish gate: ' + u + ' reaches the site');
  }
  const fn = loadGate({ functions: ['/api/*', '/hook'] });
  ok((await ask(fn, '/api/x')).passed && (await ask(fn, '/hook')).passed && !(await ask(fn, '/hook2')).passed && !(await ask(gate, '/api/x')).passed, 'publish gate: only function paths named in dawn-publish.json are handed on');

  // no page asks for a file the gate would 404, or one that is not in the repo
  for (const f of Object.keys(PAGES)) {
    const html = read(f), base = 'https://openshort.dawnstudio.app' + PAGES[f];
    const refs = [...html.replace(/<script>[\s\S]*?<\/script>/g, '').matchAll(/(?:href|src|content)="((?:\/(?!\/)|https:\/\/openshort\.dawnstudio\.app)[^"]*)"/g)].map(m => new URL(m[1], base).pathname);
    const bad = [...new Set(refs)].filter(p => !gate.isPublic(p) || !fs.existsSync(path.join(__dirname, p.endsWith('/') ? p + 'index.html' : p)));
    ok(refs.length > 0 && bad.length === 0, f + ': every local link and asset is published and exists: ' + bad.join());
  }

  // buttons.css paints with tokens the page must define; a missing one silently drops the colour.
  // --ease is left out for the home page: its only button is .lang, which turns the transition off.
  const tokens = [...new Set([...read('buttons.css').matchAll(/var\((--[\w-]+)\)/g)].map(m => m[1]))];
  for (const f of ['index.html', 'feed/index.html']) {
    const missing = tokens.filter(t => !(t === '--ease' && f === 'index.html') && !new RegExp('[{;\\s]' + t + '\\s*:').test(read(f)));
    ok(tokens.length > 0 && missing.length === 0, f + ': defines every token buttons.css uses: ' + missing.join());
  }

  // tables that must stay in step when a hall is added: each miss fails silently in the page
  const feed = read('feed/index.html');
  const order = /HALL_ORDER=(\[[^\]]*\])/.exec(feed)[1].replace(/'/g, '"');
  ok(JSON.parse(order).sort().join() === Object.keys(S.HALLS).sort().join(), 'feed: every hall in shorts.js has a tab, and no tab lacks a hall');
  Object.keys(S.HALLS).forEach(h => ok(S.PICK.halfLifeDays[h] > 0, 'hall ' + h + ' states its own half-life (a missing one silently becomes 180 days)'));
};
