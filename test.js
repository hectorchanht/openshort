// node test.js          — offline seams (fixtures)
// node test.js --live   — also reads the real canon DB and OpenT1's live feed + rules, cuts every hall,
//                         and checks every door (full card) and source URL answers. CI runs --live on push and daily.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const S = require('./shorts.js');

let failed = 0, passed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.error('FAIL ' + name); } }

// --- fixtures -----------------------------------------------------------------
function card(no, over) {
  const body = over && over.body != null ? over.body : [
    '## 卡 ' + no + ' — 題',
    '',
    '- **論文原題：** Paper ' + no,
    '- **領域：** 物理',
    '- **日期：** ' + ((over && over.date) || '2026 年 11 月 1 日'),
    '- **來源：** arXiv:2611.0000' + no + ' — https://arxiv.org/abs/2611.0000' + no + 'v1（某團隊）',
    '',
    '**** 一句講晒 ' + no + '。',
    '',
    '**** 第二段。',
    '**限制：** ' + ((over && over.limits) || 'preprint，未經同行評審。樣本好細；只做咗模擬。'),
  ].join('\n');
  return Object.assign({ id: 'openpaper/content-pack-v1#' + no, hall: 'openpaper', no: String(no), title: '題 ' + no }, over, { body });
}
const canon = (cards) => ({ generated_at: '2026-12-06T00:00:00Z', tables: { cards } });

// --- the cut --------------------------------------------------------------------
{
  const r = S.cutHall(canon([card(2), card(1), card(10, { id: 'openpaper/x#10' }),
    Object.assign(card(3), { hall: 'openlaw' })]), 'openpaper');
  ok(r.total === 3, 'only the asked hall is cut');
  ok(r.shorts.map(s => s.no).join() === '1,2', 'shorts ordered by card number');
  ok(r.skipped.length === 1 && /no door/.test(r.skipped[0].problems.join()), 'card with no door is skipped and says why');
  const s = r.shorts[0];
  ok(s.hook === '一句講晒 1。', 'hook is the card\'s own first line, word for word');
  ok(s.source === 'https://arxiv.org/abs/2611.00001v1', 'source URL is cut before full-width brackets: ' + s.source);
  ok(s.door === 'https://openpaper.dawnstudio.app/papers/ai-rewrites-own-weights', 'door points into the full card in its hall');
  ok(s.catchLine === '樣本好細', 'the catch skips the clause the label already says: ' + s.catchLine);
  ok(s.titleEn === 'Paper 1', 'english paper title read from the card');
}

// --- truth labels ---------------------------------------------------------------
ok(S.labelOf(card(1).body) === 'preprint', 'preprint wording → preprint');
ok(S.labelOf(card(1, { date: '2026 年 11 月 13 日（Physical Review Letters 刊登）', limits: '理論加模擬。' }).body) === 'reviewed', '刊登 in the date line → peer-reviewed');
ok(S.labelOf(card(1, { limits: '主要證據嚟自老鼠實驗。' }).body) === 'unlabelled', 'card silent on review status → unlabelled, never guessed');
ok(S.labelOf(card(1, { date: '2026（期刊刊登）', limits: 'preprint，未經同行評審。' }).body) === 'preprint', 'a preprint caveat wins over a 刊登 claim (never over-claim)');
Object.keys(S.LABELS).forEach(k => ok(S.LABELS[k].en && S.LABELS[k].zh && S.LABELS[k].cls, 'label ' + k + ' has en, zh and a class'));

// --- broken cards are never shown blank ----------------------------------------
{
  const r = S.cutHall(canon([card(1, { body: '## 卡 1\n- **來源：** https://arxiv.org/abs/1\n**限制：** x' }),
    card(2, { body: '## 卡 2\n**** hook\n**限制：** x' })]), 'openpaper');
  ok(r.shorts.length === 0, 'card with no hook or no source is not shown');
  ok(r.skipped.length === 2 && /no hook/.test(r.skipped[0].problems) && /no source/.test(r.skipped[1].problems), 'each skip names its problem');
}
{
  let threw = false; try { S.cutHall({ cards: [] }, 'openpaper'); } catch (e) { threw = /format changed/.test(e.message); }
  ok(threw, 'canon DB format change throws (load turns it into a visible error)');
}

