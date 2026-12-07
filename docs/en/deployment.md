# Deployment

## Hosting

Deployed on **Vercel** (serverless, Hobby plan).

- **Region:** Match your Supabase project region
- **Node:** `>=20 <25` (`.nvmrc` = 24)
- **Package manager:** pnpm 12.18.0 (`packageManager` in package.json)

## Environment Variables (Vercel)

| Variable | Visibility | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase publishable key |
| `SUPABASE_URL` | Server only | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Server only, secret | Supabase service role key |
| `ADMIN_API_KEY` | Server only, secret | Admin API access key |
| `CRON_SECRET` | Server only | Vercel cron secret |
| `DEMO_USERNAME` | Server only | Demo username (default: `edu`) |
| `DEMO_BALANCE` | Server only | Demo balance (default: `25000`) |

## Cron

Daily demo balance reset at 05:00 UTC:

```json
{
  "crons": [
    { "path": "/api/demo/reset", "schedule": "0 5 * * *" }
  ]
}
```

## Deployment Options

- **Option A:** `npx vercel@latest --prod` (CLI, no git)
- **Option B:** GitHub import (preview deploys on PR)

---

[Русский](../deployment.md) — переключиться на русский
