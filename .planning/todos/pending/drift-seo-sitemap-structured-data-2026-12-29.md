---
created: 2026-12-29
class: drift
severity: low
source: .planning/audits/drift-2026-12-29.md (F11)
repo: hectorchanht/openshort
---

# Add a sitemap and structured data

`/sitemap.xml` answers 404, and neither page has structured data (consistency template v1, conv-680). Add the sitemap to the allowlist in `_routes.json`, or it will still answer 404.

## Done when
- `/sitemap.xml` answers 200 and lists `/` and `/feed/`.
- Both pages carry valid JSON-LD.
