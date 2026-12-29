---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (F3)
repo: hectorchanht/openshort
---

# Analytics module: 1.3.0 inlined, 1.5.0 canonical

`index.html:99-424` is an old copy of `hectorchanht/dawn-analytics` `browser/dawn-analytics.js`, and no workflow notices.

Next step: first fix the two bugs still in the canonical file: no restart after a back/forward-cache restore, and the query of a relative URL kept in error messages (`:219` there). Then re-sync here and check the copy in CI. Prefer a shared script URL over an inline copy if privacy and load time allow.

## Done when
- The copy matches the canonical file, and CI fails when it does not.
- The KNOWN BUG checks at `test-home.js:266` and `:305` are plain `ok()` checks and pass.
