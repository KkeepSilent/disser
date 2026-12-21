# Project state

Baseline: 2026-12-21. This document records known requirements and reported progress, not an audit of the repository.

## Reported or established
- Product name: MarketLab.
- Stack direction: Next.js + Supabase.
- Master's dissertation web app was reported operational at https://disser-omega.vercel.app/ (current availability not verified).
- User reports that seven new currencies were added to storage; exact symbols and implementation require verification.
- Core product direction: education, virtual trading, portfolio, tests and AI assistance.

## Requirements to verify against current code
| Area | Requirement / next work |
|---|---|
| Wallet/trading | Make all supported storage currencies tradable; eliminate duplicate asset entries and balances |
| Profile | Metrics, achievements, activity streak, daily rewards |
| B2B | Separate class practice, teacher notes about student trades, private class lessons |
| Telegram | One-to-one account link, portfolio/price updates and tournament alerts |
| AI | Educational tutor, asset analysis, scalable request limits |

Do not label any item completed until confirmed by repository inspection and suitable checks.

## Current priorities
1. Keep the existing dissertation deliverable stable.
2. Verify and unify storage/trading currencies and balance handling.
3. Clarify and implement class isolation and teacher/student access.
4. Verify the remaining feature status, then schedule follow-up work.

## Update protocol
After a task, record only meaningful verified changes: status, brief evidence (path/test/migration), next blocker. Remove superseded entries instead of accumulating chat transcripts. Never copy full code into this document.
