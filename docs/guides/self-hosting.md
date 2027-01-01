# Self-hosting Family Planz

familyplanz.com stays the public version (Vercel + Neon). This guide is the extra option: run your own copy at home, in containers, for your family. Nothing here changes the Vercel build.

## What you get

- `Dockerfile`: builds a standalone Node server (SvelteKit adapter-node, `ADAPTER=node`). It listens on **port 3000** and answers `GET /api/health`.
- `docker-compose.selfhost.yml`: `app` + `db` (Postgres 16) + `cron` (scheduler sidecar). The app binds `127.0.0.1:3000` (`APP_PORT` changes the host side); put a reverse proxy in front.
- `.env.selfhost.example`: every setting name, no values.
- Migrations run by themselves when the app starts.

## Run it

```sh
cp .env.selfhost.example .env.selfhost      # fill in; openssl rand -hex 32 for each secret
docker compose -f docker-compose.selfhost.yml --env-file .env.selfhost up -d --build
```

Without compose: `docker build -t family-planz .`, then run the image with `DATABASE_URL` and the settings below. `ORIGIN` must equal the public URL (SvelteKit's CSRF check compares it), and a proxy in front should send `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host` (compose sets `PROTOCOL_HEADER` and `HOST_HEADER` for the last two). Caddy does this by default:

```
planz.example.ts.net {
	reverse_proxy 127.0.0.1:3000
}
```

## Settings (names only)

Required: `SITE_URL`, `DATABASE_URL` (compose builds it from `POSTGRES_PASSWORD`), `BETTER_AUTH_SECRET` (signs session cookies), `EMAILSECRET`, `CRON_SECRET`, `NOREPLYEMAIL`, plus `ORIGIN` (compose copies `SITE_URL`).

Optional: `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_LABEL`, `RESEND_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CEREBRAS_API_KEY`, `CEREBRAS_MODEL`, `FCM_SERVICE_ACCOUNT_JSON`, `CRON_REMINDERS`, `APP_PORT`.

`SITE_URL` is the public origin (no trailing slash). It is used for links in mail and the OIDC redirect URI. Unset (Vercel), the old per-environment origins apply.

## Sign-in with Authentik (OIDC)

Set `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` and `/login` shows a button (`OIDC_LABEL`).

In Authentik: create an OAuth2/OpenID provider + application, client type **Confidential**, redirect URI `SITE_URL/login/oidc/callback` (strict), scopes `openid email profile`. `OIDC_ISSUER` is the provider's issuer, e.g. `https://sso.example/application/o/<slug>` (the app fetches `<issuer>/.well-known/openid-configuration`).

How it behaves: authorization-code flow with PKCE; the person is read from `userinfo`. An existing account with the same email signs in; an unknown email creates an account (Authentik decides who may reach the application, so restrict it there). A provider that reports `email_verified: false` is refused. Existing password and email-code sign-in keep working next to it.

This is hand-written in the `access` module, not better-auth's generic OAuth plugin: sessions here are the app's own, and better-auth is not wired in.

## Scheduled jobs

Vercel Cron (`vercel.json`) does not exist at home, so the `cron` service runs `scripts/selfhost-cron.mjs`: `/api/cron/cleanup` Mondays 04:00 UTC and `/api/cron/tasks-sweep` daily 05:00 UTC, the same endpoints and times as `vercel.json`. `CRON_REMINDERS=1` also calls `/api/cron/reminders` every 5 minutes (needs VAPID keys); off by default because web reminders run in the open tab and Android uses local alarms. Keep the script in step with `vercel.json`.

Known quirk: the sidecar authenticates with the `x-cron-secret` header, not `Authorization: Bearer`. The request pipeline treats any Bearer header on `/api/*` as a personal API token and answers 401 for a `CRON_SECRET`, so a Bearer-only caller (which is what Vercel Cron sends) gets refused. Worth checking on the hosted deployments; not changed here.

## Files, email, push

- **File storage:** none needed. The app stores no uploads; everything is in Postgres. (`BLOB_READ_WRITE_TOKEN` in the old `.env.example` is unused by the code.) Back up the `pgdata` volume (see `backup-restore.md`).
- **Email:** only the Resend HTTP API is supported. Without `RESEND_API_KEY`, nothing is mailed: email-code sign-in, password reset and email invites do not work. With OIDC that is fine for sign-in; invite by share link or add people through the provider.
- **Web push:** needs `VAPID_*`. **Android push:** needs a Firebase project (`FCM_SERVICE_ACCOUNT_JSON`) and an app built with its properties; without it Android works but gets no push.
- **Natural-language quick-add:** `CEREBRAS_API_KEY`; without it a built-in regex parser is used.

## Android

- **Choose the server in the app:** sign-in screen -> Advanced -> Server address; enter e.g. `planz.example.ts.net`, save, close and reopen the app. Blank restores familyplanz.com. The phone must reach the address (join the tailnet).
- **Build-time default:** `-PfpApiBaseUrl=https://planz.example.ts.net/` changes the built-in default.
- **Sign-in on the phone today:** password, or paste an API token (Settings -> API tokens on the web). **SSO in the app is not wired yet.** The server half exists: `GET /login/oidc?client=android` runs the same flow and ends by redirecting to `com.familyplanz.app://oidc?token=fp_...`; the app still needs the deep-link handler and a "Sign in with SSO" button that stores that token.
- **F-Droid repo:** the public repo at familyplanz.com/fdroid/repo is unchanged and the image leaves the generated `static/fdroid` APKs out (see `.dockerignore`). A self-hosted copy that wants to serve its own repo can remove those lines; the repo's address and fingerprint are fixed at publish time (`fdroid-repo.md`). The app installed from the public repo can point at your server with the setting above.

## Still pointing at familyplanz.com

Marketing and legal pages (contact address, privacy text), the calendar `.ics` UID domain, the Android in-app "web origin" for family links, the PWA manifests and icons, and the geocoder `User-Agent` contact string are left as they are.
