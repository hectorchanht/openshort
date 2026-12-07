/* OpenShort core — cuts shorts from the OpenSchool canon DB. No build, no dependencies.
 *
 * Rules (from the founding brief; test.js fails if any breaks):
 *  - OpenShort owns no copy of the canon. It reads the one canon DB (CANON_URL, owned by
 *    hectorchanht/openteacher, built by canon/ingest.mjs) on every load.
 *  - A short is cut from a card's own words only: its one-line hook, its first caveat
 *    ("the catch"), its source and its truth label. Nothing is written or rephrased here.
 *  - Every short carries exactly one truth label, derived from the card text. When the card
 *    does not say, the label is "unlabelled" — never guessed.
 *  - Every short is a door: it links to its full card in its hall. A card with no door,
 *    no hook or no source is not shown, and the feed says how many were skipped and why.
 * Exposes window.OpenShort and module.exports for tests.
 */
(function (root) {
  'use strict';

  var CANON_URL = 'https://raw.githubusercontent.com/hectorchanht/openteacher/main/public/canon/canon.json';

  var LABELS = {
    preprint:   { en: 'Preprint · not peer-reviewed', zh: '預印本 · 未經同行評審', cls: 'lbl-preprint' },
    reviewed:   { en: 'Published · peer-reviewed',    zh: '已刊登 · 同行評審',     cls: 'lbl-reviewed' },
    unlabelled: { en: 'Unlabelled in the canon',      zh: 'Canon 未標',           cls: 'lbl-unlabelled' }
  };

  // Halls with a feed. door(card) → URL of the full card in its hall.
  // Doors are keyed by canon card id; a card missing here is skipped, not linked to a guess.
  var HALLS = {
    openpaper: {
      en: 'OpenPaper', zh: '論文館',
      home: 'https://openpaper.dawnstudio.app/',
      doors: {
        'openpaper/content-pack-v1#1': 'ai-rewrites-own-weights',
        'openpaper/content-pack-v1#2': 'quantum-correlated-errors',
        'openpaper/content-pack-v1#3': 'fusion-lh-threshold',
        'openpaper/content-pack-v1#4': 'perovskite-evidence-llm',
        'openpaper/content-pack-v1#5': 'car-t-microbiota',
        'openpaper/content-pack-v1#6': 'sleep-memory-interneurons',
        'openpaper/content-pack-v1#7': 'cold-gas-giant',
        'openpaper/content-pack-v1#8': 'rescene-earth-system'
      },
      door: function (card) {
        var slug = this.doors[card.id];
        return slug ? 'https://openpaper.dawnstudio.app/papers/' + slug : null;
      }
    }
  };

  function field(body, name) {
    var m = new RegExp('^- \\*\\*' + name + '：\\*\\*\\s*(.+)$', 'm').exec(body);
    return m ? m[1].trim() : '';
  }

  // Paragraphs whose bold lead-in label was stripped in the canon copy ("**** text").
  function strippedParas(body) {
    var out = [], re = /^\*\*\*\* (.+)$/gm, m;
    while ((m = re.exec(body))) out.push(m[1].trim());
    return out;
  }

  function limits(body) {
    var m = /^\*\*限制：\*\*\s*(.+)$/m.exec(body);
    return m ? m[1].trim() : '';
  }

  // First https URL on the source line, cut at the first character a URL cannot hold here
  // (full-width brackets and punctuation follow URLs in the canon text).
  function sourceUrl(line) {
    var m = /https:\/\/[^\s（）()，,；;「」]+/.exec(line || '');
    return m ? m[0] : null;
  }

  function labelOf(body) {
    if (/preprint|未經同行評審/i.test(limits(body))) return 'preprint';
    if (/刊登/.test(field(body, '日期'))) return 'reviewed';
    return 'unlabelled';
  }

  // The catch: the first caveat clause that says more than the label already says.
  function catchOf(body) {
    var parts = limits(body).split(/[。；]/);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (p && !/preprint|同行評審/i.test(p)) return p;
    }
    return '';
  }

  // One card → { short } or { problems }.
  function cut(card, hall) {
    var h = HALLS[hall], problems = [];
    var body = (card && card.body) || '';
    var paras = strippedParas(body);
    var s = {
      id: card && card.id,
      hall: hall,
      no: card && card.no,
      title: card && card.title,
      titleEn: field(body, '論文原題'),
      field: field(body, '領域'),
      date: field(body, '日期'),
      hook: paras[0] || '',
      catchLine: catchOf(body),
      label: labelOf(body),
      source: sourceUrl(field(body, '來源')),
      door: h ? h.door(card || {}) : null
    };
    if (!h) problems.push('hall has no feed: ' + hall);
    if (!s.title) problems.push('no title');
    if (!s.hook) problems.push('no hook line');
    if (!s.source) problems.push('no source URL');
    if (!s.door) problems.push('no door to the full card');
    return problems.length ? { problems: problems } : { short: s };
  }

  // canon DB → { shorts, skipped:[{id, problems}], total }
  function cutHall(canon, hall) {
    var cards = (canon && canon.tables && canon.tables.cards) || null;
    if (!Array.isArray(cards)) throw new Error('canon DB has no tables.cards — its format changed');
    var shorts = [], skipped = [], mine = cards.filter(function (c) { return c && c.hall === hall; });
    mine.forEach(function (c) {
      var r = cut(c, hall);
      if (r.short) shorts.push(r.short); else skipped.push({ id: c.id, problems: r.problems });
    });
    shorts.sort(function (a, b) { return String(a.no).localeCompare(String(b.no), 'en', { numeric: true }); });
    return { shorts: shorts, skipped: skipped, total: mine.length };
  }

  // Reads the canon. Never rejects: failure is { ok:false, error } and the page must show it.
  function load(hall, fetchImpl) {
    var f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) return Promise.resolve({ ok: false, error: 'no fetch available' });
    return f(CANON_URL, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('canon DB answered HTTP ' + r.status);
      return r.json();
    }).then(function (canon) {
      var res = cutHall(canon, hall);
      if (!res.shorts.length) throw new Error('canon DB has no cuttable cards for ' + hall);
      res.ok = true; res.generatedAt = canon.generated_at || null;
      return res;
    }).catch(function (e) {
      return { ok: false, error: String((e && e.message) || e) };
    });
  }

  var api = { CANON_URL: CANON_URL, LABELS: LABELS, HALLS: HALLS, cut: cut, cutHall: cutHall, load: load,
    labelOf: labelOf, catchOf: catchOf, sourceUrl: sourceUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OpenShort = api;
})(typeof window !== 'undefined' ? window : this);
