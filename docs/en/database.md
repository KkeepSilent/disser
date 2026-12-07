# Database

## Tables

| Table | Description |
|---|---|
| `app_users` | Users with balance and role |
| `app_sessions` | User sessions |
| `simulation_sessions` | Active simulation sessions with price path |
| `trades` | Trade journal |

## Key RPC Functions

| Function | Description |
|---|---|
| `get_live_state` | Returns live market state (one round-trip) |
| `place_trade` | Opens a trade atomically |
| `close_trade` | Closes a trade atomically |
| `reset_demo_account` | Resets demo balance to $25,000 |

## Row Level Security (RLS)

All tables are protected by RLS. Users can only access their own data. Admin endpoints (`/api/users*`) are protected by `ADMIN_API_KEY` header, not by RLS roles.

---

[Русский](../database.md) — переключиться на русский
