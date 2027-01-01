// The tiny fake DOM shared by test-feed.js and test-theme.js: only what the page scripts touch, no dependencies.
'use strict';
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

module.exports = { El, Txt };
