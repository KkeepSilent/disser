# Sign in with Google

`/login` and `/auth/signup` have a "Sign in with Google" button. There is no separate registration: the first Google sign-in creates the learning account automatically ($25,000 balance, role user); later sign-ins open the same account. No email confirmation is needed.

The server runs the OAuth flow with PKCE through Supabase Auth, closes the Supabase session immediately and issues only the site's own httpOnly session cookie. A Google email that matches an existing confirmed email account is linked to it by Supabase.

## What is left to do

1. **Google Cloud Console:** create an OAuth client (Web application). Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`. Fill in the consent screen (privacy and terms links, scopes `openid`, `email`, `profile`) and publish the app.
2. **Supabase → Authentication → Providers → Google:** enable it and paste the Client ID and Client Secret.
3. **Supabase → Authentication → URL Configuration → Redirect URLs:** add `https://<site>/api/auth/google/callback`, `http://localhost:3000/api/auth/google/callback` and `http://127.0.0.1:3000/api/auth/google/callback`.
4. **Supabase → SQL Editor:** apply `supabase/migrations/20261215120000_google_oauth_accounts.sql`.
5. **Vercel:** no new variables; check `SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

Until this is done, the button returns to `/login` with "Google sign-in is not configured yet."

Full step-by-step guide, troubleshooting and limitations (in Russian): [google-auth.md](../ru/google-auth.md).

[Русский](../ru/google-auth.md) — переключиться на русский
