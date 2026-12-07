# Deployment

## GitHub Pages

Documentation is hosted on GitHub Pages from the root of the repository.

In Settings → Pages, select **Deploy from a branch**, branch `main`, folder `/(root)`. The root `index.md` serves Russian documentation at `/disser/`; `en/index.md` serves English documentation at `/disser/en/`. After editing `docs/ru/README.md` or `docs/en/README.md`, run `node scripts/prepare-pages.mjs` and commit the regenerated pages. Jekyll settings are in `_config.yml`; the repository README stays separate. The Next.js application is deployed to Vercel separately.

## Vercel

Application can be deployed to Vercel. Required environment variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `ADMIN_API_KEY`
- `CRON_SECRET`
- `DEMO_USERNAME`
- `DEMO_BALANCE`

[Русский](../ru/deployment.md) — переключиться на русский

