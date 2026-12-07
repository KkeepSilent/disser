# Access

## Login

- Demo account: `edu` / `123`
- Session stored in httpOnly cookie
- Anonymous requests to `/api/trades`, `/api/auth/me`, `/api/users` → 401

## Admin API

Protected by `ADMIN_API_KEY` header:

| Endpoint | Access |
|---|---|
| `GET /api/users` | `x-admin-key` required |
| `POST /api/users` | `x-admin-key` required |
| `DELETE /api/users/:id` | `x-admin-key` required |
| `POST /api/demo/reset` | `x-admin-key` required |

[Русский](../ru/auth.md) — переключиться на русский