// --- load never rejects, never invents ------------------------------------------
async function loadSeams() {
  const okFetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(canon([card(1)])) });
  const r1 = await S.load('openpaper', okFetch);
  ok(r1.ok && r1.shorts.length === 1 && r1.generatedAt, 'load returns shorts on a good read');
  const r2 = await S.load('openpaper', () => Promise.resolve({ ok: false, status: 404 }));
  ok(!r2.ok && /404/.test(r2.error) && !r2.shorts, 'HTTP failure → error, no shorts');
  const r3 = await S.load('openpaper', () => Promise.reject(new Error('offline')));
  ok(!r3.ok && /offline/.test(r3.error), 'network failure → error value, not a rejection');
  const r4 = await S.load('openpaper', () => Promise.resolve({ ok: true, json: () => Promise.resolve(canon([])) }));
  ok(!r4.ok && /no cuttable/.test(r4.error), 'empty hall → error, not an empty feed');
  ok(S.CANON_URL === 'https://raw.githubusercontent.com/hectorchanht/openteacher/main/public/canon/canon.json', 'reads the one canon DB (owner: openteacher)');
}

// --- second hall: OpenInsurance (canon dissection format) ------------------------
function icard(no, over) {
  const body = (over && over.body != null) ? over.body : [
    '## 卡 ' + no + ' — 保險題 ' + no, '',
    '**** 問題 ' + no + '？', '',
    '**** 答案 ' + no + '。', '',
    '**** 長文。', '',
    '****', '- 細節。', '',
    '**** 香港／通用｜來源：某處 https://www.ia.org.hk/x' + no + ' ；另一處 https://example.org/y'
  ].join('\n');
  return Object.assign({ id: 'openinsurance/content-pack-v1#' + no, hall: 'openinsurance', no: String(no), title: '保險題 ' + no,
    label_status: 'stripped-in-copy', urls: ['https://www.ia.org.hk/x' + no] }, over, { body });
}
{
  const r = S.cutHall(canon([icard(2), icard(1), icard(9), card(1)]), 'openinsurance');
  ok(r.total === 3 && r.shorts.map(s => s.no).join() === '1,2', 'insurance hall cut alone, ordered');
  ok(r.skipped.length === 1 && /no door/.test(r.skipped[0].problems.join()), 'insurance card with no door is skipped, not guessed');
  const s = r.shorts[0];
  ok(s.hook === '問題 1？' && s.answer === '答案 1。', 'insurance hook = the card\'s own question, answer = its own gist, word for word');
  ok(s.field === '香港／通用', 'insurance short says where it applies: ' + s.field);
  ok(s.label === 'unlabelled', 'insurance label is "unlabelled" while the canon strips its chips — never guessed');
  ok(s.source === 'https://www.ia.org.hk/x1', 'insurance source = the card\'s first canon URL');
  ok(s.door === 'https://openinsurance.dawnstudio.app/#d-what-insurance-is', 'insurance door is the dissection anchor in its hall');
  const noUrls = S.cutHall(canon([icard(1, { urls: [] })]), 'openinsurance').shorts[0];
  ok(noUrls && noUrls.source === 'https://www.ia.org.hk/x1', 'insurance source falls back to the 來源 line');
  ok(S.HALLS.openinsurance.note && /not advice/.test(S.HALLS.openinsurance.note.en) && /唔係建議/.test(S.HALLS.openinsurance.note.zh), 'insurance shorts say: education, not advice');
  ok(Object.keys(S.HALLS.openinsurance.doors).length === 8, 'all eight dissections have a door');
}

