---
created: 2026-12-29
class: drift
severity: high
source: .planning/audits/drift-2026-12-29.md (F1)
repo: hectorchanht/openshort
---

# Home page: "No trackers" is false

The footer says "No trackers / 零追蹤器" (`dawn-chrome.json:14`, printed at `index.html:90`), but the page sends PostHog events. There is no opt-out on this site, and the one on dawnstudio.app/privacy only affects that origin.

Next step: replace the sentence with what is true (anonymous PostHog analytics, no cookies), run `node scripts/dawn-chrome.mjs sync`, and add an opt-out control that calls `DA.setOptOut`. Check whether other Dawn sites print the same sentence.

## Done when
- The footer text matches what the page sends, in EN and 繁中.
- A visitor can opt out on this site, and the choice survives a reload.
- Both KNOWN BUG checks (`test-home.js:157`, `:296`) are plain `ok()` checks.
