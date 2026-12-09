# Diagnostics

| Symptom | Cause | Solution |
|---|---|---|
| Port 3000 cannot be opened | Port occupied | Stop the other server or set `PORT` |
| `503` "Supabase is not configured" | Missing `SUPABASE_URL` or `SUPABASE_SECRET_KEY` | Add to `.env.local` / host environment |
| `401` on `/api/trades` | Not authenticated | Log in with `edu` / `123` |
| `403` "cross-site request" | `Origin` does not match `Host`, or plain http off localhost | Use https, or `localhost`/`127.0.0.1` locally |
| `409 "Price changed"` | Stale price | Wait for a fresh price and retry |
| Empty chart | No session data | Click "Restart" to create a new session |

[Русский](../ru/troubleshooting.md) — переключиться на русский
