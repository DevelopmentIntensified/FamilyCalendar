# Plan: OAuth 2.1 for the MCP server (phase 2)

Status: planned, not started. Phase 1 (personal API tokens on `/api/mcp`) is
live: `docs/guides/mcp.md`, issue #324.

Goal: an MCP client (Claude Desktop/Code, claude.ai connectors) connects with
only the URL `https://www.familyplanz.com/api/mcp`. On first 401 it discovers
the auth server, registers itself, sends the user to a FamilyPlanz consent
page, and receives a user-bound access token. Spec: MCP Authorization
(2025-06-18) = OAuth 2.1 + RFC 9728 (protected-resource metadata) + RFC 8414
(auth-server metadata) + RFC 7591 (dynamic client registration) + PKCE S256 +
RFC 8707 (resource indicators).

FamilyPlanz is both the resource server and the authorization server (same
origin). No third-party IdP.

## 1. Discovery

- `GET /.well-known/oauth-protected-resource` (also `/.well-known/oauth-protected-resource/api/mcp`):
  `{ "resource": "<origin>/api/mcp", "authorization_servers": ["<origin>"], "bearer_methods_supported": ["header"], "scopes_supported": ["mcp"] }`
- `GET /.well-known/oauth-authorization-server`:
  `issuer`, `authorization_endpoint: /oauth/authorize`, `token_endpoint: /api/oauth/token`,
  `registration_endpoint: /api/oauth/register`, `revocation_endpoint: /api/oauth/revoke`,
  `response_types_supported: ["code"]`, `grant_types_supported: ["authorization_code","refresh_token"]`,
  `code_challenge_methods_supported: ["S256"]`, `token_endpoint_auth_methods_supported: ["none"]`,
  `scopes_supported: ["mcp"]`.
- `src/hooks.server.ts` `bearerUnauthorized()` adds
  `resource_metadata="<origin>/.well-known/oauth-protected-resource"` to the
  `WWW-Authenticate` challenge (one-line change; test in hooks.server.test.ts).
- Origin from `url.origin` so test.familyplanz.com and prod each advertise themselves.

## 2. Tables (new migration `sql/migrations/026_oauth.sql`)

DDL is **owner-run** (AGENTS.md): record in `sql/migrations/`, bundle in
`src/lib/server/db/migrations/scripts.ts` (parity gate), drizzle models in
`schema.ts`. Agents do not execute it.

```sql
CREATE TABLE IF NOT EXISTS oauth_clients (
  id text PRIMARY KEY,                 -- client_id, random 24 bytes base64url
  name text NOT NULL,                  -- client_name from registration (display only)
  redirect_uris text[] NOT NULL,       -- exact-match list; https or http://localhost/127.0.0.1 only
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash text PRIMARY KEY,          -- sha256 of the code; plaintext never stored
  client_id text NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,        -- S256 only
  resource text NOT NULL,
  expires_at timestamptz NOT NULL,     -- now() + 60s, single use (DELETE ... RETURNING)
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS oauth_grants (
  id text PRIMARY KEY,
  client_id text NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_hash text NOT NULL UNIQUE,    -- sha256(access token)
  access_expires_at timestamptz NOT NULL,   -- 1h
  refresh_hash text NOT NULL UNIQUE,   -- sha256(refresh token), rotated on every use
  refresh_expires_at timestamptz NOT NULL,  -- 30d sliding
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS oauth_grants_user_idx ON oauth_grants(user_id);
```

Tokens reuse the `apiTokens.ts` idiom: `randomBytes(32).toString('base64url')`
with a prefix (`fpo_` access, `fpr_` refresh), SHA-256 at rest, never logged.

## 3. Endpoints

| Route                                 | Notes                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/oauth/register`            | RFC 7591, public clients only (`token_endpoint_auth_method: none`). Validate redirect URIs (https, or loopback http). Rate limit `clientKey(request,'oauth-register')` 10/h. Returns `client_id`.                                                                                                                                                                                       |
| `GET /oauth/authorize` (page)         | Params: `response_type=code`, `client_id`, `redirect_uri` (exact match), `code_challenge` + `code_challenge_method=S256` (required), `state`, `resource` (must equal `<origin>/api/mcp`), `scope`. Not signed in → `/login?redirect=` (open-redirect-safe helper exists, #246). **Anonymous Accounts cannot consent** (must Claim first — CONTEXT.md).                                  |
| `POST /oauth/authorize` (form action) | Consent page: "<client name> wants to manage your FamilyPlanz tasks, events, groceries and meals." Allow → insert `oauth_codes`, 302 to `redirect_uri?code&state`. Deny → `error=access_denied`. CSRF: SvelteKit form-action origin check + session cookie.                                                                                                                             |
| `POST /api/oauth/token`               | `grant_type=authorization_code`: consume code (single use, not expired), verify PKCE `S256(code_verifier) == code_challenge`, redirect_uri + client_id + resource match → issue access + refresh. `grant_type=refresh_token`: rotate (old refresh hash replaced; reuse of an old one revokes the grant). Form-encoded body; the `/api/*` origin check already allows Origin-less calls. |
| `POST /api/oauth/revoke`              | RFC 7009; always 200.                                                                                                                                                                                                                                                                                                                                                                   |
| Account page                          | New "Connected apps" list beside API tokens (`AccountApiTokensSection` pattern): client name, created, last used, Revoke.                                                                                                                                                                                                                                                               |

## 4. Resource-server side

`hooks.server.ts`: when the Bearer value starts with `fpo_`, resolve through
`getUserForOAuthAccessToken()` (hash lookup, not expired, not revoked, and the
grant's resource = `/api/mcp`); otherwise the existing `getUserForApiToken()`.
OAuth access tokens are accepted **only on `/api/mcp`** (audience binding,
RFC 8707) — a token minted for MCP must not unlock the rest of `/api/*`.
Expired token → `401` with `error="invalid_token"` so clients refresh.

## 5. Tests (TDD order)

1. Discovery JSON shapes + `resource_metadata` in the challenge (hooks test).
2. Registration validation table (bad URIs, http non-loopback, missing fields).
3. PKCE verify unit (RFC 7636 appendix B vector).
4. Code single-use + expiry + redirect/client/resource mismatch → `invalid_grant`.
5. Refresh rotation + reuse detection revokes the grant.
6. Hook: `fpo_` token works on `/api/mcp`, 401 on `/api/tasks`; revoked → 401.
7. Consent page: anonymous user is sent to Claim; deny → `access_denied`.
8. E2E (Playwright, test.familyplanz.com): full flow with a scripted client.

## 6. Rollout

1. Owner runs `026_oauth.sql` on preview, then prod (`scripts/db-exec.mjs`).
2. Ship behind the discovery endpoints (nothing advertises OAuth until they exist).
3. Verify with `claude mcp add --transport http familyplanz https://test.familyplanz.com/api/mcp`
   (no header) → browser consent → tools/list.
4. Personal API tokens stay supported indefinitely.

Estimate: 3 slices (discovery + tables, authorize/consent + token, account UI +
revoke), ~1.5 days with tests.
