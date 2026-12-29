---
created: 2026-12-29
class: drift
severity: low
source: .planning/audits/drift-2026-12-29.md (F10)
repo: hectorchanht/openshort
---

# CI: move the test workflow off Node 20

`.github/workflows/test.yml:14` uses Node 20, past end of life since April 2026; `dawn-publish.yml:18` uses 24. Use 24 in both.

## Done when
- `test` is green on Node 24, including `--live`.
- The Node 20 comment in `test-publish.js:13` is still accurate or corrected.
