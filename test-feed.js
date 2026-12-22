// Feed page (feed/index.html) inline UI logic, run offline in a tiny fake DOM — no dependencies.
// Called from test.js: require('./test-feed.js')(ok, knownBug) returns a promise.
// Covers: hall pick from ?hall=, render of each hall, card text never parsed as HTML, end screen
// counts + skips, error screen + retry, hall switch race, ?s= deep link, scroll observer, keys, language.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const PAGE = fs.readFileSync(path.join(ROOT, 'feed', 'index.html'), 'utf8');
const INLINE = /<script src="\/shorts\.js"><\/script>\s*<script>([\s\S]*?)<\/script>/.exec(PAGE)[1];
const SKELETON = /<main[^>]*id="feed"[^>]*>([\s\S]*?)<\/main>/.exec(PAGE)[1];
const CORE = fs.readFileSync(path.join(ROOT, 'shorts.js'), 'utf8');
const T1_RULES = require('./test-fixtures/alarm-rules-stub.js');

// --- fake DOM: only what the feed script touches ------------------------------------
class El {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase(); this.ownerDocument = doc; this.childNodes = []; this.parentNode = null;
    this.attrs = {}; this.dataset = {}; this.listeners = {}; this.rawHtml = ''; this.className = ''; this.id = '';
    this.styleVars = {}; const self = this; this.style = { setProperty(k, v) { self.styleVars[k] = v; } };
    this.classList = {
      add: (c) => { if (!self.classList.contains(c)) self.className = (self.className + ' ' + c).trim(); },
      remove: (c) => { self.className = self.className.split(/\s+/).filter(x => x !== c).join(' '); },
      contains: (c) => self.className.split(/\s+/).indexOf(c) !== -1,
      toggle: (c) => { if (self.classList.contains(c)) self.classList.remove(c); else self.classList.add(c); }
    };
    this.scrolledIntoView = 0; this.scrolls = [];
  }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  appendChild(c) { c.parentNode = this; this.childNodes.push(c); return c; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  fire(t, ev) { ev = Object.assign({ target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }, ev); (this.listeners[t] || []).forEach(f => f(ev)); return ev; }
  // innerHTML: '' clears; any other string is kept raw (markup the script writes itself: icons, skeleton).
  set innerHTML(h) { this.childNodes = []; this.rawHtml = String(h); }
  get innerHTML() { return this.rawHtml + this.childNodes.map(c => c.outer()).join(''); }
  insertAdjacentHTML(_, h) { const t = new Txt(''); t.raw = h; this.appendChild(t); }
  outer() { return '<' + this.tagName.toLowerCase() + '>' + this.innerHTML + '</' + this.tagName.toLowerCase() + '>'; }
  set textContent(t) { this.rawHtml = ''; this.childNodes = [new Txt(String(t))]; }
  get textContent() { return this.childNodes.map(c => c.textContent).join(''); }
  all() { return this.childNodes.filter(c => c instanceof El).reduce((a, c) => a.concat([c], c.all()), []); }
  querySelectorAll(sel) { const cls = /^\.([\w-]+)$/.exec(sel)[1]; const r = this.all().filter(e => e.classList.contains(cls)); return Object.assign(r, { forEach: Array.prototype.forEach }); }
  closest() { return null; }
  scrollIntoView() { this.scrolledIntoView++; }
  scrollTo(o) { this.scrolls.push(['to', o]); this.scrollTop = o.top; }
  scrollBy(o) { this.scrolls.push(['by', o]); }
}
class Txt { constructor(t) { this.text = t; this.raw = null; } get textContent() { return this.raw == null ? this.text : ''; } outer() { return this.raw != null ? this.raw : this.text.replace(/</g, '&lt;'); } }

function tick() { return new Promise(r => setImmediate(r)); }
async function settle() { for (let i = 0; i < 8; i++) await tick(); }

