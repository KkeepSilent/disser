# Database

Supabase/PostgreSQL is the planned source of truth. This file describes logical data requirements; do not create parallel tables just because example entity names differ from the live schema.

## Logical entities
| Entity | Key requirements |
|---|---|
| User/profile | Auth identity, profile, roles |
| Asset | Canonical unique currency/asset identifier, supported trading/storage status |
| Wallet balance | Owner, asset, scope, amount; unique logical balance per combination |
| Trade/order | Owner, scope, asset/pair, side, quantity, execution price, status, time |
| Lesson/test/progress | Content, attempts, results, access requirements |
| Class/member | Class ownership, teacher/student role, membership status |
| Class content | Class scope and publication/access status |
| Teacher note | Class, author, intended student, related trade where applicable, creation time |
| Achievement/reward | Unique user/event eligibility and claim state |
| Telegram link | Unique application user and Telegram user; verification state |
| AI usage | User, allowance period, request accounting |

Use existing names, data types, IDs and migrations. Do not infer the schema from this list.

## Integrity
- Store virtual amounts using suitable exact numeric precision; avoid floating-point arithmetic for balances.
- Enforce asset uniqueness and a single authoritative balance per owner/asset/scope.
- Execute related balance and trade changes atomically. Reject insufficient available balance when applicable.
- Prevent duplicate rewards, trades or linking callbacks using constraints and idempotent operations.
- All class data must be scoped to its class; personal and class balances/trades cannot be mixed.

## Authorization
Enforce ownership and role membership in server mutations and database policies (RLS where applicable). Teachers access only their assigned class students' relevant activity. Students access their own scoped activity, assigned lessons and notes addressed to them, not classmates' data. A personal account must never expose another user's private information. Never expose service-role keys to the client.

## Changes
Inspect migrations, generated types, existing policies and data dependencies. Prefer additive, compatible migration plans; reconcile duplicates before adding uniqueness constraints. Test allowed AND denied access, transaction rollback, retries and concurrency. Do not perform destructive production changes without explicit approval.
