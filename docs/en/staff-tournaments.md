# Staff roles, enquiries, leaderboard and tournaments

S40–S46, 16 December 2026.

- Admin manages staff, lessons, enquiries and all tournaments. Learner-management API also requires the server `ADMIN_API_KEY` via `x-admin-key`; an unset key denies access. The key is held only in React state when entered in the dashboard.
- Moderator edits lessons and reads learner accounts, without changing balances or deleting users.
- Organiser creates and manages their own tournaments. Support reads and closes enquiries.
- Staff role changes and disabling revoke existing sessions. Self-deletion/disabling/demotion and removal of the final active administrator are blocked. Multiple administrator accounts are now supported.
- Enquiries have active/closed filters and 20-item pagination; the public message form is unchanged.
- `/leaderboard` is learner-authenticated, ordered by balance, closed-trade net P&L, then latest profitable close; usernames and virtual totals are shown, never emails or credentials. Ineligible Auth users are excluded through a private helper without granting direct access to Auth tables.
- `/tournaments` lists active/upcoming/past events using UTC dates and literal case-insensitive title search. Learners can register once or cancel. Registration for past events is blocked. Organisers edit their own events; admins manage all. Scoring, fees and prizes are outside this specification.
- Navigation is Simulator → Tournaments → Learning. Clicking the username/balance opens the account.
- Rewards now match all ten achievements: the original three milestones plus seven agreed cosmetic rewards, with no extra cash grants. Profile theme comes from the database, not browser storage. Default language follows `navigator.language`, with explicit choices preserved.
- Card previews replace loading text; the 404 uses an ASCII cat holding a dollar coin and a localised home link.

Migrations were applied to the connected database. Redeploy Vercel with server-only `ADMIN_API_KEY`. Role, tournament, account and reward checks pass; Opera capture failed, so visual acceptance remains manual. See [the full Russian report and proposed next tasks](../ru/staff-tournaments.md).
