# MarketLab — instructions for coding agents

MarketLab is an educational trading simulator (Next.js + Supabase).
Follow existing code, confirmed requirements and applicable nested AGENTS.md files. Do not treat proposals or unverified status in docs as implemented features.

## Work with minimal context
- Read this file, identify the affected module(s), then consult only their docs via the table below.
- Locate code using targeted searches (e.g. rg); inspect relevant functions and small file ranges first.
- Do not scan the whole repository, reread unchanged files without need, or load unrelated documentation.
- Read architecture/database docs only for cross-module, data, auth, or security changes. Read PROJECT_STATE.md for status and ROADMAP.md for planning.
- Expand scope when dependencies, security or correctness require it. Never skip essential checks to save tokens.

| Task | Read |
|---|---|
| Trading, orders, market selection | docs/modules/trading.md |
| Positions, valuation, history | docs/modules/portfolio.md |
| Currency balances, storage | docs/modules/wallet.md |
| Lessons, tests, access to practice | docs/modules/education.md |
| Classes, teachers, student feedback | docs/modules/b2b.md |
| Profile, streak, rewards | docs/modules/achievements.md |
| Telegram linking, notifications | docs/modules/telegram.md |
| AI tutor, analysis quota | docs/modules/ai-assistant.md |

## Implementation
- Make the smallest complete change satisfying the task; reuse existing code and conventions.
- Do not refactor unrelated modules, introduce paid services or add blockchain without an explicit requirement.
- Preserve one source of truth for personal balances across trading and wallet. Keep class trading and balances isolated from personal accounts.
- Validate mutations server-side; enforce permissions at the database/API boundary. Never expose secrets or private student data.
- Prefer atomic transactions where balances, orders or rewards change. Prevent double execution.
- Ask about genuinely ambiguous product decisions; do not invent schema names, currencies, prices or deployed features.

## Validation and handoff
- Run focused tests/lint/type checks first; broaden checks for shared code, migrations, auth or money-like flows.
- Inspect the final diff. Avoid verbose command output; surface relevant errors and never hide failed tests.
- Update only documentation whose requirements, verified status or architecture actually changed.
- Final response: change summary, affected files or modules, validation results, blockers. No full code dumps unless requested.
