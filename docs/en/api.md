# API Reference

## Endpoints

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/trades` | Authenticated | Trades and session state |
| POST | `/api/trades` | Authenticated | Open a trade |
| POST | `/api/trades/:id/close` | Authenticated | Close a trade |
| POST | `/api/simulations/restart` | Authenticated | Restart simulation session |
| GET | `/api/market/live` | Authenticated | Live market state |
| POST | `/api/market/live` | Authenticated | Pause / resume / change speed |
| GET | `/api/auth/me` | Authenticated | Current user and balance |
| POST | `/api/auth/login` | Public | Login |
| POST | `/api/auth/logout` | Authenticated | Logout |
| GET | `/api/users` | Admin key only | List users |
| POST | `/api/users` | Admin key only | Create user |
| PATCH | `/api/users/:id` | Admin key only | Update user |
| DELETE | `/api/users/:id` | Admin key only | Delete user |
| POST | `/api/demo/reset` | Admin key only | Reset demo balance |

## Error Codes

| Code | Meaning |
|---|---|
| 400 | Bad request |
| 401 | Unauthenticated |
| 403 | Forbidden (insufficient rights) |
| 409 | Conflict (price changed, session stale) |
| 503 | Database configuration error |

---

[Русский](../api.md) — переключиться на русский
