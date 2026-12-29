---
created: 2026-12-29
class: drift
severity: low
source: .planning/audits/drift-2026-12-29.md (F8)
repo: hectorchanht/openshort
---

# Move .cta and .retry onto buttons.css

`.cta` (`index.html:33`) and `.retry` (`feed/index.html:103`) redefine the `.btn.door` pill. Reuse `.btn.door` and keep only what differs (the busy state of `.retry`). Define `--ease` on the home page first. Load `impeccable` before the edit.

## Done when
- Neither page defines its own pill button.
- The retry button keeps its disabled state, spinner and progress bar.