// --- recent + profound (Dawn conv-579): every pick carries its scores, best first ------
{
  const NOW = '2026-12-20T00:00:00Z';
  // stale-but-easy (2019 preprint, no links) listed first; recent-profound (peer-reviewed, linked) must lead.
  const stale = card(1, { date: '2019 年 3 月 1 日', degree: 0 });
  const fresh = card(2, { date: '2026 年 12 月 12 日（Nature 刊登）', limits: '樣本細。', degree: 3 });
  const r = S.cutHall(canon([stale, fresh]), 'openpaper', NOW);
  ok(r.shorts.map(s => s.no).join() === '2,1', 'recent-profound short leads the stale-but-easy one: ' + r.shorts.map(s => s.no).join());
  ok(r.shorts.every(s => s.pick && [s.pick.recency, s.pick.profundity, s.pick.score].every(n => typeof n === 'number' && n >= 0 && n <= 1) && /recency: .*profundity: /.test(s.pick.basis)),
    'every short records recency, profundity, score and basis');
  ok((r.shorts[0].pick || {}).score > (r.shorts[1].pick || {}).score, 'shown order follows the recorded score');
  ok(/links=3/.test((r.shorts[0].pick || {}).basis) && /evidence=reviewed/.test((r.shorts[0].pick || {}).basis), 'profundity basis names the card\'s own signals');
  ok(S.cardDate('2026 年 11 月 16 日（v1）；11 月 18 日修訂（v2）') === '2026-11-16' && S.cardDate('冇日期') === null, 'card date = its first written date; none → undated, not guessed');
  const p = S.pickScore({ date: null, signals: { evidence: 'unlabelled' } }, { now: NOW });
  ok(p.recency === 0.5 && /undated/.test(p.basis), 'undated card gets the evergreen default and says so');
  ok(S.pickScore({ date: NOW, signals: {} }, { now: NOW }).score === null, 'no profundity signal → no score (flagged by the sweep), never invented');
}

// --- OpenT1 vertical: OpenT1's own rule decides ----------------------------------
const T1_RULES = require('./test-fixtures/alarm-rules-stub.js');
function t1(over) { return Object.assign({ id: 'a', topic: 't1', label: 'official', date: '2026-01-02', title: { en: 'E', zh: '中' }, source: 'https://lolesports.com/x' }, over); }
{
  const r = S.cutAlarm({ items: [t1({ id: 'old', date: '2025-01-01' }), t1({ id: 'new' }), t1({ id: 'fake', source: 'https://leaks.example/x' }), t1({ id: 'rum', label: 'rumour', source: 'https://reddit.com/x' })] }, T1_RULES);
  ok(r.total === 4 && r.shorts.length === 3, 'OpenT1 items cut: ' + r.shorts.length + '/' + r.total);
  ok(r.skipped.length === 1 && r.skipped[0].id === 'fake' && /official source/.test(r.skipped[0].problems.join()), 'fake-official item is skipped and named (OpenT1\'s rule), never shown');
  ok(r.shorts[0].id === 'new', 'OpenT1 shorts newest first');
  const rum = r.shorts.find(s => s.id === 'rum');
  ok(rum && rum.label === 'rumour', 'OpenT1 label passed through as OpenT1 set it — rumour stays rumour');
  ok(r.shorts[0].hook.en === 'E' && r.shorts[0].hook.zh === '中', 'OpenT1 hook is the item\'s own en + zh title');
  ok(r.shorts[0].door === 'https://opent1.dawnstudio.app/#alarm', 'OpenT1 door opens its Alarm');
  let threw = ''; try { S.cutAlarm({ items: [] }, null); } catch (e) { threw = e.message; }
  ok(/rules .*not loaded/.test(threw), 'no OpenT1 rules → error, never shown unjudged');
  threw = ''; try { S.cutAlarm({}, T1_RULES); } catch (e) { threw = e.message; }
  ok(/format changed/.test(threw), 'OpenT1 feed format change throws');
  ['official', 'rumour', 'unverified'].forEach(k => ok(S.LABELS[k] && S.LABELS[k].cls === 'lbl-' + k, 'OpenShort shows OpenT1 label ' + k));
  ok(S.ALARM_URL === 'https://opent1.dawnstudio.app/alarm.json' && S.ALARM_RULES_URL === 'https://opent1.dawnstudio.app/alarm.js', 'reads OpenT1\'s own feed and rules (owner: opent1)');
}
async function t1LoadSeams() {
  const data = { updated: '2026-11-30', items: [t1()] };
  const good = (u) => Promise.resolve({ ok: true, json: () => Promise.resolve(/alarm\.json$/.test(u) ? data : canon([])) });
  const r1 = await S.load('opent1', good, T1_RULES);
  ok(r1.ok && r1.shorts.length === 1 && r1.generatedAt === '2026-11-30', 'load(opent1) reads alarm.json and cuts it');
  const r2 = await S.load('opent1', good, null);
  ok(!r2.ok && /rules/.test(r2.error), 'load(opent1) without rules → visible error');
  const r3 = await S.load('opent1', () => Promise.resolve({ ok: true, json: () => Promise.resolve({ items: [t1({ source: 'https://leaks.example/x' })] }) }), T1_RULES);
  ok(!r3.ok && /no showable/.test(r3.error), 'OpenT1 feed with nothing showable → error, not an empty feed');
  const r4 = await S.load('nope', good);
  ok(!r4.ok && /no such hall/.test(r4.error), 'unknown hall → error');
}

