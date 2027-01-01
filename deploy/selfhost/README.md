# Family Planz for the Home Lab

These files are the source of Homecloud's `apps/family-planz/`. They follow the layout read from Homecloud's `apps/adguard` (compose.yaml, login.yaml, route.caddy) but have not been run through Homecloud's `scripts/check.sh` or deployed.

Copy into Homecloud: `compose.yaml`, `login.yaml`, `route.caddy`. Then, in Homecloud:

1. Build the image on the machine (`docker build -t family-planz:local .` from this repo, or pull a published tag) and set `FAMILY_PLANZ_IMAGE`.
2. Add the machine to `infra/machines.tf` and `enabled_machines`, fix the address in `route.caddy`, let `new-secrets.sh` create `PLANZ_*` and `POSTGRES_PASSWORD`, and list `https://planz.{$DOMAIN}` in the `vars /menu.html frames` line of `apps/front-door/routes/home.caddy`.
3. `scripts/deploy.sh family-planz` (front door first), then sign in as a member of "Family Planz users".

Notes: the image pins only by tag (no sha256 yet; `pin-images.sh` will warn). Memory is the limit on the box (plan Update 14): budget about 1 GB for app + db. Backups: add `dump.sh` using `apps/common/db.sh` (`dump_postgres machine app familyplanz familyplanz`) as the other apps do.
The Android app on the tailnet or LAN: Advanced > Server address `planz.<domain>`, then "Sign in with SSO".
