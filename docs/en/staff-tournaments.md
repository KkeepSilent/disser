# Staff roles, enquiries, leaderboard and tournaments

S40–S46, 16 December 2026.

- Admin manages staff, lessons, enquiries and all tournaments. Learner-management API also requires the server `ADMIN_API_KEY` via `x-admin-key`; an unset key denies access. The key is held only in React state when entered in the dashboard.
- Moderator edits lessons and reads learner accounts, without changing balances or deleting users.
- Organiser creates and manages their own tournaments. Support reads and closes enquiries.
- Staff role changes and disabling revoke existing sessions. Self-deletion/disabling/demotion and removal of the final active administrator are blocked. Multiple administrator accounts are now supported.
- Enquiries have active/closed filters and 20-item pagination; the public message form is unchanged.
- `/leaderboard` is learner-authenticated, ordered by estimated personal equity (unavailable valuations are unranked), closed-trade net P&L, then latest profitable close; usernames and virtual totals are shown, never emails or credentials. Ineligible Auth users are excluded through a private helper without granting direct access to Auth tables.
- `/tournaments` lists active/upcoming/past events using UTC dates and literal case-insensitive title search. Learners can register once or cancel. Registration for past events is blocked. Organisers edit their own events; admins manage all. Scoring, fees and prizes are outside this specification.
- Navigation is Simulator → Tournaments → Learning. Clicking the username/balance opens the account.
- Rewards now match all ten achievements: the original three milestones plus seven agreed cosmetic rewards, with no extra cash grants. Profile theme comes from the database, not browser storage. Default language follows `navigator.language`, with explicit choices preserved.
- Card previews replace loading text; the 404 uses an ASCII cat holding a dollar coin and a localised home link.

Migrations were applied to the connected database. Redeploy Vercel with server-only `ADMIN_API_KEY`. Role, tournament, account and reward checks pass; Opera capture failed, so visual acceptance remains manual. See [the full Russian report and proposed next tasks](../ru/staff-tournaments.md).
## Tournament update, 17 December 2026

Administrators and organisers configure a description, prize pool in USD, ordered prize amounts, virtual/external/no-prize type and optional participant limit. Concurrent registration cannot exceed capacity. Organisers still manage only their own events.

Events last one UTC calendar day. Ranking uses net realised profit from trades opened during that day and no earlier than registration, and closed before the day's end. Ties use the earliest last profitable close (no profitable closes last), registration time, then UUID. No closed trades score zero. Prize-array index zero is first place; only existing places are paid. Unallocated pool funds are not redistributed. Dates/prizes cannot change once an event with participants has started.

The midnight UTC pg_cron job finalises past events, records results, credits virtual prizes and creates notifications in one transaction. Locked event rows and `settled_at` prevent duplicate awards. External prizes are not automatically paid. Finalised events cannot be edited or deleted via the interface. Prize credits are excluded from trading P&L.
