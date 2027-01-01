// Home page (index.html) inline scripts, run offline in a tiny fake browser — no dependencies.
// Called from test.js: require('./test-home.js')(ok, knownBug) returns a promise.
// Covers (coverage burn 2026-12-14): the language toggle and the Dawn Analytics module + site
// wiring — privacy gates (Do Not Track, stored opt-out, setOptOut, anon id only), batching and
// transport (sendBeacon → fetch fallback), session start/return/end, cta/outbound clicks, and
// storage that throws (private mode) never breaking the page.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PAGE = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const SCRIPTS = [];
{ const re = /<script>([\s\S]*?)<\/script>/g; let m; while ((m = re.exec(PAGE))) SCRIPTS.push(m[1]); }

function classList(owner) {
  return {
    contains: (c) => owner.className.split(/\s+/).indexOf(c) !== -1,
    toggle(c) { if (this.contains(c)) owner.className = owner.className.split(/\s+/).filter(x => x !== c).join(' '); else owner.className = (owner.className + ' ' + c).trim(); return this.contains(c); }
  };
}
function node(attrs, parent) {
  const n = { attrs: attrs || {}, parentNode: parent || null, listeners: {}, className: '' };
  n.classList = classList(n);
  n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
  n.addEventListener = (t, f) => { (n.listeners[t] = n.listeners[t] || []).push(f); };
  n.closest = (sel) => { for (let e = n; e && e.attrs; e = e.parentNode) if (sel === 'a[href]' && e.tag === 'a' && e.attrs.href) return e; return null; };
  return n;
}

// opts: { ls: {}|'throw', dnt, beacon: true|false|'none', now, width, uuid }
function boot(opts) {
  opts = opts || {};
  const store = opts.ls === 'throw' ? null : Object.assign({}, opts.ls || {});
  const localStorage = store ? {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  } : { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error('SecurityError'); } };
  const beacons = [], fetches = [], intervals = [];
  let now = opts.now || Date.UTC(2026, 11, 14, 10, 0, 0);
  const doc = node(); doc.visibilityState = 'visible';
  doc.documentElement = { lang: 'en' };
  const body = node(); body.className = 'en'; doc.body = body;
  const toggle = node({ id: 'langToggle' }, body);
  doc.getElementById = (id) => (id === 'langToggle' ? toggle : null);
  const navigator = { doNotTrack: opts.dnt || null };
  if (opts.beacon !== 'none') navigator.sendBeacon = (url, blob) => { beacons.push({ url, body: JSON.parse(blob.text) }); return opts.beacon !== false; };
  class FakeDate extends Date { static now() { return now; } constructor(...a) { if (a.length) super(...a); else super(now); } }
  let n = 0;
  const win = {
    document: doc, navigator, localStorage, innerWidth: opts.width || 1280, location: { href: 'https://openshort.dawnstudio.app/', host: 'openshort.dawnstudio.app', origin: 'https://openshort.dawnstudio.app', pathname: '/' },
    crypto: { randomUUID: () => (opts.uuid || 'uuid-') + (++n) },
    Blob: class { constructor(parts) { this.text = parts.join(''); } },
    fetch: (url, o) => { fetches.push({ url, o, body: JSON.parse(o.body) }); return Promise.resolve({ ok: true }); },
    setInterval: (f, ms) => { intervals.push({ f, ms, cleared: false }); return intervals.length; },
    clearInterval: (id) => { if (intervals[id - 1]) intervals[id - 1].cleared = true; },
    URL, Date: FakeDate, Math, JSON, Object, String, parseInt, Error, listeners: {}
  };
  win.window = win; win.addEventListener = (t, f) => { (win.listeners[t] = win.listeners[t] || []).push(f); };
  const ctx = vm.createContext(win);
  SCRIPTS.forEach(s => vm.runInContext(s, ctx));
  const sent = () => beacons.concat(fetches).reduce((a, b) => a.concat(b.body.batch), []);
  return {
    win, doc, body, toggle, store, beacons, fetches, intervals, sent,
    DA: win.DA,
    events: () => sent().map(e => e.event),
    advance: (ms) => { now += ms; },
    tickTimer: () => intervals.filter(i => !i.cleared).forEach(i => i.f()),
    click: (target) => (doc.listeners.click || []).forEach(f => f({ target })),
    pagehide: () => (win.listeners.pagehide || []).forEach(f => f({})),
    fire: (type, ev) => (win.listeners[type] || []).forEach(f => f(ev)),
    hide: () => { doc.visibilityState = 'hidden'; (doc.listeners.visibilitychange || []).forEach(f => f({})); }
  };
}

