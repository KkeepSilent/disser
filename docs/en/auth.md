# Access and Security

## Login

- Demo account: `edu` / `123` (bcrypt hash in Supabase)
- Session stored in httpOnly cookie (TTL 7 days)
- Anonymous requests to `/api/trades`, `/api/auth/me`, `/api/users` → **401**

## Roles

| Role | Description |
|---|---|
| `user` | Can trade, view own journal. `edu` has this role. |
| `admin` | Can manage users via `/api/users*` with `x-admin-key`. |
| `moderator` | Can view users (optional, if implemented in code). |

`edu` does **not** get administrative rights automatically. Role `user`.

## Admin API

Protected by `ADMIN_API_KEY` header (`x-admin-key`), not by user role:

| Endpoint | Access |
|---|---|
| `GET /api/users` | `x-admin-key` required |
| `POST /api/users` | `x-admin-key` required |
| `DELETE /api/users/:id` | `x-admin-key` required |
| `POST /api/demo/reset` | `x-admin-key` required |

## Vercel Limitation

Stop-losses only trigger while the browser tab is open (no permanent server process on Vercel).

---

[Русский](../auth.md) — переключиться на русский
