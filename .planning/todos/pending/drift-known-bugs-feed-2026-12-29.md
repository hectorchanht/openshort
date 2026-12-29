---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (F2)
repo: hectorchanht/openshort
---

# Feed page: four known bugs

All in `feed/index.html`, all reproduced by `node test.js`:

1. An unknown truth label from OpenT1 makes `render` throw and leaves the feed blank with no error (`:185`, `:192`). Fix this one first: it fails silently.
2. An OpenT1 rule script that loads but defines nothing is cached, so "Read again" never asks for it again (`:282`).
3. After the 繁中 toggle, hall tab links keep the old language (`:156-160`).
4. The key handler ignores modifiers, so Cmd/Ctrl+K and Cmd/Ctrl+J are swallowed (`:269-273`).

## Done when
- Each of the four KNOWN BUG checks in `test-feed.js` (`:266`, `:308`, `:327`, `:344`) is a plain `ok()` check and passes.
