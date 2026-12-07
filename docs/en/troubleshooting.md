# Diagnostics

| Symptom | Cause | Solution |
|---|---|---|
| `EADDRINUSE` on port 3000 | Port occupied | Free port 3000 or stop existing `next start` |
| `503 DatabaseConfigurationError` | Missing `SUPABASE_SECRET_KEY` | Add to `.env.local` / Vercel env |
| `401` on `/api/trades` | Not authenticated | Log in with `edu` / `123` |
| `409 "Price changed"` | Stale price | Refresh page, retry with new price |
| Empty chart | No session data | Click "Restart" to create new session |
| Slow `GET /api/trades` | 3 round-trips to DB | Use `get_live_state` RPC (one round-trip) |

## Build Checks

```
corepack pnpm lint      → exit 0
corepack pnpm typecheck → exit 0
corepack pnpm build     → exit 0
```

---

[Русский](../troubleshooting.md) — переключиться на русский
