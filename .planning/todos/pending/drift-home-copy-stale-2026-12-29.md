---
created: 2026-12-29
class: drift
severity: medium
source: .planning/audits/drift-2026-12-29.md (F5)
repo: hectorchanht/openshort
---

# Home page: roadmap and coverage claims are out of date

`index.html:83` still says "founding brief in preparation" above two shipped steps. `index.html:80` says every card in every hall cuts into shorts; today that is 16 of 111 canon cards, plus OpenT1. State the goal as a goal and the current coverage as fact, in EN and 繁中.

## Done when
- No sentence on the page claims more than the feed does.
- `.smoke/check-site.py` still finds the ROADMAP section.