module.exports = async function (ok, knownBug) {
  ok(SCRIPTS.length >= 2, 'home page: language + analytics inline scripts found (' + SCRIPTS.length + ')');

  // --- language toggle -------------------------------------------------------------
  {
    const p = boot();
    p.toggle.listeners.click[0]();
    ok(p.body.className === 'zh', 'home lang toggle: en → zh (body class ' + p.body.className + ')');
    p.toggle.listeners.click[0]();
    ok(p.body.className === 'en', 'home lang toggle: zh → en, never both or neither');
  }

  // --- first visit: anon id, session_start + pageview, batched not sent per event ----
  {
    const p = boot({ width: 500 });
    ok(p.DA._state.enabled && p.store['dawn-anon-id'] === 'uuid-1', 'first visit: anon UUID stored in localStorage');
    ok(p.sent().length === 0, 'events are queued, nothing sent on load (batch, not per event)');
    ok(p.intervals.length === 1 && p.intervals[0].ms === 5000, 'queue flushed on a 5 s timer');
    p.tickTimer();
    const ev = p.sent();
    ok(p.events().join() === 'session_start,pageview', 'first visit sends session_start then pageview: ' + p.events().join());
    ok(p.beacons.length === 1 && p.beacons[0].url === 'https://us.i.posthog.com/batch/', 'batch goes by sendBeacon to PostHog /batch/');
    ok(/^phc_/.test(p.beacons[0].body.api_key), 'batch carries the public phc_ project key');
    ok(ev.every(e => e.distinct_id === 'uuid-1'), 'every event uses the anon id as distinct_id');
    const pr = ev[0].properties;
    ok(pr.game === 'openshort' && pr.product_type === 'site' && pr.game_version === 'analytics-v1', 'base props name the product: openshort / site / analytics-v1');
    ok(pr.is_returning === false && pr.platform === 'mobile' && pr.session_id === 'uuid-2', 'first visit: is_returning false, width 500 → mobile, own session id');
    ok(ev[1].properties.page === '/', 'pageview carries only the path');
    ok(!/frank|hector|@/i.test(JSON.stringify(p.beacons[0].body)), 'payload holds no personal identifier');
    p.tickTimer();
    ok(p.beacons.length === 1, 'empty queue → timer sends nothing');
  }

  // --- 10 events flush at once -----------------------------------------------------
  {
    const p = boot();
    for (let i = 0; i < 8; i++) p.DA.track('x' + i, { i });
    ok(p.beacons.length === 1 && p.beacons[0].body.batch.length === 10, '10th queued event flushes the batch at once');
  }

  // --- returning visitor -------------------------------------------------------------
  {
    const now = Date.UTC(2026, 11, 14);
    const p = boot({ now, ls: { 'dawn-anon-id': 'old-id', 'dawn-last-visit': String(now - 3 * 86400000 - 1000) } });
    p.tickTimer();
    const ev = p.sent();
    ok(p.events().join() === 'session_start,return_visit,pageview', 'returning visit adds return_visit: ' + p.events().join());
    ok(ev.every(e => e.distinct_id === 'old-id') && ev[0].properties.is_returning === true, 'returning visitor keeps the stored anon id');
    ok(ev[1].properties.days_since_last === 3, 'return_visit days_since_last = whole days (3)');
    ok(p.store['dawn-last-visit'] === String(now), 'last-visit time updated');
  }

  // --- privacy gates -----------------------------------------------------------------
  {
    const p = boot({ dnt: '1' });
    p.tickTimer(); p.click({ attrs: {}, getAttribute: () => null, parentNode: null }); p.pagehide();
    ok(!p.DA._state.enabled && p.sent().length === 0 && p.intervals.length === 0, 'Do Not Track → nothing sent, no timer');
    ok(!('dawn-anon-id' in p.store), 'Do Not Track → no anon id written');
  }
  {
    const p = boot({ ls: { 'dawn-analytics-off': '1' } });
    p.DA.track('pageview', {}); p.DA.flush(); p.pagehide();
    ok(p.sent().length === 0 && !('dawn-anon-id' in p.store), 'stored opt-out → nothing sent, no anon id');
  }
  {
    const p = boot();
    p.DA.setOptOut(true);
    ok(p.events().join() === 'session_start,pageview,analytics_optout', 'setOptOut(true) sends the queue + analytics_optout as the last event');
    ok(p.store['dawn-analytics-off'] === '1' && !('dawn-anon-id' in p.store), 'setOptOut(true) stores the opt-out and deletes the anon id');
    ok(p.intervals[0].cleared, 'setOptOut(true) stops the flush timer');
    const before = p.sent().length;
    p.DA.track('pageview', {}); p.DA.flush(); p.pagehide();
    ok(p.sent().length === before, 'after opt-out: no further events, not even session_end');
    p.DA.setOptOut(false);
    ok(!('dawn-analytics-off' in p.store), 'setOptOut(false) clears the stored opt-out');
  }
  {
    // A visitor must be able to opt out from the page itself (module comment: "opt-out in
    // footer/settings"; "Settings opt-out toggle must call DA.setOptOut"). Look for a caller.
    const callers = SCRIPTS.join('\n').split('\n').filter(l => /DA\.setOptOut\s*\(/.test(l) && !/^\s*(\*|\/\/)/.test(l));
    knownBug(callers.length > 0, 'home page has no opt-out control: nothing calls DA.setOptOut (only DNT or devtools can opt out)');
  }

  // --- storage that throws (Safari private mode, blocked storage) --------------------
  {
    let p, threw = null;
    try { p = boot({ ls: 'throw' }); p.tickTimer(); p.toggle.listeners.click[0](); } catch (e) { threw = e; }
    ok(!threw, 'localStorage that throws never breaks the page' + (threw ? ': ' + threw.message : ''));
    ok(p && p.body.className === 'zh', 'language toggle still works when storage throws');
    ok(p && p.events().join() === 'session_start,pageview', 'storage throws → still anonymous events with a per-load id');
  }

  // --- transport fallback ------------------------------------------------------------
  {
    const p = boot({ beacon: false });
    p.tickTimer();
    ok(p.fetches.length === 1 && p.fetches[0].o.method === 'POST' && p.fetches[0].o.keepalive === true, 'sendBeacon refused → fetch POST with keepalive');
    const q = boot({ beacon: 'none' });
    q.tickTimer();
    ok(q.fetches.length === 1 && q.fetches[0].body.batch.length === 2, 'no sendBeacon → fetch carries the whole batch');
  }

  // --- clicks: cta + outbound ---------------------------------------------------------
  {
    const p = boot();
    p.tickTimer();
    const root = node();
    const cta = node({ 'data-cta': 'open-feed' }, root); cta.tag = 'a'; cta.attrs.href = '/feed/'; cta.href = 'https://openshort.dawnstudio.app/feed/';
    const inner = node({}, cta);
    p.click(inner);
    const out = node({ href: 'https://openpaper.dawnstudio.app/papers/x?utm=1#y' }, root); out.tag = 'a'; out.href = 'https://openpaper.dawnstudio.app/papers/x?utm=1#y';
    p.click(out);
    const plain = node({}, root);
    p.click(plain);
    p.tickTimer();
    const ev = p.sent().slice(2);
    ok(ev.map(e => e.event).join() === 'cta_click,outbound', 'clicks: cta inside a same-site link → cta_click only; external link → outbound; plain → nothing (' + ev.map(e => e.event).join() + ')');
    ok(ev[0].properties.cta_id === 'open-feed', 'cta_click names the data-cta id (found from a child element)');
    ok(ev[1].properties.dest === 'openpaper.dawnstudio.app' && !/papers|utm/.test(JSON.stringify(ev[1].properties)), 'outbound sends the host only, never the path or query');
  }

  // --- session end ----------------------------------------------------------------------
  {
    const p = boot();
    p.hide();
    ok(p.events().join() === 'session_start,pageview', 'tab hidden → queue flushed at once');
    p.advance(125 * 1000);
    p.pagehide(); p.pagehide();
    // Was known bug 6; fixed by analytics v1.2.0 (flush before disabling).
    const ends = p.sent().filter(e => e.event === 'session_end');
    ok(ends.length === 1 && ends[0].properties.duration_bucket === '60-300', 'pagehide → exactly one session_end is SENT (second pagehide ignored), 125 s → bucket 60-300');
    ok(p.DA._state.queue.length === 0, 'pagehide leaves nothing unsent in the queue');
    const b = (s) => { const q = boot(); q.advance(s * 1000); q.pagehide(); return q.DA._state.queue.concat(q.sent()).find(e => e.event === 'session_end').properties.duration_bucket; };
    ok([b(59), b(60), b(299), b(300), b(899), b(900)].join() === '<60,60-300,60-300,300-900,300-900,>900', 'duration buckets split at 60 / 300 / 900 s');
    p.DA.init({ game: 'other' });
    ok(p.DA._state.game === 'openshort' && p.intervals.length === 1, 'second init is ignored (no second timer, product kept)');
  }

  // === coverage burn 2026-12-21: analytics v1.2 / v1.3 paths ============================
  // --- guardrails: no IP, no person profile, no $-prefixed props smuggled in -----------
  {
    const p = boot();
    p.DA.track('x', { ok: 1, $ip: '1.2.3.4', $set: { email: 'a@b.co' }, $process_person_profile: true });
    p.tickTimer();
    const ev = p.sent();
    ok(ev.every(e => e.properties.$ip === '0.0.0.0' && e.properties.$geoip_disable === true && e.properties.$process_person_profile === false), 'every event: IP blanked, geoip off, no person profile — a caller cannot override');
    const x = ev.find(e => e.event === 'x').properties;
    ok(x.ok === 1 && !('$set' in x), 'caller props kept, $-prefixed ones dropped');
  }

  // --- resetId: a new anonymous person ---------------------------------------------------
  {
    const p = boot();
    const oldSession = p.DA._state.sessionId;
    const id = p.DA.resetId();
    ok(p.sent().length === 2 && p.sent().every(e => e.distinct_id === 'uuid-1'), 'resetId: pending events leave under the old id first');
    ok(id && id !== 'uuid-1' && p.store['dawn-anon-id'] === id && p.DA._state.sessionId !== oldSession, 'resetId: new id stored, new session');
    p.DA.track('after'); p.DA.flush();
    ok(p.sent()[2].distinct_id === id && p.sent()[2].properties.is_returning === false, 'resetId: later events use only the new id, not returning');
    p.DA.setOptOut(true);
    ok(p.DA.resetId() === '' && !('dawn-anon-id' in p.store), 'resetId after opt-out: no new id is made');
  }

  // --- client error capture ----------------------------------------------------------------
  const errs = (p) => p.sent().filter(e => e.event === 'error').map(e => e.properties);
  const err = (message, over) => Object.assign({ message, filename: 'https://openshort.dawnstudio.app/shorts.js?v=1#x', lineno: 7, colno: 3 }, over);
  {
    const p = boot();
    p.fire('error', err('Uncaught boom'));
    const e = errs(p)[0];
    ok(e && e.error_kind === 'error' && e.message === 'boom' && e.line === 7 && e.col === 3 && e.page_path === '/', 'uncaught error is sent at once with kind, message, line, col, path');
    ok(e && e.source === '/shorts.js', 'error source: same-origin path, no query or fragment');
    p.fire('error', err('Uncaught boom'));
    ok(errs(p).length === 1, 'the same error is sent once');
    p.fire('error', err('other', { filename: 'https://cdn.example/a.js?token=s' }));
    ok(errs(p)[1].source === 'https://cdn.example/a.js', 'error source on another origin: origin + path, no query');
    p.fire('error', {}); p.fire('error', null);
    ok(errs(p).length === 2, 'resource-load failure (no message) is not an error event');
    for (let i = 0; i < 9; i++) p.fire('error', err('e' + i));
    ok(errs(p).length === 5, 'at most 5 error events per page load: ' + errs(p).length);
  }
  {
    const p = boot();
    p.fire('error', err('bad "my secret" \'pw\' `t` mail joe@example.com id 1234567 at https://x.io/p?token=abc#f'));
    const m = errs(p)[0].message;
    ok(!/secret|pw|joe|example\.com|1234567|token|abc/.test(m) && /https:\/\/x\.io\/p/.test(m), 'error message scrubbed of quoted text, e-mail, long numbers, URL query: ' + m);
    p.fire('error', err('y'.repeat(500)));
    ok(errs(p)[1].message.length === 200, 'error message cut at 200 characters');
    p.fire('error', err('GET /api/me?token=abc failed'));
    knownBug(!/token=abc/.test(errs(p)[2].message), 'error scrub keeps the query of a relative URL → "' + errs(p)[2].message + '" (header promises URL queries are stripped; only http(s):// ones are)');
  }
  {
    const p = boot();
    p.fire('unhandledrejection', { reason: new TypeError('nope') });
    p.fire('unhandledrejection', { reason: 'plain' });
    p.fire('unhandledrejection', { reason: { user: 'joe' } });
    p.fire('unhandledrejection', { get reason() { throw new Error('trap'); } });
    ok(errs(p).map(e => e.error_kind + ':' + e.message).join('|') === 'rejection:TypeError: nope|rejection:plain|rejection:non-error rejection|rejection:unreadable rejection',
      'unhandled rejections: Error, string, object (content never sent), unreadable → ' + errs(p).map(e => e.message).join('|'));
  }
  {
    const p = boot({ dnt: '1' });
    p.fire('error', err('x')); p.fire('unhandledrejection', { reason: 'x' });
    const q = boot(); q.DA.setOptOut(true); const n = q.sent().length;
    q.fire('error', err('x'));
    ok(p.sent().length === 0 && q.sent().length === n, 'Do Not Track or opt-out → errors are not sent either');
  }

  // --- one button source (conv-676) --------------------------------------------------------
  for (const f of ['index.html', 'feed/index.html']) {
    const html = fs.readFileSync(path.join(__dirname, f), 'utf8');
    ok(html.includes('<link rel="stylesheet" href="/buttons.css">') && !/\.(btn|langbtn)[^{}]*\{[^}]*(background|border)[-:]/.test(html), f + ' takes its buttons from /buttons.css and paints none itself');
  }

  // --- page vs. what it says ------------------------------------------------------------
  {
    const p = boot();
    p.toggle.listeners.click[0]();
    ok(p.doc.documentElement.lang === 'zh-Hant', 'home language toggle sets <html lang> to zh-Hant (dawn-lang saves the choice from it)');
    p.toggle.listeners.click[0]();
    ok(p.doc.documentElement.lang === 'en', 'home language toggle back sets <html lang> to en');
    knownBug(!/No trackers|零追蹤器/.test(PAGE), 'home footer says "No trackers / 零追蹤器" while the same page sends PostHog events');
  }
  {
    // Back button: browsers restore the page from the back/forward cache after pagehide(persisted).
    const p = boot();
    p.fire('pagehide', { persisted: true });
    p.fire('pageshow', { persisted: true });
    const n = p.sent().length;
    p.DA.track('cta_click', {}); p.DA.flush();
    knownBug(p.sent().length > n, 'after back/forward-cache restore analytics stays off: pagehide disables it, nothing listens to pageshow → later clicks are lost');
  }
};