// Boots the page. fetchImpl(url) → Promise<Response-like>. opts: { search, io, rules, rulesOnLoad }
function boot(fetchImpl, opts) {
  opts = opts || {};
  const doc = { listeners: {} };
  const mk = (tag, id, cls) => { const e = new El(tag, doc); if (id) e.id = id; if (cls) e.className = cls; return e; };
  const html = mk('html'); const head = mk('head'); const body = mk('body', '', 'en');
  html.appendChild(head); html.appendChild(body);
  const halls = mk('nav', 'halls'); const count = mk('span', 'count'); const lang = mk('button', 'langToggle'); const feed = mk('main', 'feed', 'feed');
  [halls, count, lang, feed].forEach(e => body.appendChild(e));
  feed.innerHTML = SKELETON; feed.clientHeight = 800;
  const scripts = [];
  head.appendChild = function (c) { scripts.push(c); return El.prototype.appendChild.call(this, c); };
  Object.assign(doc, {
    documentElement: html, head, body,
    getElementById: (id) => [html].concat(html.all()).find(e => e.id === id) || null,
    createElement: (t) => new El(t, doc),
    createTextNode: (t) => new Txt(t),
    addEventListener: (t, f) => { (doc.listeners[t] = doc.listeners[t] || []).push(f); },
    key: (key, target) => { const ev = { key, target: target || body, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }; (doc.listeners.keydown || []).forEach(f => f(ev)); return ev; }
  });
  const loc = { pathname: '/feed/', search: opts.search || '', hash: '' };
  const history = { calls: [], replaceState(_, __, u) { this.calls.push(u); const m = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(u); loc.pathname = m[1]; loc.search = m[2] || ''; loc.hash = m[3] || ''; } };
  const fetched = [];
  const win = { document: doc, location: loc, history, URLSearchParams, Promise, console, Array, String, Object, Date, JSON, RegExp, Error, setTimeout,
    fetch: (u, o) => { fetched.push(u); return fetchImpl(u, o); } };
  if (opts.rules) win.OpenT1Alarm = opts.rules;
  const ios = [];
  if (opts.io) win.IntersectionObserver = function (cb, o) { this.cb = cb; this.opts = o; this.seen = []; this.observe = (e) => this.seen.push(e); ios.push(this); };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(CORE, ctx, { filename: 'shorts.js' });
  vm.runInContext(INLINE, ctx, { filename: 'feed/index.html#inline' });
  return { win, doc, body, html, feed, count, halls, lang, loc, history, fetched, scripts, ios };
}

// --- fixtures -------------------------------------------------------------------------
function card(no, over) {
  const body = (over && over.body) || ['## 卡 ' + no, '- **論文原題：** Paper ' + no, '- **日期：** 2026 年 11 月 1 日',
    '- **來源：** arXiv — https://arxiv.org/abs/2611.0000' + no + 'v1（團隊）', '**** ' + ((over && over.hook) || '鉤 ' + no + '。'),
    '**限制：** preprint，未經同行評審。樣本細。'].join('\n');
  return Object.assign({ id: 'openpaper/content-pack-v1#' + no, hall: 'openpaper', no: String(no), title: '題 ' + no }, over, { body });
}
function icard(no) {
  return { id: 'openinsurance/content-pack-v1#' + no, hall: 'openinsurance', no: String(no), title: '保險 ' + no, urls: ['https://www.ia.org.hk/x' + no],
    body: '**** 問 ' + no + '？\n\n**** 答 ' + no + '。\n\n**** 香港｜來源：https://www.ia.org.hk/x' + no };
}
const t1 = (over) => Object.assign({ id: 'a', topic: 't1', label: 'official', date: '2026-01-02', title: { en: 'E', zh: '中' }, source: 'https://lolesports.com/x' }, over);
const res = (body, status) => Promise.resolve({ ok: !status || status < 400, status: status || 200, json: () => Promise.resolve(body) });
const CANON = { generated_at: 'x', tables: { cards: [card(2), card(1), card(3), card(9, { id: 'openpaper/none#9' }), icard(1), icard(2)] } };
const canonFetch = (u) => /canon\.json$/.test(u) ? res(CANON) : res({ updated: 'u', items: [t1(), t1({ id: 'b', label: 'rumour', source: 'https://reddit.com/x' })] });
function deferred() { let r; const p = new Promise(x => { r = x; }); return { p, resolve: r }; }