// --- pages ----------------------------------------------------------------------
{
  const feed = fs.readFileSync(path.join(__dirname, 'feed', 'index.html'), 'utf8');
  ok(/<script src="\/shorts\.js"><\/script>/.test(feed), 'feed loads /shorts.js');
  ok(/og:image" content="https:\/\/openshort\.dawnstudio\.app\/og\.png"/.test(feed) && /twitter:card/.test(feed), 'feed has a link media card');
  ok(/og:url" content="https:\/\/openshort\.dawnstudio\.app\/feed\/"/.test(feed), 'feed og:url is its own URL');
  ok(/class="sk /.test(feed) && !/Loading…|載入中/.test(feed), 'feed loads with a skeleton, not a text placeholder');
  ok(/errorEl\(res\.error\)/.test(feed) && /retry/.test(feed), 'feed shows the read error with a retry');
  ok(/p\.set\('s',no\)/.test(feed) && /params\.get\('s'\)/.test(feed), 'URL = state: ?s=<card> written and read');
  ok(/prefers-reduced-motion/.test(feed), 'feed honours reduced motion');
  ok(/params\.get\('hall'\)/.test(feed) && /p\.set\('hall',h\)/.test(feed), 'URL = state: ?hall=<hall> read and written');
  ok(/HALL_ORDER=\['openpaper','openinsurance','opent1'\]/.test(feed) && /aria-current/.test(feed), 'feed offers the three halls as tabs');
  ok(/OpenShort\.ALARM_RULES_URL/.test(feed) && /load\(want,null,rules\)/.test(feed), 'OpenT1 shorts are judged by OpenT1\'s own alarm.js');
  ['lbl-official', 'lbl-rumour', 'lbl-unverified', 'lbl-preprint', 'lbl-reviewed', 'lbl-unlabelled'].forEach(c => ok(new RegExp('\\.' + c + '\\{').test(feed), 'feed styles label ' + c));
  const home = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  ok(/href="\/feed\/"/.test(home), 'home page links the feed');
  ok(/<h1>OpenShort<\/h1>/.test(home) && /END GOAL/.test(home), 'founding page kept (h1, END GOAL)');
  ok(/Step 2 shipped/.test(home) && /第二步已於/.test(home), 'STATUS states step 2 (second hall + OpenT1) shipped (EN + 繁中)');
  ok(/\/feed\/\?hall=openinsurance/.test(home) && /\/feed\/\?hall=opent1/.test(home), 'home page links each new hall');
}

// --- live -----------------------------------------------------------------------
// canada.ca's edge (Akamai) resets an HTTP/2 stream for a bare non-browser UA ("openshort-test" →
// ERR_HTTP2_STREAM_ERROR on node 26, whose fetch speaks h2); a Mozilla-compatible UA that still names
// this test gets 200. One UA for every source check.
const UA = 'Mozilla/5.0 (compatible; openshort-test; +https://openshort.dawnstudio.app)';
async function getStatus(url) {
  let last = '';
  for (let i = 0; i < 3; i++) {
    last = await fetch(url, { method: 'GET', redirect: 'follow', headers: { 'user-agent': UA } }).then(r => r.status).catch(e => String(e));
    if (last === 200 || last === 403) return last;
  }
  return last;
}
async function text(url) { return fetch(url, { cache: 'no-cache' }).then(r => r.ok ? r.text() : '').catch(() => ''); }
// Runs another product's plain no-build script (its own published rules) in a sandbox and returns its exports.
function runScript(src, file) { const m = { exports: {} }; vm.runInNewContext(src, { module: m, exports: m.exports, window: undefined, console }, { filename: file }); return m.exports; }

async function liveInsurance() {
  const res = await S.load('openinsurance');
  ok(res.ok, 'live: insurance hall cut: ' + (res.error || 'ok'));
  if (!res.ok) return;
  ok(res.skipped.length === 0 && res.shorts.length === res.total && res.total === 8, 'live: every OpenInsurance card cut (' + res.shorts.length + '/' + res.total + ') ' + JSON.stringify(res.skipped));
  const canonCards = (await fetch(S.CANON_URL).then(r => r.json())).tables.cards.filter(c => c.hall === 'openinsurance');
  ok(canonCards.every(c => /stripped|missing/.test(c.label_status || '') && !(c.labels || []).length),
    'live: canon still strips OpenInsurance labels — if this fails the canon restored them: wire a real label rule instead of "unlabelled"');
  const page = await text('https://openinsurance.dawnstudio.app/');
  ok(/<script[^>]+src="\/dissections\.js"/.test(page), 'live: insurance hall page loads its dissections');
  const D = runScript(await text('https://openinsurance.dawnstudio.app/dissections.js'), 'dissections.js');
  const html = D.renderHTML ? D.renderHTML('zh', new Date()) : '';
  for (const s of res.shorts) {
    const anchor = s.door.split('#')[1];
    ok(html.indexOf('id="' + anchor + '"') !== -1, 'live insurance door opens its dissection: ' + s.door);
    const src = await getStatus(s.source);
    ok(src === 200 || src === 403, 'live insurance source answers: ' + s.source + ' → ' + src);
  }
}

async function liveT1() {
  const rules = runScript(await text(S.ALARM_RULES_URL), 'alarm.js');
  ok(typeof rules.itemProblems === 'function', 'live: OpenT1 rules (alarm.js) load');
  const res = await S.load('opent1', null, rules);
  ok(res.ok, 'live: OpenT1 vertical cut: ' + (res.error || 'ok'));
  if (!res.ok) return;
  ok(res.skipped.length === 0 && res.shorts.length === res.total, 'live: every OpenT1 item cut (' + res.shorts.length + '/' + res.total + ') ' + JSON.stringify(res.skipped));
  const page = await text('https://opent1.dawnstudio.app/');
  ok(/id="alarm"/.test(page), 'live: OpenT1 door #alarm exists on its page');
  for (const src of [...new Set(res.shorts.map(s => s.source))]) {
    const st = await getStatus(src);
    ok(st === 200 || st === 403, 'live OpenT1 source answers: ' + src + ' → ' + st);
  }
}

async function live() {
  await liveInsurance();
  await liveT1();
  const res = await S.load('openpaper');
  ok(res.ok, 'live canon DB reads: ' + (res.error || 'ok'));
  ok(res.ok && res.shorts.every((s, i) => s.pick && typeof s.pick.score === 'number' && (!i || res.shorts[i - 1].pick.score >= s.pick.score)),
    'live: every OpenPaper short records its pick scores and the feed is in score order (conv-579)');
  if (!res.ok) return;
  ok(res.skipped.length === 0, 'live: no OpenPaper card skipped: ' + JSON.stringify(res.skipped));
  ok(res.shorts.length === res.total && res.total >= 8, 'live: every OpenPaper card cut (' + res.shorts.length + '/' + res.total + ')');
  for (const s of res.shorts) {
    const d = await fetch(s.door).then(r => r.ok ? r.text() : '').catch(() => '');
    // The hall's fallback page lists every title, so match the door page's own <title>, not the body.
    const t = (/<title>([^<]*)<\/title>/.exec(d) || [])[1] || '';
    ok(s.titleEn && t.indexOf(s.titleEn.slice(0, 30)) === 0, 'live door opens the right full card: ' + s.door + ' → ' + t);
    const src = await getStatus(s.source);
    ok(src === 200 || src === 403, 'live source answers: ' + s.source + ' → ' + src);
  }
}

(async () => {
  await loadSeams();
  await t1LoadSeams();
  if (process.argv.includes('--live')) await live();
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
