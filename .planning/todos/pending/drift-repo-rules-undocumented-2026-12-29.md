---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (F6)
repo: hectorchanht/openshort
---

# Write down the repo rules a contributor must know

There is no CLAUDE.md, and the README file list omits 13 files. Follow `~/.claude/claude-md-standard.md`. Rules to record:

- A new site file answers 404 until it is on the allowlist (`exclude` in `_routes.json`, or run the shared `dawn-publish` sync).
- Header and footer: edit `dawn-chrome.json`, then `node scripts/dawn-chrome.mjs sync`. Never edit the generated blocks.
- `.smoke/check-site.py` and the analytics module are vendored: change the canonical copy.
- Buttons come from `buttons.css`.
- A new KNOWN BUG gets a pending todo in the same commit, and becomes `ok()` when fixed.
- Tests to run: `node test.js`, `--live`, `tools/mutation-check.py`.

## Done when
- CLAUDE.md holds these rules.
- Both READMEs list the missing files, or point to CLAUDE.md for them.
- `node test.js` passes: CLAUDE.md must not be published.
