---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (F2, F7)
repo: hectorchanht/openshort
---

# shorts.js: missing guards and parsing bugs

All reproduced by `node test.js`:

1. `HALLS[name]` is a bare lookup, so `?hall=toString` is taken as a hall (`shorts.js:233`, `:293`; `feed/index.html:141`). `signalValue` at `:112` already uses `hasOwnProperty`: do the same.
2. The insurance source `card.urls[0]` is not checked (`shorts.js:206`); `javascript:` would reach the Source link. Accept https only, as the paper hall does.
3. `sourceUrl` keeps a trailing `。` and runs through `、` (`shorts.js:169`).
4. One OpenT1 item with an unparseable date breaks the order of score-tied items (`shorts.js:276`).

## Done when
- The five KNOWN BUG checks (`test.js:207`, `:208`, `:240`, `:277`; `test-feed.js:164`) are plain `ok()` checks and pass.
- `node test.js --live` still passes.
