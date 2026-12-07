// node test.js          — offline seams (fixtures)
// node test.js --live   — also reads the real canon DB, cuts the OpenPaper hall, and checks every
//                         door (full card) and source URL answers. CI runs --live on push and daily.
'use strict';
const fs = require('fs');
const path = require('path');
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
  const home = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  ok(/href="\/feed\/"/.test(home), 'home page links the feed');
  ok(/<h1>OpenShort<\/h1>/.test(home) && /END GOAL/.test(home), 'founding page kept (h1, END GOAL)');
  ok(/First feed live/.test(home) && /第一批 feed 已上線/.test(home), 'STATUS states the first feed is live (EN + 繁中)');
}

// --- live -----------------------------------------------------------------------
async function live() {
  const res = await S.load('openpaper');
  ok(res.ok, 'live canon DB reads: ' + (res.error || 'ok'));
  if (!res.ok) return;
  ok(res.skipped.length === 0, 'live: no OpenPaper card skipped: ' + JSON.stringify(res.skipped));
  ok(res.shorts.length === res.total && res.total >= 8, 'live: every OpenPaper card cut (' + res.shorts.length + '/' + res.total + ')');
  for (const s of res.shorts) {
    const d = await fetch(s.door).then(r => r.ok ? r.text() : '').catch(() => '');
    // The hall's fallback page lists every title, so match the door page's own <title>, not the body.
    const t = (/<title>([^<]*)<\/title>/.exec(d) || [])[1] || '';
    ok(s.titleEn && t.indexOf(s.titleEn.slice(0, 30)) === 0, 'live door opens the right full card: ' + s.door + ' → ' + t);
    const src = await fetch(s.source, { method: 'GET', redirect: 'follow', headers: { 'user-agent': 'openshort-test' } }).then(r => r.status).catch(e => String(e));
    ok(src === 200 || src === 403, 'live source answers: ' + s.source + ' → ' + src);
  }
}

(async () => {
  await loadSeams();
  if (process.argv.includes('--live')) await live();
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
