# openshort

**[繁體中文](README.md) | [English](README.en.md)**

OpenShort — addicted to knowledge. Live at https://openshort.dawnstudio.app/ · feed at https://openshort.dawnstudio.app/feed/

## Files
- `index.html` — the founding page (END GOAL / ROADMAP / STATUS, EN / 繁中).
- `feed/index.html` — the feed: full-screen vertical shorts, swipe / arrow keys / j k. URL = state (`?hall=openpaper|openinsurance|opent1`, `?s=<card no>`, `?lang=zh`).
- `shorts.js` — OpenShort core: reads the canon DB, cuts each card into a short, scores each pick (recent + profound). No build, no dependencies.
- `test-fixtures/alarm-rules-stub.js` — offline stand-in for OpenT1's rule; `--live` runs the real one.
- `test.js` — `node test.js` (offline seams) · `node test.js --live` (reads the real canon DB, opens every door and source). CI runs `--live` on every push and daily.
- `tools/mutation-check.py` — runbook for new tests: add a `(file, old, new)` row that breaks the behaviour, then `python3 tools/mutation-check.py`; every row must say CAUGHT. Works on temp copies, never on your tree.

## Where the shorts come from
OpenShort owns no copy of the canon. On every load it reads the one OpenSchool canon DB:
`https://raw.githubusercontent.com/hectorchanht/openteacher/main/public/canon/canon.json`
(owner: `hectorchanht/openteacher`, built only by `canon/ingest.mjs`). If the read fails, the feed shows the error and a retry — never a stale or invented short.

A short is the card's own words: its one-line hook, its first caveat ("the catch"), its source URL and its truth label. Nothing is rewritten.

## Halls in the feed
- **OpenPaper** (canon) — door `openpaper.dawnstudio.app/papers/<slug>`.
- **OpenInsurance** (canon) — hook = the card's own question, answer = its own gist, "applies to" = its jurisdiction line; door `openinsurance.dawnstudio.app/#d-<id>`. Label is `unlabelled` while the canon strips its chips (`label_status`); the live test fails when the canon restores them, so the rule gets wired then. Every short says "education, not advice".
- **OpenT1** (not canon) — read live from `opent1.dawnstudio.app/alarm.json`; which items may show is decided by OpenT1's own `alarm.js` `itemProblems` (loaded from opent1.dawnstudio.app), labels passed through as OpenT1 set them. Door `opent1.dawnstudio.app/#alarm` (OpenT1 has no per-item page).
- Not yet: OpenLaw (8 canon cards vs 6 anchored cards on its page — no one-to-one map), OpenHealth (`#card-<id>` anchors exist; map + caveat rule next), OpenBible (hall site shows no cards).

## Rules the tests enforce
- Truth label per short, derived from the card: `preprint` (caveat says preprint / 未經同行評審), `reviewed` (date line says 刊登), else `unlabelled` — never guessed. A preprint caveat wins over a 刊登 claim.
- Every short is a door: `HALLS.<hall>.doors` maps canon card id → its full card in the hall. A card with no door, hook or source is skipped and the feed's last screen names it.
- Live: every OpenPaper card is cut, every door's `<title>` is that paper, every source answers.

## Order: recent and profound (Dawn conv-579)
Every short carries `pick = { recency, profundity, score, basis }` and the feed shows the highest score first (ties keep card order). `pickScore` mirrors the shared Dawn scorer (agent-board `tools/content-pick/score.js`): recency = half-life decay of the card's first written date (papers 180 d, OpenT1 7 d; undated = evergreen 0.5, said in the basis); profundity = the card's own truth label (evidence) and canon link degree (links) — never guessed. The board's assurance probe `content-pick-evals` reads the live feed every 15 min: a short with no scores, out of score order, or a mirror that drifted from the shared scorer goes red.

## Adding a hall
Add it to `HALLS` in `shorts.js` with a `door(card)` that returns the card's full page in its hall, extend the parsing if the hall's card format differs, add fixtures + live checks in `test.js`.