module.exports = async function feedTests(ok, knownBug) {
  // 1. default hall renders: one section per short + end screen, skeleton gone
  {
    const P = boot(canonFetch);
    ok(/class="sk /.test(P.feed.innerHTML), 'feed: skeleton shows while the hall loads');
    await settle();
    const secs = P.feed.querySelectorAll('.short');
    ok(secs.length === 4 && secs[3].id === 'end', 'feed: no ?hall → OpenPaper, 3 shorts + end screen (' + secs.length + ')');
    ok(!/class="sk /.test(P.feed.innerHTML), 'feed: skeleton replaced once shorts render');
    ok(secs.slice(0, 3).map(s => s.dataset.no).join() === '1,2,3' && secs[0].id === 's1', 'feed: sections in card order, id s<no>');
    ok(P.count.textContent === '1 / 3', 'feed: counter starts at 1 / n: ' + P.count.textContent);
    ok(secs[0].getAttribute('aria-label') === '1 / 3', 'feed: each short says its position to screen readers');
    const s1 = secs[0];
    ok(s1.all().some(e => e.classList.contains('pill') && e.classList.contains('lbl-preprint')), 'feed: short shows its truth-label pill');
    const door = s1.all().find(e => e.classList.contains('door')), src = s1.all().find(e => e.classList.contains('src'));
    ok(door.href === 'https://openpaper.dawnstudio.app/papers/ai-rewrites-own-weights' && /full card/.test(door.textContent), 'feed: door button opens the full card');
    ok(src.href === 'https://arxiv.org/abs/2611.00001v1' && src.target === '_blank' && src.rel === 'noopener', 'feed: source opens in a new tab with noopener');
    ok(s1.all().some(e => e.classList.contains('hook') && e.textContent === '鉤 1。' && e.lang === 'zh-Hant'), 'feed: hook shown word for word, tagged zh-Hant');
    ok(s1.all().some(e => e.classList.contains('hint')) && !secs[1].all().some(e => e.classList.contains('hint')), 'feed: swipe hint only on the first short');
    ok(!s1.all().some(e => e.classList.contains('note')), 'feed: paper shorts carry no hall note');
    const end = secs[3];
    ok(/3 of 4 cards/.test(end.textContent) && /4 張卡裁出 3 條/.test(end.textContent), 'feed: end screen states cut count of total (EN + 繁中)');
    ok(/Skipped 1: openpaper\/none#9 \(no door to the full card\)/.test(end.textContent), 'feed: end screen names each skipped card and why');
    const top = end.all().find(e => e.classList.contains('src'));
    const ev = top.fire('click'); ok(ev.defaultPrevented && P.feed.scrollTop === 0, 'feed: "From the top" scrolls the feed back to the first short');
    const tabs = P.halls.childNodes;
    ok(tabs.map(a => a.dataset.hall).join() === 'openpaper,openinsurance,opent1' && tabs[0].getAttribute('aria-current') === 'page', 'feed: three hall tabs, current one marked');
    ok(tabs[0].href === '/feed/' && tabs[1].href === '/feed/?hall=openinsurance', 'feed: first hall tab has no ?hall, others do');
    ok(P.fetched.length === 1 && /canon\.json$/.test(P.fetched[0]), 'feed: paper hall reads only the canon DB');
  }
  // 2. card text is text, never markup (canon is someone else's file)
  {
    const evil = '<img src=x onerror=alert(1)>';
    const P = boot(() => res({ tables: { cards: [card(1, { hook: evil, title: evil })] } }));
    await settle();
    const sec = P.feed.querySelectorAll('.short')[0];
    ok(sec.textContent.indexOf(evil) !== -1 && sec.innerHTML.indexOf(evil) === -1, 'feed: card text is inserted as text, never parsed as HTML');
  }
  // 3. insurance hall via ?hall=
  {
    const P = boot(canonFetch, { search: '?hall=openinsurance&s=1' });
    await settle();
    const secs = P.feed.querySelectorAll('.short');
    ok(secs.length === 3 && secs[0].dataset.no === '1', 'feed: ?hall=openinsurance renders its 2 shorts + end');
    ok(secs.slice(0, 2).every(s => s.all().some(e => e.classList.contains('note') && /not advice/.test(e.textContent))), 'feed: every insurance short says education, not advice');
    ok(secs[0].all().some(e => e.classList.contains('answer') && e.textContent === '答 1。'), 'feed: insurance short shows the card\'s own answer');
    ok(P.halls.childNodes[1].getAttribute('aria-current') === 'page', 'feed: insurance tab marked current');
    ok(P.halls.childNodes[0].href === '/feed/' && !/s=/.test(P.halls.childNodes[2].href), 'feed: tab links drop ?s= (a card no is per hall)');
  }
  // 4. unknown hall → first hall; prototype names are not halls
  {
    const P = boot(canonFetch, { search: '?hall=nope' });
    await settle();
    ok(P.feed.querySelectorAll('.short').length === 4, 'feed: unknown ?hall falls back to the first hall');
    const Q = boot(canonFetch, { search: '?hall=toString' });
    let threw = ''; try { await settle(); } catch (e) { threw = e.message; }
    knownBug(Q.feed.querySelectorAll('.short').length === 4 && !Q.doc.getElementById('error'),
      '?hall=toString is taken as a hall (HALLS lookup hits Object.prototype) → error screen instead of the first hall');
  }
  // 5. OpenT1: loads OpenT1's own rule script, then renders bilingual hooks
  {
    const P = boot(canonFetch, { search: '?hall=opent1' });
    await settle();
    ok(P.scripts.length === 1 && P.scripts[0].src === 'https://opent1.dawnstudio.app/alarm.js', 'feed: OpenT1 hall loads OpenT1\'s alarm.js from OpenT1');
    ok(P.fetched.length === 0, 'feed: no OpenT1 item is read before its rule script is loaded');
    P.win.OpenT1Alarm = T1_RULES; P.scripts[0].onload();
    await settle();
    const secs = P.feed.querySelectorAll('.short');
    ok(secs.length === 3 && P.fetched.length === 1 && /alarm\.json$/.test(P.fetched[0]), 'feed: OpenT1 items render after its rules load');
    const hook = secs[0].all().find(e => e.classList.contains('hook'));
    ok(hook && hook.textContent === 'E中' && hook.lastChild.lang === 'zh-Hant', 'feed: OpenT1 hook shown in en + zh as OpenT1 wrote it');
    ok(secs.slice(0, 2).every(s => /Open the Alarm/.test(s.textContent) && /not affiliated with T1/.test(s.textContent)), 'feed: OpenT1 shorts open the Alarm and carry the fan note');
    ok(secs.some(s => s.all().some(e => e.classList.contains('lbl-rumour'))), 'feed: OpenT1 rumour label shown as rumour');
    ok(/OpenT1’s own truth rule: 2 of 2 items/.test(secs[2].textContent), 'feed: OpenT1 end screen credits OpenT1\'s rule with counts');
  }
  {
    const P = boot(canonFetch, { search: '?hall=opent1' });
    await settle();
    P.scripts[0].onerror();
    await settle();
    const err = P.doc.getElementById('error');
    ok(err && /rules .*not loaded/.test(err.textContent), 'feed: OpenT1 rule script fails to load → error screen, never unjudged items');
  }
  // 6. error screen + retry
  {
    let n = 0;
    const P = boot(() => (++n === 1 ? res(null, 503) : res(CANON)));
    await settle();
    const err = P.doc.getElementById('error');
    ok(err && /canon DB answered HTTP 503/.test(err.textContent) && P.count.textContent === '', 'feed: read failure → error screen naming the reason, counter blank');
    const code = err.all().find(e => e.tagName === 'CODE');
    ok(code && code.textContent === 'canon DB answered HTTP 503', 'feed: the reason is shown as text in <code>');
    ok(P.feed.querySelectorAll('.short').length === 1, 'feed: error screen shows no stale or invented short');
    const btn = err.all().find(e => e.classList.contains('retry'));
    btn.fire('click');
    ok(btn.disabled === true, 'feed: retry button disabled while re-reading (no double submit)');
    await settle();
    ok(P.feed.querySelectorAll('.short').length === 4 && !P.doc.getElementById('error'), 'feed: retry re-reads and renders the hall');
  }
  // 7. hall switch while the first read is still out: the late answer must not overwrite the new hall
  {
    const slow = deferred(); let n = 0;
    const P = boot(() => (++n === 1 ? slow.p : res(CANON)));
    const ins = P.halls.childNodes[1];
    const ev = ins.fire('click', { button: 0 });
    ok(ev.defaultPrevented && P.loc.search === '?hall=openinsurance', 'feed: tab click switches hall in place and writes ?hall=');
    await settle();
    ok(P.feed.querySelectorAll('.short').length === 3, 'feed: switched hall renders');
    slow.resolve({ ok: true, status: 200, json: () => Promise.resolve(CANON) });
    await settle();
    ok(P.feed.querySelectorAll('.short').length === 3 && P.feed.querySelectorAll('.short')[0].all().some(e => e.classList.contains('answer')),
      'feed: late answer for the old hall is dropped, not drawn over the new hall');
    const meta = P.halls.childNodes[2].fire('click', { metaKey: true });
    ok(!meta.defaultPrevented, 'feed: cmd/ctrl-click on a tab opens a new tab (not hijacked)');
  }
  // 8. ?s= deep link, scroll observer
  {
    const P = boot(canonFetch, { search: '?s=3', io: true });
    await settle();
    const secs = P.feed.querySelectorAll('.short');
    ok(secs[2].scrolledIntoView === 1 && P.count.textContent === '3 / 3', 'feed: ?s=3 opens at card 3 and the counter says 3 / 3');
    ok(!secs[2].classList.contains('armed') && secs[0].classList.contains('armed'), 'feed: only the opened short skips its entry animation');
    const io = P.ios[0];
    ok(io && io.seen.length === 4 && io.opts.root === P.feed, 'feed: every short and the end screen are observed');
    io.cb([{ isIntersecting: true, target: secs[1] }]);
    ok(P.count.textContent === '2 / 3' && P.loc.search === '?s=2' && secs[1].classList.contains('seen'), 'feed: scrolling to a short updates the counter and ?s=');
    io.cb([{ isIntersecting: true, target: secs[3] }]);
    ok(P.count.textContent === '' && P.loc.search === '', 'feed: end screen clears the counter and ?s=');
    io.cb([{ isIntersecting: false, target: secs[0] }]);
    ok(P.count.textContent === '', 'feed: a short leaving view changes nothing');
    const Q = boot(canonFetch, { search: '?s=99' });
    await settle();
    ok(Q.count.textContent === '1 / 3', 'feed: ?s= for a card not in the hall opens at the first short');
  }
  // 9. keys and language
  {
    const P = boot(canonFetch);
    await settle();
    ok(P.doc.key('ArrowDown').defaultPrevented && P.feed.scrolls.pop()[1].top === 800, 'feed: ArrowDown steps one screen down');
    P.doc.key('k'); ok(P.feed.scrolls.pop()[1].top === -800, 'feed: k steps one screen up');
    P.doc.key('PageDown'); ok(P.feed.scrolls.pop()[1].top === 800, 'feed: PageDown steps down');
    const n = P.feed.scrolls.length; P.doc.key('x'); ok(P.feed.scrolls.length === n, 'feed: other keys do nothing');
    const input = { closest: () => ({}) }; P.doc.key('j', input); ok(P.feed.scrolls.length === n, 'feed: keys typed into an input are not stolen');
    P.lang.fire('click');
    ok(P.body.className === 'zh' && P.html.lang === 'zh-Hant' && P.loc.search === '?lang=zh', 'feed: language toggle → 繁中, writes ?lang=zh');
    P.lang.fire('click');
    ok(P.body.className === 'en' && P.html.lang === 'en' && P.loc.search === '', 'feed: toggle back → EN, removes ?lang');
    const Z = boot(canonFetch, { search: '?lang=zh' });
    ok(Z.body.className === 'zh' && Z.html.lang === 'zh-Hant', 'feed: ?lang=zh opens in 繁中');
  }
  // 10. a label OpenShort does not know (OpenT1 adds a fourth) must not leave the feed blank
  {
    const loose = { itemProblems: (it) => (it && it.title ? [] : ['x']) };
    const P = boot(() => res({ items: [t1({ label: 'confirmed' })] }), { search: '?hall=opent1', rules: loose });
    const errs = []; const onRej = (e) => errs.push(e); process.on('unhandledRejection', onRej);
    await settle(); await tick();
    process.removeListener('unhandledRejection', onRej);
    const shown = P.feed.querySelectorAll('.short').length;
    knownBug(shown > 0 && !/class="sk /.test(P.feed.innerHTML), 'unknown truth label from OpenT1 → render throws (' + (errs[0] && errs[0].message) + '), feed left blank (' + shown + ' sections) with no error shown');
  }
  // 11. feed shows best score first (conv-579); the counter and ?s= follow the shown order, not the card no
  {
    const old = card(1, {}); old.body = old.body.replace('2026 年 11 月 1 日', '2019 年 1 月 1 日');
    const body = { tables: { cards: [old, card(2, { degree: 4 })] } };
    const P = boot(() => res(body), { search: '?s=1' });
    await settle();
    const secs = P.feed.querySelectorAll('.short');
    ok(secs.map(s => s.id).join() === 's2,s1,end', 'feed: highest pick score is drawn first: ' + secs.map(s => s.id).join());
    ok(P.count.textContent === '2 / 2' && secs[1].scrolledIntoView === 1, 'feed: ?s=1 finds card 1 at its ranked place, counter 2 / 2');
    ok(secs[2].all().find(e => e.classList.contains('src')).href === '#s2', 'feed: "From the top" points at the top-ranked short');
  }
  // --- coverage burn 2026-12-21 (second run): recovery, tab and key edge paths ---
  // 12. a retry that fails again leaves a working retry button, not a dead end
  {
    let n = 0;
    const P = boot(() => (++n < 3 ? res(null, 500 + n) : res(CANON)));
    await settle();
    const retry = () => P.doc.getElementById('error').all().find(e => e.classList.contains('retry'));
    retry().fire('click'); await settle();
    ok(/HTTP 502/.test(P.doc.getElementById('error').textContent) && !retry().disabled, 'feed: second failure shows the new reason and a live retry button');
    ok(P.feed.childNodes.length === 1, 'feed: repeated failures do not stack error screens');
    retry().fire('click'); await settle();
    ok(P.feed.querySelectorAll('.short').length === 4, 'feed: third read succeeds and renders');
  }
  // 13. OpenT1 rule script: retry after a network failure asks for it again; one load serves many visits
  {
    const P = boot(canonFetch, { search: '?hall=opent1' });
    await settle();
    P.scripts[0].onerror(); await settle();
    P.doc.getElementById('error').all().find(e => e.classList.contains('retry')).fire('click');
    ok(P.scripts.length === 2, 'feed: retry after the rule script failed requests it again');
    P.win.OpenT1Alarm = T1_RULES; P.scripts[1].onload(); await settle();
    ok(P.feed.querySelectorAll('.short').length === 3, 'feed: OpenT1 hall recovers once its rules load');
    P.halls.childNodes[0].fire('click', { button: 0 }); await settle();
    P.halls.childNodes[2].fire('click', { button: 0 }); await settle();
    ok(P.scripts.length === 2 && P.feed.querySelectorAll('.short').length === 3, 'feed: coming back to OpenT1 reuses the loaded rules');
    const Q = boot(canonFetch, { search: '?hall=opent1' });
    await settle();
    Q.scripts[0].onload(); await settle(); // answered 200 but defined no OpenT1Alarm (broken deploy)
    Q.doc.getElementById('error').all().find(e => e.classList.contains('retry')).fire('click'); await settle();
    knownBug(Q.scripts.length === 2, 'OpenT1 rule script that loads but defines nothing is cached as "no rules" → "Read again" never re-requests it (' + Q.scripts.length + ' request), only a page reload recovers');
  }
  // 14. hall tabs: current tab, card position and language across a switch
  {
    const P = boot(canonFetch, { search: '?s=2&lang=zh', io: true });
    await settle();
    const n = P.fetched.length, same = P.halls.childNodes[0].fire('click', { button: 0 });
    await settle();
    ok(same.defaultPrevented && P.fetched.length === n && P.loc.search === '?s=2&lang=zh', 'feed: clicking the current hall neither re-reads nor loses your place');
    P.halls.childNodes[1].fire('click', { button: 0 });
    ok(/class="sk /.test(P.feed.innerHTML) && P.count.textContent === '', 'feed: hall switch shows the skeleton and clears the counter while reading');
    await settle();
    ok(P.loc.search === '?lang=zh&hall=openinsurance' && P.body.className === 'zh', 'feed: hall switch drops ?s=, keeps the language: ' + P.loc.search);
    ok(P.count.textContent === '1 / 2', 'feed: new hall opens at its first short, not at the old hall\'s ?s=');
    ok(P.halls.childNodes.length === 3 && P.halls.childNodes.filter(a => a.getAttribute('aria-current')).map(a => a.dataset.hall).join() === 'openinsurance', 'feed: exactly one tab marked current after a switch');
    ['ctrlKey', 'shiftKey'].forEach(k => ok(!P.halls.childNodes[0].fire('click', { button: 0, [k]: true }).defaultPrevented, 'feed: ' + k + ' click on a tab is left to the browser'));
    const Q = boot(canonFetch);
    await settle();
    Q.lang.fire('click');
    knownBug(/lang=zh/.test(Q.halls.childNodes[1].href), 'after the 繁中 toggle the hall tab links are stale (' + Q.halls.childNodes[1].href + ') → a hall opened in a new tab falls back to English');
  }
  // 15. OpenT1 deep link by item id; an old #s hash does not survive a language toggle
  {
    const P = boot(canonFetch, { search: '?hall=opent1&s=b', rules: T1_RULES });
    await settle();
    const b = P.doc.getElementById('sb');
    ok(b && b.scrolledIntoView === 1 && P.count.textContent === '2 / 2', 'feed: ?s=<OpenT1 id> opens that item');
    P.loc.hash = '#s1'; P.lang.fire('click');
    ok(P.loc.hash === '' && P.loc.search === '?hall=opent1&s=b&lang=zh', 'feed: language toggle keeps hall and card, drops a stale #s hash');
  }
  // 16. browser shortcuts belong to the browser
  {
    const P = boot(canonFetch);
    await settle();
    const ev = { key: 'k', metaKey: true, ctrlKey: true, target: P.body, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    P.doc.listeners.keydown.forEach(f => f(ev));
    knownBug(!ev.defaultPrevented, 'feed key handler ignores modifiers → Cmd/Ctrl+K and Cmd/Ctrl+J browser shortcuts are swallowed and scroll the feed');
  }
};
