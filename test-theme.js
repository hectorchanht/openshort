// The light/dark switch of both pages, run offline: the inline theme script (before first paint and on click), the
// light palette, and the order of the shared language script. Called from test.js: require('./test-theme.js')(ok).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { El } = require('./test-fixtures/fake-dom.js');

const PAGES = ['index.html', 'feed/index.html'];
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const THEME = /<script data-dawn-theme="[^"]*">([\s\S]*?)<\/script>/;

// store: what localStorage holds, or 'throw' for a browser that blocks it.
function boot(code, store) {
  const blocked = () => { throw new Error('SecurityError'); };
  const localStorage = store === 'throw' ? { getItem: blocked, setItem: blocked }
    : { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const doc = { listeners: {} };
  const html = new El('html', doc), meta = new El('meta', doc);
  meta.setAttribute('content', '#0d0d12');
  Object.assign(doc, {
    documentElement: html,
    querySelector: (s) => (s === 'meta[name="theme-color"]' ? meta : null),
    addEventListener: (t, f) => { (doc.listeners[t] = doc.listeners[t] || []).push(f); }
  });
  const win = { document: doc, localStorage };
  win.window = win;
  vm.runInNewContext(code, win, { filename: 'inline theme script' });
  const click = (inside) => doc.listeners.click.forEach(f => f({ target: { closest: (s) => (s === inside ? {} : null) } }));
  return {
    press: () => click('[data-theme-toggle]'), pressOther: () => click('#langToggle'),
    state: () => [html.getAttribute('data-theme'), html.style.colorScheme, meta.getAttribute('content')].join()
  };
}
const DARK = 'dark,dark,#0d0d12', LIGHT = 'light,light,#f6f1e6';

// Hex custom properties of one theme: every :root block, plus the light block on top for light.
function palette(css, light) {
  const out = {}, take = (re) => [...css.matchAll(re)].forEach(b => [...b[1].matchAll(/(--[\w-]+):\s*([^;}]+)/g)].forEach(m => { out[m[1]] = m[2].trim(); }));
  take(/:root\{([^}]*)\}/g);
  if (light) take(/\[data-theme="light"\]\{([^}]*)\}/g);
  const value = (k) => { const v = /^var\((--[\w-]+)\)$/.exec(out[k] || ''); return v ? value(v[1]) : out[k]; };
  return value;
}
// WCAG 2 contrast ratio of two #rrggbb colours.
function contrast(a, b) {
  const lum = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// [text, background] as the pages pair them.
const BOTH = [['--text', '--bg'], ['--text', '--surface'], ['--muted', '--bg'], ['--accent-text', '--bg'], ['#1a0b06', '--accent']];
const PAIRS = {
  'index.html': BOTH.concat([['--accent-text', '--surface']]),
  'feed/index.html': BOTH.concat([['--muted', '--surface'], ['--bg', '--text'], ['--warn', '--bg'], ['--warn', '--surface'], ['--odd', '--bg'],
    ['--rumour', '--bg'], ['--unver', '--bg'], ['#0d1f15', '--ok-fill'], ['#071a2e', '--official-fill']])
};

module.exports = function themeTests(ok) {
  const code = PAGES.map(f => (THEME.exec(read(f)) || [])[1]);
  ok(code[0] && code[0] === code[1], 'theme: both pages carry the same theme script');

  // before first paint
  ok(boot(code[0], {}).state() === DARK, 'theme: first visit opens dark');
  ok(boot(code[0], { 'dawn-theme': 'light' }).state() === LIGHT, 'theme: a saved light theme is set before paint, with its browser bar colour');
  ok(boot(code[0], { 'dawn-theme': 'neon' }).state() === DARK, 'theme: an unknown saved value falls back to dark');

  // the button
  const store = {}, p = boot(code[0], store);
  p.pressOther();
  ok(p.state() === DARK && !('dawn-theme' in store), 'theme: a click elsewhere changes nothing');
  p.press();
  ok(p.state() === LIGHT && store['dawn-theme'] === 'light', 'theme: the button switches to light and saves it');
  ok(boot(code[0], store).state() === LIGHT, 'theme: the choice survives a reload and the hop to the other page');
  p.press();
  ok(p.state() === DARK && store['dawn-theme'] === 'dark', 'theme: the button switches back to dark');
  const q = boot(code[0], 'throw');
  q.press();
  ok(q.state() === LIGHT, 'theme: with storage blocked the button still works');
  q.press();
  ok(q.state() === DARK, 'theme: with storage blocked it also switches back');

  for (const f of PAGES) {
    const html = read(f), at = (s) => html.indexOf(s), body = at('<body');
    ok(at('name="theme-color"') !== -1 && at('name="theme-color"') < at('<script data-dawn-theme') && at('<script data-dawn-theme') < body, f + ': theme script runs in <head>, after the theme-color tag it updates');
    const btn = /<button[^>]*data-theme-toggle[^>]*>/g, found = html.match(btn) || [];
    ok(found.length === 1 && /type="button"/.test(found[0]) && /aria-label="[^"]+"/.test(found[0]), f + ': has one named theme button');

    // dawn-lang must run before the page's own script, and must press a button that exists
    const lang = /<script src="https:\/\/dawnstudio\.app\/lib\/dawn-lang\/v1\/dawn-lang\.js"([^>]*)>/.exec(html);
    ok(lang && lang.index < body && !/\b(defer|async)\b/.test(lang[1]) && /data-langs="en,zh"/.test(lang[1]), f + ': shared language script is in <head>, not deferred, and offers en + zh');
    const sel = /data-click="#([\w-]+)"/.exec(lang ? lang[1] : '');
    ok(sel && html.split('id="' + sel[1] + '"').length === 2, f + ': the language button it presses exists once');

    for (const light of [false, true]) {
      const color = palette(html, light);
      const weak = PAIRS[f].map(pair => [pair, contrast(...pair.map(c => (c[0] === '#' ? c : color(c))))]).filter(r => !(r[1] >= 4.5)).map(r => r[0].join(' on ') + ' ' + r[1].toFixed(2));
      ok(weak.length === 0, f + ': text reads at 4.5:1 or better in the ' + (light ? 'light' : 'dark') + ' theme: ' + weak.join('; '));
      ok(color('--bg') === (light ? '#f6f1e6' : '#0d0d12'), f + ': the browser bar colour equals the ' + (light ? 'light' : 'dark') + ' page background');
    }
  }
};
