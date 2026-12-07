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
 *  - A hall outside the canon (OpenT1) is read from its owner's own feed on every load, and the
 *    owner's own rule (OpenT1's alarm.js itemProblems) decides which items may be shown.
 *    OpenShort never re-judges or upgrades another product's truth label.
 * Exposes window.OpenShort and module.exports for tests.
 */
(function (root) {
  'use strict';

  var CANON_URL = 'https://raw.githubusercontent.com/hectorchanht/openteacher/main/public/canon/canon.json';
  // OpenT1 owns its feed and its truth rule; OpenShort reads both live, keeps no copy.
  var ALARM_URL = 'https://opent1.dawnstudio.app/alarm.json';
  var ALARM_RULES_URL = 'https://opent1.dawnstudio.app/alarm.js';

  var LABELS = {
    preprint:   { en: 'Preprint · not peer-reviewed', zh: '預印本 · 未經同行評審', cls: 'lbl-preprint' },
    reviewed:   { en: 'Published · peer-reviewed',    zh: '已刊登 · 同行評審',     cls: 'lbl-reviewed' },
    unlabelled: { en: 'Unlabelled in the canon',      zh: 'Canon 未標',           cls: 'lbl-unlabelled' },
    // OpenT1's own three labels, passed through as OpenT1 set them.
    official:   { en: 'Official',                     zh: '官方',                 cls: 'lbl-official' },
    rumour:     { en: 'Rumour',                       zh: '傳聞',                 cls: 'lbl-rumour' },
    unverified: { en: 'Unverified',                   zh: '未證實',               cls: 'lbl-unverified' }
  };

  // Halls with a feed. door(card) → URL of the full card in its hall.
  // Doors are keyed by canon card id; a card missing here is skipped, not linked to a guess.
  var HALLS = {
    openpaper: {
      en: 'OpenPaper', zh: '論文館', kind: 'canon', format: 'paper',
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
    },
    openinsurance: {
      en: 'OpenInsurance', zh: '保險館', kind: 'canon', format: 'dissection',
      home: 'https://openinsurance.dawnstudio.app/',
      // Education, not advice: said on every short of this hall (the hall's own rule).
      note: { en: 'Education, not advice. No product is sold here.', zh: '教育，唔係建議。呢度唔賣任何產品。' },
      // Each dissection is an article id="d-<id>" on the hall page.
      doors: {
        'openinsurance/content-pack-v1#1': 'what-insurance-is',
        'openinsurance/content-pack-v1#2': 'how-much-cover',
        'openinsurance/content-pack-v1#3': 'term-vs-whole',
        'openinsurance/content-pack-v1#4': 'medical-fine-print',
        'openinsurance/content-pack-v1#5': 'critical-illness-definitions',
        'openinsurance/content-pack-v1#6': 'why-claims-are-refused',
        'openinsurance/content-pack-v1#7': 'why-premiums-rise',
        'openinsurance/content-pack-v1#8': 'legacy-beneficiaries'
      },
      door: function (card) {
        var id = this.doors[card.id];
        return id ? 'https://openinsurance.dawnstudio.app/#d-' + id : null;
      }
    },
    opent1: {
      en: 'OpenT1', zh: 'T1 警報', kind: 'alarm',
      home: 'https://opent1.dawnstudio.app/',
      note: { en: 'A fan product; not affiliated with T1.', zh: '粉絲產品；與 T1 無關聯。' },
      // OpenT1 has no per-item page: every item lives in its Alarm section.
      door: function () { return 'https://opent1.dawnstudio.app/#alarm'; }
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

  // An OpenInsurance canon card: "**** <question>", "**** <answer>", ..., "**** <where>｜來源：<url>".
  // Its truth-label chips are stripped in the canon copy (label_status), so the label is
  // "unlabelled" until the canon restores them — never guessed from the text.
  function cutDissection(card, h) {
    var body = (card && card.body) || '';
    var paras = strippedParas(body).filter(function (p) { return !/來源：/.test(p); });
    var srcLine = (/^\*\*\*\* (.*來源：.*)$/m.exec(body) || [])[1] || '';
    var where = (/^(.*?)｜來源：/.exec(srcLine) || [])[1] || '';
    return {
      id: card && card.id, hall: card && card.hall, no: card && card.no, title: card && card.title,
      titleEn: '', field: where.trim(), date: '',
      hook: paras[0] || '',
      answer: paras[1] || '',
      catchLine: '',
      label: 'unlabelled',
      labelStatus: (card && card.label_status) || '',
      source: (card && Array.isArray(card.urls) && card.urls[0]) || sourceUrl(srcLine),
      door: h.door(card || {})
    };
  }

  function cutPaper(card, h) {
    var body = (card && card.body) || '';
    var paras = strippedParas(body);
    return {
      id: card && card.id,
      hall: card && card.hall,
      no: card && card.no,
      title: card && card.title,
      titleEn: field(body, '論文原題'),
      field: field(body, '領域'),
      date: field(body, '日期'),
      hook: paras[0] || '',
      catchLine: catchOf(body),
      label: labelOf(body),
      source: sourceUrl(field(body, '來源')),
      door: h.door(card || {})
    };
  }

  // One card → { short } or { problems }.
  function cut(card, hall) {
    var h = HALLS[hall], problems = [];
    if (!h || h.kind !== 'canon') return { problems: ['hall has no canon feed: ' + hall] };
    var s = h.format === 'dissection' ? cutDissection(card, h) : cutPaper(card, h);
    s.hall = hall;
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

  // OpenT1 alarm.json → { shorts, skipped, total }. rules = OpenT1's own alarm.js API: an item
  // its itemProblems() rejects is skipped and named, exactly as OpenT1's own page drops it.
  function cutAlarm(data, rules) {
    if (!rules || typeof rules.itemProblems !== 'function') throw new Error('OpenT1 rules (alarm.js) not loaded');
    var items = data && data.items;
    if (!Array.isArray(items)) throw new Error('OpenT1 alarm.json has no items — its format changed');
    var h = HALLS.opent1, shorts = [], skipped = [];
    items.forEach(function (it, i) {
      var id = (it && it.id) || ('item ' + i);
      var problems = rules.itemProblems(it);
      if (problems.length) { skipped.push({ id: id, problems: problems }); return; }
      shorts.push({
        id: id, hall: 'opent1', no: id, title: '',
        titleEn: '', field: it.topic === 'faker' ? 'Faker' : 'T1', date: it.date,
        hook: { en: it.title.en, zh: it.title.zh }, answer: '', catchLine: '',
        label: it.label, source: it.source, door: h.door(it)
      });
    });
    shorts.sort(function (a, b) { return Date.parse(b.date) - Date.parse(a.date); });
    return { shorts: shorts, skipped: skipped, total: items.length };
  }

  function getJson(f, url, what) {
    return f(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(what + ' answered HTTP ' + r.status);
      return r.json();
    });
  }

  // Reads the hall's source. Never rejects: failure is { ok:false, error } and the page must show it.
  // rules: OpenT1's alarm.js API (browser: window.OpenT1Alarm), only for the opent1 hall.
  function load(hall, fetchImpl, rules) {
    var f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) return Promise.resolve({ ok: false, error: 'no fetch available' });
    var h = HALLS[hall];
    if (!h) return Promise.resolve({ ok: false, error: 'no such hall: ' + hall });
    var p = h.kind === 'alarm'
      ? getJson(f, ALARM_URL, 'OpenT1 feed').then(function (data) {
          var res = cutAlarm(data, rules || root.OpenT1Alarm);
          if (!res.shorts.length) throw new Error('OpenT1 feed has no showable items');
          res.generatedAt = data.updated || null; return res;
        })
      : getJson(f, CANON_URL, 'canon DB').then(function (canon) {
          var res = cutHall(canon, hall);
          if (!res.shorts.length) throw new Error('canon DB has no cuttable cards for ' + hall);
          res.generatedAt = canon.generated_at || null; return res;
        });
    return p.then(function (res) { res.ok = true; return res; }).catch(function (e) {
      return { ok: false, error: String((e && e.message) || e) };
    });
  }

  var api = { CANON_URL: CANON_URL, ALARM_URL: ALARM_URL, ALARM_RULES_URL: ALARM_RULES_URL,
    LABELS: LABELS, HALLS: HALLS, cut: cut, cutHall: cutHall, cutAlarm: cutAlarm, load: load,
    labelOf: labelOf, catchOf: catchOf, sourceUrl: sourceUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OpenShort = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
