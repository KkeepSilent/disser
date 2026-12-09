# Deployment

## GitHub Pages

Documentation is hosted on GitHub Pages from the root of the repository.

In Settings → Pages, select **Deploy from a branch**, branch `main`, folder `/(root)`. The root `index.md` serves Russian documentation at `/disser/`; `en/index.md` serves English documentation at `/disser/en/`. After editing `docs/ru/README.md` or `docs/en/README.md`, run `cargo run --bin prepare-pages` and commit the regenerated pages. Jekyll settings are in `_config.yml`.

## Application

The application is one binary. Build the container with `docker build -t trademind .` and run it on any container or long-running-process host (Fly.io, Render, Railway, a VPS). Environment variables:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`)
- `CRON_SECRET`
- `DEMO_USERNAME`
- `DEMO_BALANCE`
- `HOST`, `PORT`

Schedule a daily `GET /api/demo/reset` with `Authorization: Bearer $CRON_SECRET` to reset the demo balance.

[Русский](../ru/deployment.md) — переключиться на русский
