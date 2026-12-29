---
created: 2026-12-29
class: drift
severity: low
source: .planning/audits/drift-2026-12-29.md (F9)
repo: hectorchanht/openshort
---

# Tests: replace the two hand-written fake DOMs

`test-feed.js:18-51` and `test-home.js:17-31` each implement a small DOM. Compare jsdom and happy-dom, then use one as a dev dependency for both files. The site itself stays build-free. Check that `node_modules` and `package.json` are never published.

## Done when
- Both files use the library, with the same checks passing.
- `tools/mutation-check.py` still reports every row CAUGHT. It skips `node_modules` when copying, so adjust that.
