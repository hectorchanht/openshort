// Offline stand-in for OpenT1's alarm.js itemProblems (the live test runs the real one from opent1.dawnstudio.app).
// Mirrors the one rule OpenShort depends on: "official" only from an official host; labels are the three OpenT1 labels.
'use strict';
const OFFICIAL = ['lolesports.com', 't1.gg', 'leagueoflegends.com', 'riotgames.com'];
module.exports = {
  itemProblems(it) {
    const p = [];
    if (!it || typeof it !== 'object') return ['not an object'];
    if (['official', 'rumour', 'unverified'].indexOf(it.label) === -1) p.push('label must be official, rumour or unverified');
    if (!it.title || !it.title.en || !it.title.zh) p.push('title needs en and zh');
    const host = (/^https:\/\/([^/]+)/.exec(it.source || '') || [])[1] || '';
    if (!host) p.push('source must be an https URL');
    if (it.label === 'official' && !OFFICIAL.some(h => host === h || host.endsWith('.' + h))) p.push('official label needs an official source');
    return p;
  }
};
