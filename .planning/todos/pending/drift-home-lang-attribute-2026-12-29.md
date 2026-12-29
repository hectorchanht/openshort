---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (F2)
repo: hectorchanht/openshort
---

# Home page: the language toggle leaves <html lang="en">

In 繁中 the page is still announced as English, and analytics always reports `lang=en` (`index.html:96`). The feed page already sets it (`feed/index.html:151-154`): do the same.

## Done when
- The KNOWN BUG check at `test-home.js:295` is a plain `ok()` check and passes.
