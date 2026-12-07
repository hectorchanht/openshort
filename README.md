# openshort

OpenShort — addicted to knowledge. Live at https://openshort.dawnstudio.app/ · feed at https://openshort.dawnstudio.app/feed/

## Files
- `index.html` — the founding page (END GOAL / ROADMAP / STATUS, EN / 繁中).
- `feed/index.html` — the feed: full-screen vertical shorts, swipe / arrow keys / j k. URL = state (`?s=<card no>`, `?lang=zh`).
- `shorts.js` — OpenShort core: reads the canon DB, cuts each card into a short. No build, no dependencies.
- `test.js` — `node test.js` (offline seams) · `node test.js --live` (reads the real canon DB, opens every door and source). CI runs `--live` on every push and daily.

## Where the shorts come from
OpenShort owns no copy of the canon. On every load it reads the one OpenSchool canon DB:
`https://raw.githubusercontent.com/hectorchanht/openteacher/main/public/canon/canon.json`
(owner: `hectorchanht/openteacher`, built only by `canon/ingest.mjs`). If the read fails, the feed shows the error and a retry — never a stale or invented short.

A short is the card's own words: its one-line hook, its first caveat ("the catch"), its source URL and its truth label. Nothing is rewritten.

## Rules the tests enforce
- Truth label per short, derived from the card: `preprint` (caveat says preprint / 未經同行評審), `reviewed` (date line says 刊登), else `unlabelled` — never guessed. A preprint caveat wins over a 刊登 claim.
- Every short is a door: `HALLS.<hall>.doors` maps canon card id → its full card in the hall. A card with no door, hook or source is skipped and the feed's last screen names it.
- Live: every OpenPaper card is cut, every door's `<title>` is that paper, every source answers.

## Adding a hall
Add it to `HALLS` in `shorts.js` with a `door(card)` that returns the card's full page in its hall, extend the parsing if the hall's card format differs, add fixtures + live checks in `test.js`.
