# kernel

**kernel**: the platform toolkit every module builds on. It holds no business rules: no Tasks, Events or Families logic. Data shape is the one domain-worded exception: the table definitions live in [db/tables](db/tables), one file per owning module (ownership in [scripts/arch/registry.mjs](../../../scripts/arch/registry.mjs) `TABLE_OWNERS`), because Drizzle needs a single schema. Use the kernel instead of re-solving a cross-cutting problem inside a module.

Domain words come from [CONTEXT.md](../../../CONTEXT.md). Architecture rules: [docs/architecture/rules.md](../../../docs/architecture/rules.md).

## Purpose

- **Owns:** the dependency bag (`Ctx`) and caller identity (`Actor`); the one error type; boundary validation; the HTTP builders (`endpoint`, `pageLoad`, `formAction`); clock, ids and hashing; the rate limiter; the mail, push, AI and outbound-HTTP ports with their adapters; structured logs; db/transaction helpers; the Drizzle table definitions in `db/tables` (one file per owning module, `TABLE_OWNERS` in `scripts/arch/registry.mjs`) with their row types; the test harness.
- **Does not own:** any business rule. Something like "who may edit a task" belongs in the module that owns the concept (`tasks`), even when several modules need it.
- **Also owns:** the date formatting and month math in `kernel/time` (K-06), the shared UI primitives in `kernel/ui`: sheet, confirm action, pill, skeleton, toaster, brand mark, day nav, mention input, colour hashes, and (#131) the design-conformance harness in `kernel/conformance`. Screens and domains import them by path; they never import a domain or `$app/*`.
- **Client pieces** (K-07) live in `client/`: the api client, toasts, device preferences, debounced search and the offline queue; `time/ticker` is the reactive "now" for countdowns.
- **Later kernel tasks** (see [LEDGER](../../../docs/rewrite/LEDGER.md)) add the page and perf harnesses (K-10/K-11).

## Files

| file | role | what it does, and why it exists | tested by |
|---|---|---|---|
| [ai/ai.ts](ai/ai.ts) | infra | `Ai` port (`configured`, `chatJson(system, user)` → the parsed object or `null` — the legacy failure value) and `createMemoryAi()` recording `calls` and answering scripted replies. Services reach the model through `ctx.ai`, so no module imports a provider. | [ai.test.ts](ai/ai.test.ts) |
| [ai/ai.test.ts](ai/ai.test.ts) | test | recorded call order, scripted replies in order then `null`, the `configured` flag | — |
| [ai/cerebrasAi.server.ts](ai/cerebrasAi.server.ts) | infra | `createCerebrasAi({ apiKey, model, apiUrl? }, fetcher = fetch)`: the legacy `services/llm.ts` JSON-mode chat body (system + user message, `response_format: json_object`); every failure — no key, network, non-2xx, no string content, invalid JSON — answers `null`. Config is a parameter — `src/lib/app` reads the environment (R6). | [cerebrasAi.test.ts](ai/cerebrasAi.test.ts) |
| [ai/cerebrasAi.test.ts](ai/cerebrasAi.test.ts) | test | request URL/headers/body, endpoint override, no key = no request, refusal/non-string content/invalid JSON/thrown fetch all `null` — fake fetcher | — |
| [client/apiClient.ts](client/apiClient.ts) | client | `createApiClient(fetcher)`: one JSON request shape returning `ApiResult<T>` instead of throwing. Error copy: the server's `error`, else the legacy `actionErrorCopy` per-status text; a rejected fetch is "Network problem. Try again.". | [apiClient.test.ts](client/apiClient.test.ts) |
| [client/apiClient.test.ts](client/apiClient.test.ts) | test | JSON body/content-type, 204 → `data: undefined`, server copy, 401/403, 5xx, unexplained 4xx, network rejection, non-JSON error body | — |
| [client/localPref.ts](client/localPref.ts) | client | Versioned device preference over an injectable `Storage` (`{v, value}`). Wrong version, junk JSON, a `parse` rejection, SSR or a refusing storage all fall back; never throws. Legacy `calendarVisibility.ts:31` stores a raw array under `familyplanz:hiddenCalendars:<id>`, so the calendar port must read that shape once (or accept a one-time reset — owner call). | [localPref.test.ts](client/localPref.test.ts) |
| [client/localPref.test.ts](client/localPref.test.ts) | test | round trip, version mismatch, junk JSON, rejected parse, refusing storage, absent storage, clear | — |
| [client/offlineQueue.ts](client/offlineQueue.ts) | client | IndexedDB mutation queue and replay policy (2xx drop, 401/403 keep for re-auth, other 4xx drop, 5xx/network keep). IndexedDB, navigator, window, fetch and `now` are injectable; defaults are the globals plus `systemClock`. Window-listener state is module-level: the first subscribed environment wins (one window per app). | [offlineQueue.test.ts](client/offlineQueue.test.ts) |
| [client/offlineQueue.test.ts](client/offlineQueue.test.ts) | test | replay order and conflict policy, wire format, no-IndexedDB guards, online subscription — fake IndexedDB, fake fetch, fixed `now` | — |
| [client/searchBox.svelte.ts](client/searchBox.svelte.ts) | client | `SearchBox<T>` runes class: debounced query (250 ms, min two trimmed characters) with an AbortController stale-response guard; reports `failed` and `searchedFor` so a picker can tell "the search broke" from "no match", folding the three hand-rolled pickers. | [searchBox.test.ts](client/searchBox.test.ts) |
| [client/searchBox.test.ts](client/searchBox.test.ts) | test | debounce, replaced debounce, abort, late reply, trimmed minimum length, clear, failure state and clearing, `searchedFor`, whitespace-only — shared manual scheduler | — |
| [client/shareText.ts](client/shareText.ts) | client | `copyOrShare` ladder (share sheet → clipboard → selection → failed), moved from legacy `client/share.ts`; navigator and document are injectable. | [shareText.test.ts](client/shareText.test.ts) |
| [client/shareText.test.ts](client/shareText.test.ts) | test | the legacy nine cases, driven through an injected navigator/document | — |
| [client/toasts.svelte.ts](client/toasts.svelte.ts) | client | `createToasts({schedule})`: runes toast list, max four visible (oldest dropped), 6 s auto-dismiss, optional `action` (`{label, run}`) for Undo-style buttons; `sharedToasts` is the one instance whose confirmation has to outlive a navigation (the chrome hosts it); `memoryToasts()` records `{kind, text, action?}` for state-class tests. `Scheduler` lives in `time/scheduler.ts`. | [toasts.test.ts](client/toasts.test.ts) |
| [client/toasts.test.ts](client/toasts.test.ts) | test | ids, four-toast cap, six-second dismissal, timers for dropped toasts, action kept, memory recorder — shared manual scheduler | — |
| [conformance/collect.ts](conformance/collect.ts) | test infra | #131's in-page collector: walks the rendered DOM (visible elements only) and records one `Measurement` per element per property; Playwright serialises it, so it stays self-contained. | used by `e2e/conformance` |
| [conformance/rules.ts](conformance/rules.ts) | rules | #131's property normalisers: `PROPERTIES`, `RULES`, `normaliseColor` (every Chromium colour spelling → hex), `normaliseLength`, `normaliseKeyword`, `normaliseShadow`. Property values are derived per run, never written here. | [rules.test.ts](conformance/rules.test.ts) |
| [conformance/rules.test.ts](conformance/rules.test.ts) | test | the normaliser tables: colour spellings, lengths, keywords, shadow colours | — |
| [conformance/tokens.ts](conformance/tokens.ts) | rules | #131's harness core: `deriveTokens(pages)` builds the reference token set from the marketing pages' own measurements, `findDeviations(measurements, tokens)` compares a route, `formatDeviations` prints one line per finding. | [tokens.test.ts](conformance/tokens.test.ts) |
| [conformance/tokens.test.ts](conformance/tokens.test.ts) | test | token derivation and ordering, the missing-reference skip, deviation formatting | — |
| [ctx/actor.ts](ctx/actor.ts) | type | `Actor` (who is calling: id, email, isAdmin, via) + `actorFromUser`. Small on purpose: anything else about the person is asked of `identity`. | [endpoint.test.ts](http/endpoint.test.ts) |
| [ctx/ctx.server.ts](ctx/ctx.server.ts) | type | `Ctx`: db, clock, ids, log, limiter, mail, push, ai, http, faults, config. Services take it as their first argument, so tests swap any dependency without `vi.mock`. | via every test that uses `testCtx` |
| [db/database.server.ts](db/database.server.ts) | infra | `Db` (pool or transaction), `connectDb`, `withTx` (nested transactions become savepoints) and `pingDb` (the 1s-bounded `select 1` the health probe reads: `'up'`/`'down'`, never throws, never leaks a detail). | [testDb.db.test.ts](testing/testDb.db.test.ts) |
| [db/migrations/bundledMigrations.server.ts](db/migrations/bundledMigrations.server.ts) | infra | The `sql/migrations/*.sql` files imported as `?raw`, sorted by numeric prefix: the exact set the cold-start runner replays. Must equal the files on disk. | [bundledMigrations.test.ts](db/migrations/bundledMigrations.test.ts) |
| [db/migrations/bundledMigrations.test.ts](db/migrations/bundledMigrations.test.ts) | test | parity gate: every `sql/migrations/` file is bundled, byte-identical, ascending numeric order | — |
| [db/migrations/migrationRunner.db.test.ts](db/migrations/migrationRunner.db.test.ts) | test | runner is a no-op on the already-migrated test DB; a failing file rolls back and is reported by name | — |
| [db/migrations/migrationRunner.test.ts](db/migrations/migrationRunner.test.ts) | test | `splitStatements` table: blank-line split, multi-line statements kept whole, comments-only chunks kept, blanks dropped | — |
| [db/migrations/migrationRunner.server.ts](db/migrations/migrationRunner.server.ts) | infra | `runMigrations(db, migrations?)` at cold start: `__schema_migrations` tracking, `hashtext('family-calendar:migrate')` advisory lock with a 3-attempt retry, one transaction per file, stop on first failure. Returns `{ ok: true, applied }` or `{ ok: false, applied, failed }` and never throws. Exports `splitStatements`, the split `vitestGlobalSetup.db.ts` and the db scripts follow. | [migrationRunner.db.test.ts](db/migrations/migrationRunner.db.test.ts) |
| [db/tables.server.ts](db/tables.server.ts) | barrel | The one import path for Drizzle tables: one `export *` per module table file, in `TABLE_OWNERS` order. Importers did not change. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/access.tables.server.ts](db/tables/access.tables.server.ts) | schema | `access`'s tables, moved verbatim from the legacy schema; row types `ClaimTokenRow`/`NewClaimTokenRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/alerts.tables.server.ts](db/tables/alerts.tables.server.ts) | schema | `alerts`'s tables, moved verbatim from the legacy schema; row types `NotificationRow`, `PushSubscriptionRow`, `DeviceTokenRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/billing.tables.server.ts](db/tables/billing.tables.server.ts) | schema | `billing`'s tables, moved verbatim from the legacy schema; row types `DiscountRow`, `UserDiscountRow`, `SubscriptionRow`, `SubscriptionTypeRow`, `AiUsageTrackingRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/bills.tables.server.ts](db/tables/bills.tables.server.ts) | schema | `bills`'s tables, moved verbatim from the legacy schema; row types `BillRow`, `ReceiptItemRow`, `ItemTagRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/calendar.tables.server.ts](db/tables/calendar.tables.server.ts) | schema | `calendar`'s tables, moved verbatim from the legacy schema; row types `CalendarRow`, `EventRow`, `EventExceptionRow`, `EventAttendanceRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/dashboardModules.tables.server.ts](db/tables/dashboardModules.tables.server.ts) | schema | `dashboardModules`'s table, moved verbatim from the legacy schema; row types `DashboardModuleSwitchRow`/`NewDashboardModuleSwitchRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/family.tables.server.ts](db/tables/family.tables.server.ts) | schema | `family`'s tables, moved verbatim from the legacy schema; row types `FamilyRow`, `FamilyMemberRow`, `FamilyInviteCodeRow`, `ChildConsentRecordRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/feedback.tables.server.ts](db/tables/feedback.tables.server.ts) | schema | `feedback`'s tables, moved verbatim from the legacy schema; row types `BugReportRow`, `UnmatchedPhraseRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/groceries.tables.server.ts](db/tables/groceries.tables.server.ts) | schema | `groceries`'s tables, moved verbatim from the legacy schema; row types `GroceryItemRow`, `GroceryStoreMemoryRow`, `GroceryStoreColourRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/identity.tables.server.ts](db/tables/identity.tables.server.ts) | schema | `identity`'s tables, moved verbatim from the legacy schema; row types `UserRow`, `UserSettingsRow`, `AccountRow`, `CodeRow`, `AuthSessionRow`, `AuthAccountRow`, `AuthVerificationRow`, `ApiTokenRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/marketing.tables.server.ts](db/tables/marketing.tables.server.ts) | schema | `marketing`'s table, moved verbatim from the legacy schema; row types `WaitlistEntryRow`/`NewWaitlistEntryRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/meals.tables.server.ts](db/tables/meals.tables.server.ts) | schema | `meals`'s table, moved verbatim from the legacy schema; row types `MealRow`/`NewMealRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/sponsored.tables.server.ts](db/tables/sponsored.tables.server.ts) | schema | `sponsored`'s tables, moved verbatim from the legacy schema; row types `AdEventRow`, `AdConsentRecordRow` (plus `AdConsentDecision`). | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/tasks.tables.server.ts](db/tables/tasks.tables.server.ts) | schema | `tasks`'s tables, moved verbatim from the legacy schema; row types `TaskRow`, `TaskTagRow`, `TaskCompletionRow`, `TaskCategoryRow`, `TaskfocusCommandRow`, `TaskfocusSessionRow`. | schema diff ([scripts/db-schema-diff.ts](../../../scripts/db-schema-diff.ts)) |
| [db/tables/links.tables.server.ts](db/tables/links.tables.server.ts) | schema | `entity_links` (030): the polymorphic Task-to-Event/Bill/Grocery Item join; row types `EntityLinkRow`, `NewEntityLinkRow`. | [links.repo.db.test.ts](../domains/links/links.repo.db.test.ts) |
| [db/tables/budget.tables.server.ts](db/tables/budget.tables.server.ts) | schema | `budget_connections` (035): a person's Budget address and sealed token; row type `BudgetConnectionRow`. | [budget.repo.db.test.ts](../domains/budget/budget.repo.db.test.ts) |
| [errors/appError.ts](errors/appError.ts) | rules | `AppError` with codes mapped to HTTP status; constructors `invalid`, `notFound`, `forbidden`, `conflict(msg, extra)`, and so on. Expected failures only. | [appError.test.ts](errors/appError.test.ts) |
| [errors/appError.test.ts](errors/appError.test.ts) | test | status mapping, extra fields cannot override `error` | — |
| [http/endpoint.server.ts](http/endpoint.server.ts) | infra | `endpoint({ auth, query, queryArrays, body, bodyMode, malformedBody, params, rateLimit, failMessage, handle })` → `{ handler }` for `+server.ts`. Owns auth, parsing, the `{error}` shape, 429/500 and fault filing. | [endpoint.test.ts](http/endpoint.test.ts) |
| [http/endpoint.test.ts](http/endpoint.test.ts) | test | auth modes incl. cron, parsing, query values (first value per scalar key, `queryArrays` = `getAll`), Invalid JSON, body modes (json/lenient/strict), `malformedBody` copy (default, custom, empty body, strict, lenient ignored), AppError/extra, 500 + fault, rate limit | — |
| [http/fetchOutboundHttp.server.ts](http/fetchOutboundHttp.server.ts) | infra | `createFetchOutboundHttp({ timeoutMs? }, fetcher = fetch)`: the global `fetch` behind the `Http` port, sending every request with `AbortSignal.timeout` (10 s default, the legacy geocoder's). A non-2xx is a response; a network failure rejects so the caller keeps its legacy empty result. Config is a parameter (R6). | [fetchOutboundHttp.test.ts](http/fetchOutboundHttp.test.ts) |
| [http/fetchOutboundHttp.test.ts](http/fetchOutboundHttp.test.ts) | test | method/headers/body and the timeout signal, a POST body, a 503 as a response, a rejecting fetch — fake fetcher | — |
| [http/networkPolicy.ts](http/networkPolicy.ts) | rules | `isBlockedHost` / `isBlockedAddress`: which hosts a server may call on a person's typed address. Loopback, link-local (cloud metadata) and unspecified are always refused; private ranges, `.local`/`.internal` and bare names only unless `allowPrivate` (self-hosting). Used by the fetch adapter when a request sets `network`. | [networkPolicy.test.ts](http/networkPolicy.test.ts) |
| [http/networkPolicy.test.ts](http/networkPolicy.test.ts) | test | IPv4, IPv6, mapped addresses, hostnames, with and without `allowPrivate` | — |
| [http/outboundHttp.ts](http/outboundHttp.ts) | infra | `HttpRequest`/`HttpResponse`, the `Http` port (`request` one URL: status, `ok`, body text) and `createMemoryHttp()` recording `calls` and answering replies scripted by URL (an unscripted URL throws). Services reach another site through `ctx.http`, never the global `fetch`. | [outboundHttp.test.ts](http/outboundHttp.test.ts) |
| [http/outboundHttp.test.ts](http/outboundHttp.test.ts) | test | recorded request order, scripted body/status, a replaced reply, an unscripted URL | — |
| [http/pageHandlers.server.ts](http/pageHandlers.server.ts) | infra | `pageLoad` (redirects to /login or /calendar) and `formAction` (`fail(...)` with `{ success: false, error }`), `formFields`. | [pageHandlers.test.ts](http/pageHandlers.test.ts) |
| [http/pageHandlers.test.ts](http/pageHandlers.test.ts) | test | redirect rules, legacy `requireUserAction` failure shape, AppError mapping, fault filing | — |
| [ids/ids.ts](ids/ids.ts) | infra | `Ids` port (`id(length?)`, `random(count)`), `systemIds` (the existing 15-char row-id format, `crypto.getRandomValues` bytes), `sequentialIds` for tests (counter bytes on their own counter), `sha256Hex`, the one hash for stored secrets, and `hmacSha256Hex(key, text)`, its keyed sibling for short codes (Q-117). | [ids.test.ts](ids/ids.test.ts) |
| [ids/ids.test.ts](ids/ids.test.ts) | test | id format, random draw length/independence, deterministic test bytes, FIPS vector, byte-equality with the legacy node:crypto hashes, RFC 4231 HMAC-SHA-256 vectors (cases 1 and 2) | — |
| [log/jsonLog.ts](log/jsonLog.ts) | infra | `Log` port + JSON-lines adapter (same line format as the legacy logger, so Vercel log search keeps working). | [jsonLog.test.ts](log/jsonLog.test.ts) |
| [log/jsonLog.test.ts](log/jsonLog.test.ts) | test | line shape | — |
| [mail/mailer.ts](mail/mailer.ts) | infra | `MailMessage`, the `Mailer` port (`send` one message: resolves when the provider accepted it, rejects when it did not) and `createMemoryMailer()` recording into `outbox`. Services reach it through `ctx.mail`, so no module imports Resend. | [mailer.test.ts](mail/mailer.test.ts) |
| [mail/mailer.test.ts](mail/mailer.test.ts) | test | recorded order, and `text`/`from`/`replyTo` kept exactly as sent | — |
| [mail/resendMailer.server.ts](mail/resendMailer.server.ts) | infra | `createResendMailer({ apiKey, from }, fetcher = fetch)`: posts the legacy `resend.emails.send` body (`from`, `to`, `subject`, `html`, optional `text`/`reply_to`) to the Resend API; a non-2xx rejects with the provider's message (the legacy caller's `send-failed` branch). Config is a parameter — `src/lib/app` reads the environment (R6). | [resendMailer.test.ts](mail/resendMailer.test.ts) |
| [mail/resendMailer.test.ts](mail/resendMailer.test.ts) | test | request URL/headers/body, per-message `from`, `text`/`reply_to`, a 422 refusal and a non-JSON one — fake fetcher | — |
| [mail/smtpMailer.server.ts](mail/smtpMailer.server.ts) | infra | `createSmtpMailer({ host, port, secure, user, password, from }, transport?)`: plain SMTP through nodemailer for self-hosting (no cloud mail API); a refusal rejects with the server's message. `src/lib/app` picks it when `SMTP_HOST` is set, else Resend (R6). | [smtpMailer.test.ts](mail/smtpMailer.test.ts) |
| [mail/smtpMailer.test.ts](mail/smtpMailer.test.ts) | test | default sender and optional fields reach the transport; a refusal is a readable rejection — fake transport | — |
| [push/fcm.server.ts](push/fcm.server.ts) | infra | Firebase Cloud Messaging HTTP v1 sender (#272), moved from legacy `services/fcmService.ts`: `parseServiceAccount` (raw or base64 key), `signServiceAccountJwt` (RS256), `createFcmSender` (1 h access-token cache shared per sender; `sent \| unregistered \| failed`), `getFcmSender(raw)` memoized per service-account value. Transport only — the message shapes belong to `alerts`. | [fcm.test.ts](push/fcm.test.ts) |
| [push/fcm.test.ts](push/fcm.test.ts) | test | key parsing, JWT signature, token exchange/cache/refresh, dead-token detection, the raw-value memo | — |
| [push/push.ts](push/push.ts) | infra | `Push` port: `webPublicKey()`, `devicesConfigured()`, and `send` one `PushMessage` — one web subscription with a `PushNotice`, or one device token with an `FcmBody` — answering `sent \| dead \| skipped \| failed` (`dead` is the legacy prune signal: Web Push 404/410, FCM `unregistered`). `createMemoryPush()` records `sent` and answers scripted deliveries. The caller owns the subscription/token rows, so the port stays domain-free. | [push.test.ts](push/push.test.ts) |
| [push/push.test.ts](push/push.test.ts) | test | recorded web/device order, scripted deliveries then `sent`, the VAPID key and FCM gate | — |
| [ratelimit/rateLimiter.ts](ratelimit/rateLimiter.ts) | infra | `RateLimiter` port, in-memory sliding window driven by the clock, `clientKeyOf` (same keys as legacy). | [rateLimiter.test.ts](ratelimit/rateLimiter.test.ts) |
| [ratelimit/rateLimiter.test.ts](ratelimit/rateLimiter.test.ts) | test | window edges, independent buckets, key derivation | — |
| [testing/invokeHandlers.server.ts](testing/invokeHandlers.server.ts) | test infra | `invoke`, `invokeLoad`, `invokeAction`: call route handlers without a server; sets `locals.user` (legacy) and `locals.actor` (v2), so one golden test covers both. | used by every http test |
| [testing/manualScheduler.ts](testing/manualScheduler.ts) | test infra | `manualScheduler()`: a `Scheduler` that records its callbacks and a `fireAll()` the test calls, so no unit test waits on real timers. One copy for every kernel client/time test. | used by [toasts.test.ts](client/toasts.test.ts), [searchBox.test.ts](client/searchBox.test.ts), [ticker.test.ts](time/ticker.test.ts) |
| [testing/seedRows.server.ts](testing/seedRows.server.ts) | test infra | `seedUser`, `uniqueSuffix`. Module-specific builders live in `<module>.fixtures.server.ts`. | [testDb.db.test.ts](testing/testDb.db.test.ts) |
| [testing/testCtx.server.ts](testing/testCtx.server.ts) | test infra | `testCtx({ db?, now?, cronSecret?, sessionSecret?, codePepper?, production? })`: fixed clock, sequential ids, memory log/faults/limiter/mail/push/ai/http; no-db guard. `TEST_CODE_PEPPER` is the default pepper every code test seeds digests with. | [testCtx.test.ts](testing/testCtx.test.ts) |
| [testing/testCtx.test.ts](testing/testCtx.test.ts) | test | the memory mailer, push, AI and HTTP ports on `ctx`; `config` carries the legacy default sender, VAPID subject, model and user agent, and push/AI start unconfigured | — |
| [testing/testDb.server.ts](testing/testDb.server.ts) | test infra | `rollbackTest` (default: one rolled-back transaction per test), `inRollback`, `testDb`, `truncateAll` (committed mode: one transaction, FK triggers off, one `DELETE FROM` per table in one batch — a few ms idle, 70–110 ms measured on a saturated machine), lane guard. | [testDb.db.test.ts](testing/testDb.db.test.ts) |
| [testing/testDb.db.test.ts](testing/testDb.db.test.ts) | test | migrations applied, rollback isolation, savepoints, truncate, reset under 250 ms, FKs enforced after a reset, `timestamptz` rendered in UTC | — |
| [testing/testDbConfig.ts](testing/testDbConfig.ts) | test infra | Test DB URL + lane guard (kept apart from testDb because globalSetup must not import vitest). `V2_TEST_DB` picks a per-worktree database (`familycalendar_v2_test_<id>`) for parallel runs. | — |
| [testing/utcEnvironment.test.ts](testing/utcEnvironment.test.ts) | test | the unit/db/ui workers run in UTC (July offset 0 and `TZ=UTC`), the zone production's Node runs in | — |
| [testing/vitestGlobalSetup.db.ts](testing/vitestGlobalSetup.db.ts) | test infra | Rebuilds `familycalendar_v2_test` from `sql/migrations` each run, the way production's runner does, sets `synchronous_commit = off` on the throwaway database so reset commits are cheap, and pins its default `timezone = 'UTC'` so `timestamptz` renders like production on any machine. | every db run |
| [testing/vitestSetup.db.ts](testing/vitestSetup.db.ts) | test infra | Points `DATABASE_URL` (and so the legacy singleton) at the test DB; closes the pool. | every db run |
| [testing/vitestSetup.unit.ts](testing/vitestSetup.unit.ts) | test infra | Points `DATABASE_URL` at a closed port, so unit tests fail fast if they touch a database. | every unit run |
| [time/clock.ts](time/clock.ts) | infra | `Clock` port, `systemClock`, `fixedClock` (set/advance). The only source of "now" (rule R5). | [clock.test.ts](time/clock.test.ts) |
| [time/clock.test.ts](time/clock.test.ts) | test | default instant, advance/set, copy semantics | — |
| [time/dates.test.ts](time/dates.test.ts) | test | format tables, DST in New York and London, month ends, leap years, UTC+14, grouping, month math, timestamp normalisation | — |
| [time/relative.ts](time/relative.ts) | rules | `relativeFromNow`: the one relative day label ("today", "3 days ago", "in 2 weeks"), counted as calendar days in the zone. The luxon-free half of `dates.ts`, because the app chrome's alerts bell asks for one label on every page: importing it never pulls luxon into a first paint (ADR 0010). | [relative.test.ts](time/relative.test.ts) |
| [time/elapsed.ts](time/elapsed.ts) | rules | `elapsedAgo`: Luxon's `toRelative()` without luxon — "2 days ago", "in 3 hours", "0 seconds ago". Calendar steps for years, months and days in the zone, elapsed time for hours, minutes and seconds, truncated toward zero, the first unit with a count of 1 or more; reads the ISO and Postgres-text stamps the activity rows carry (a stamp with no offset is wall-clock time in the zone) and answers `''` for anything else. Keeps luxon out of the family hub's first paint (ADR 0010). | [elapsed.test.ts](time/elapsed.test.ts) |
| [time/elapsed.test.ts](time/elapsed.test.ts) | test | the unit boundaries, the calendar steps, the stamp forms and refusals, then luxon itself as the oracle: every spelling of random instants, log-uniform deltas, five locales, four zones all year and every instant near seven DST changeovers | — |
| [time/civil.ts](time/civil.ts) | rules | `dayKey`, `formatDateTimeMinute` and `addMonthsClamped` without luxon (`Intl` zone fields + field arithmetic; `dates.ts` re-exports them, so there is one home). The admin export text and the tasks cursor ask for these three and would otherwise ship the date library to their pages (ADR 0010). | [civil.test.ts](time/civil.test.ts) |
| [time/relative.test.ts](time/relative.test.ts) | test | the bucket edges, the zone-versus-UTC calendar day, and the parse rule's forms and refusals | — |
| [time/civil.test.ts](time/civil.test.ts) | test | day key and minute stamp tables (DST in New York and London, UTC+14, Postgres stamps, unknown zone) and the month-shift table | — |
| [time/dates.ts](time/dates.ts) | rules | `formatUsDate`, `formatClockTime`, `formatDayMonth`, `formatLongDate`, `formatShortDate`, `groupByDay`, `startOfDayIn`, `isValidZone`, `isRealDateKey`, `toInstantString` (and re-exports of `dayKey`, `formatDateTimeMinute`, `addMonthsClamped` from `time/civil.ts` and `relativeFromNow`). Every legacy date formatter's one home; the zone (and `now` when relative) is always a parameter, so nothing reads the clock. No validation import: `isRealDateKey` is the zod-free acceptance rule for `yyyy-MM-dd`, so a browser page can take a date param without shipping the schemas (ADR 0010). | [dates.test.ts](time/dates.test.ts) |
| [time/scheduler.ts](time/scheduler.ts) | infra | `Scheduler` port and `systemScheduler` (setTimeout/clearTimeout): the one home for client timers — toasts, debounced search and the ticker; tests inject `manualScheduler` instead. | through [toasts.test.ts](client/toasts.test.ts) |
| [time/ticker.svelte.ts](time/ticker.svelte.ts) | client | `Ticker`: reactive `now` refreshed from a `Clock` every N ms for countdowns and elapsed-time bands; injectable `Scheduler`, idempotent `start`/`stop`. | [ticker.test.ts](time/ticker.test.ts) |
| [time/ticker.test.ts](time/ticker.test.ts) | test | initial instant, a tick per interval, repeated ticks, stop, start twice — manual scheduler | — |
| [ui/BrandMark.svelte](ui/BrandMark.svelte) | ui | The calendar wordmark glyph, one copy (issue 095): sized by prop, `currentColor` so call sites keep their text colour, hidden from assistive tech unless given a label. | [BrandMark.svelte.test.ts](ui/BrandMark.svelte.test.ts) |
| [ui/Breadcrumbs.svelte](ui/Breadcrumbs.svelte) | ui | The pages' breadcrumb trail (crumbs in, links for every crumb but the last): the legacy look, folded out of `family` now that the shell has landed, so the family module's component entry no longer drags its screens into the archive's first paint (ADR 0010). | visual:check (the family pages and `/calendar/archive` render it) |
| [ui/Breadcrumbs.svelte.test.ts](ui/Breadcrumbs.svelte.test.ts) | test | Every crumb but the last is a link, and two crumbs with the same label render (a family named "Family" crashed `/family/invitations` with `each_key_duplicate`). | — |
| [ui/bugReportLink.ts](ui/bugReportLink.ts) | rules | `reportBugHref` and `safeReportedPath` (issue 257): the "report this page" link and its same-origin `?from=` normalizer, shared by the app navbar, the error view and the marketing header. In kernel because feedback's entry also carries its date-formatting exporters (ADR 0010). | [bugReportLink.test.ts](ui/bugReportLink.test.ts) |
| [ui/BrandMark.svelte.test.ts](ui/BrandMark.svelte.test.ts) | test | glyph geometry, size/class/label props | — |
| [ui/DayNav.svelte](ui/DayNav.svelte) | ui | One date navigator for the dashboard header and the calendar toolbar (118, #119): links when given hrefs (an href beats a callback), buttons with callbacks when the caller navigates in place (disabled without one), and an optional leading period label inside the same pill. Members carry `daynav-today\|prev\|next`. No `$app/*`. | [DayNav.svelte.test.ts](ui/DayNav.svelte.test.ts) |
| [ui/DayNav.svelte.test.ts](ui/DayNav.svelte.test.ts) | test | one pill, labelled links/buttons, `aria-current`, leading segment, member test ids, href over callback, disabled without a callback | — |
| [ui/MentionInput.svelte](ui/MentionInput.svelte) | ui | Textarea offering `@` suggestions from a roster prop plus the caller's optional group row; inserts the picked name as text, Escape/insert lock the list. Enter belongs to the picker while the list is open (pick, else `onsubmit`); closed, a plain Enter submits (`submitOnEnter`, default true; `false` keeps the newline); mid-composition it is left alone. Shift+Enter is a newline. Text is a writable `$derived(value)`. Props in, callbacks out; no fetch, no group words. | [MentionInput.svelte.test.ts](ui/MentionInput.svelte.test.ts) |
| [ui/MentionInput.svelte.test.ts](ui/MentionInput.svelte.test.ts) | test | open/close, insert by Enter/Tab/click, Escape lock, Enter closed = submit (or newline with `submitOnEnter={false}`), Enter mid-composition, submit with nothing highlighted, row test ids | — |
| [ui/colorHash.ts](ui/colorHash.ts) | rules | `nameColor` (the one #115 name hash store and contact colours take modulo their palette), `idColor` (the avatar hash, deliberately different), `initials(first, last?)`. | [colorHash.test.ts](ui/colorHash.test.ts) |
| [ui/colorHash.test.ts](ui/colorHash.test.ts) | test | pinned legacy outputs per name/id, initial rules | — |
| [ui/mentionFilter.ts](ui/mentionFilter.ts) | rules | The pure mention suggestion filter (prefix, case-insensitive, capped at a private 8) plus the prop types `MentionPerson` and `MentionEveryoneOption`. | [mentionFilter.test.ts](ui/mentionFilter.test.ts) |
| [ui/mentionFilter.test.ts](ui/mentionFilter.test.ts) | test | prefix/case/full-name matches, caps, empty cases | — |
| [ui/ConfirmAction.svelte](ui/ConfirmAction.svelte) | component | Two-step destructive control: first click asks (`ask`, default `${label}?`), cancel returns, confirm fires once; focus moves to Cancel while asking and back to the trigger after. The ask is a `role="group"` named by the question, and Esc ends at it. `variant` picks the toolbar row (`default`), a row's trash trigger with compact Yes/No (`icon`), a form POST of `formAction` + `formFields` (`form`) or the tasks footer's bare text trigger with the compact pair (`text`); a Promise from `onconfirm` keeps the ask open, disabled, on `pendingLabel`. Test ids default to `confirm-action`, `-confirm`, `-cancel`. Folds the five legacy copies. | [ConfirmAction.svelte.test.ts](ui/ConfirmAction.svelte.test.ts) |
| [ui/ConfirmAction.svelte.test.ts](ui/ConfirmAction.svelte.test.ts) | test | ask → cancel → confirm, group name, test ids, custom/default ask copy, focus round-trip, caller labels, disabled, icon variant, form variant, text variant, promised confirm, Esc | — |
| [ui/SearchPicker.svelte](ui/SearchPicker.svelte) | component | A type-to-search picker that replaces a long `<select>`: filters as you type, Enter or a click picks, and a caller that can make new items gets a "Create …" row for text nothing matches exactly. The caller owns what picking and creating do. | [ui/SearchPicker.svelte.test.ts](ui/SearchPicker.svelte.test.ts) |
| [ui/SearchPicker.svelte.test.ts](ui/SearchPicker.svelte.test.ts) | test | filter + pick, Create row + Enter, no Create on an exact name | — |
| [ui/Pill.svelte](ui/Pill.svelte) | component | The one rounded chip for tags, categories and status words, with the legacy tone colours: `neutral`, `accent`, `warning`, `danger`, `success`, plus `category`/`categoryMuted` (teal, #280), `family` (indigo) and `doneCount` (orange 🔥, bold). `size="compact"` is the row chip (`text-[10px] px-1.5`), `truncate` clips to `max-w-[10rem]`. Optional `testid`. | [Pill.svelte.test.ts](ui/Pill.svelte.test.ts) |
| [ui/Pill.svelte.test.ts](ui/Pill.svelte.test.ts) | test | base shape, neutral default, tone colours, category/family/done-count legacy pairs (bold count), compact size, truncate, title hint | — |
| [ui/Sheet.svelte](ui/Sheet.svelte) | component | Modal / bottom-sheet shell: required `title` names the dialog, optional `subtitle`, focus trap, Esc (ignored once a child handled it), backdrop close, swipe-down close (`swipeToClose={false}` vetoes it), parent-owned `open`, every close path resets the drag. `testid` defaults to `sheet` and names the dialog, `-close` and `-backdrop`. Folds `EventModalShell` + `BottomSheetHandle`. | [Sheet.svelte.test.ts](ui/Sheet.svelte.test.ts) |
| [ui/Sheet.svelte.test.ts](ui/Sheet.svelte.test.ts) | test | closed/open, Esc (and a child's handled Esc), backdrop vs inside click, footer, subtitle, swipe and its veto, testids and per-sheet backdrops, focus return on `open = false`, reopen after a mid-swipe close | — |
| [ui/Skeleton.svelte](ui/Skeleton.svelte) | component | Animated placeholder rows, so a loading section keeps its height (skeletons, not blank cards). Shapes reproduce the three legacy blocks: `lines` (default), `toggle`, `row`, `chips`. `role="status"` named by `label`, and `testid` defaults to `skeleton`. | [Skeleton.svelte.test.ts](ui/Skeleton.svelte.test.ts) |
| [ui/Skeleton.svelte.test.ts](ui/Skeleton.svelte.test.ts) | test | default line count, custom count, status + label, test id, caller class, the three legacy shapes | — |
| [ui/Toaster.svelte](ui/Toaster.svelte) | component | Renders the K-07 toast list (`ToastItem` imported from `client/toasts.svelte.ts`) in one polite live region with the legacy card look, one `role="status"` card per toast (the legacy renderer's shape), a dismiss button, and the legacy action button (`action.label` → `action.run()` then dismiss). | [Toaster.svelte.test.ts](ui/Toaster.svelte.test.ts) |
| [ui/Toaster.svelte.test.ts](ui/Toaster.svelte.test.ts) | test | empty list, every item, dismiss by id, action runs once then dismisses, a real `createToasts` list | — |
| [ui/sheetSwipe.ts](ui/sheetSwipe.ts) | rules | Pure swipe-to-close maths (legacy 100 px threshold, upward drags clamp at 0), so the sheet component holds no transitions. | [sheetSwipe.test.ts](ui/sheetSwipe.test.ts) |
| [ui/sheetSwipe.test.ts](ui/sheetSwipe.test.ts) | test | legacy threshold table, clamping, idle state | — |
| [ui/trapFocus.ts](ui/trapFocus.ts) | action | `use:trapFocus` Svelte action: Tab/Shift+Tab cycle inside the node, focus returns on destroy. Disabled, `hidden` and `inert` subtrees and `input[type=hidden]` are skipped by walking the DOM (no layout APIs). Moved from `utils/focusTrap.ts`. | [trapFocus.svelte.test.ts](ui/trapFocus.svelte.test.ts) |
| [ui/trapFocus.svelte.test.ts](ui/trapFocus.svelte.test.ts) | test | forward/backward wrap, native Tab, focus restore and listener removal, unreachable controls skipped | — |
| [validation/validators.ts](validation/validators.ts) | rules | zod plus shared fields: `requiredText`, `optionalText`, `isoDate`, `yearMonth`, `isoInstant`, `emailAddress`, `oneOf`, `wholeNumber`, `formList`, `clampedInt`, `firstIssueMessage`, `JsonValue`, and `INVALID_JSON_MESSAGE` (the one `Invalid JSON` copy: `endpoint()`'s malformed-body 400 and the object-level error of contracts that reproduce legacy `readJsonObject`). | [validators.test.ts](validation/validators.test.ts) |
| [validation/primitives.ts](validation/primitives.ts) | rules | `isEmailAddress`, the legacy auth-flow address rule. The zod- and luxon-free half of validation: a browser rules file imports it instead of `validators.ts`, so one predicate does not ship the schema library (ADR 0010). | [primitives.test.ts](validation/primitives.test.ts) |
| [validation/primitives.test.ts](validation/primitives.test.ts) | test | the address rule's accept and refuse table | — |
| [validation/validators.test.ts](validation/validators.test.ts) | test | one table per helper | — |

## Public interface

The kernel has no index file. Import the file you need directly; every basename is unique (rule R10).

### Ctx and actor

Services are written `fn(ctx: Ctx, actor: Actor, input: X)`. System jobs with no caller are written `fn(ctx, input)`. Production wiring is [src/lib/app/appCtx.server.ts](../app/appCtx.server.ts). Tests use `testCtx()`. To add a port, follow [add-a-port.md](../../../docs/rewrite/playbooks/add-a-port.md).

### Errors

Throw `AppError` (via `invalid`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `tooMany`, `unavailable`) for expected failures. Its message is user-facing copy and part of the API contract. Anything else you throw is a fault: it is logged, filed, and returned as a 500.

### Validation

Parse input once, at the boundary, through the `query`/`body`/`params`/`form` schemas of the HTTP builders. Keep legacy error wording when porting.

A plain predicate that browser code needs (today: `isEmailAddress`) lives in [validation/primitives.ts](validation/primitives.ts), not in `validators.ts`: the schema module carries zod and luxon at module scope, so importing it from a rules file puts both in that page's first paint (ADR 0010). Schemas — including the little schema factories like `clampedInt` — stay in `validators.ts` or in a module's contract.

### HTTP

- `endpoint()` builds `+server.ts` handlers. `body` reads JSON by default (an empty body is `{}`, malformed JSON answers `400 {"error":"Invalid JSON"}`); set `bodyMode: 'lenient'` on an endpoint whose legacy route refused malformed or empty JSON with its own sentence, and a malformed, empty or unreadable body reaches the schema as `null`, so the contract decides the refusal and its wording. `bodyMode: 'strict'` refuses an empty or whitespace-only body with the same `400 {"error":"Invalid JSON"}` as malformed JSON (or with the route's `malformedBody` copy, below) and behaves as `json` otherwise (`PATCH /api/me/settings` uses it: legacy `request.json()` threw on an empty body).
- A `query` key that repeats keeps its FIRST value (`?id=a&id=b` → `'a'`), the value legacy `searchParams.get(k)` read. A key legacy read with `getAll(k)` (family's `exclude`) goes in `queryArrays`, and then receives every value in order, `[]` when absent — declare it `z.array(...)`, usually `.default([])`. An absent scalar key is absent from the object; `?id=` is `''`.
- Set `malformedBody: { error, status? }` instead when the legacy route gave the unparsable body its own copy (groceries and the focus sessions answer `400 {"error":"Invalid JSON body"}`): the malformed, unreadable **and empty/whitespace-only** body — the three `request.json()` threw on — is refused with that copy and status (default 400) before the schema runs, so an endpoint with it no longer reads an empty body as `{}`. It replaces the copy of every refusing mode, `'strict'` included: a strict endpoint with `malformedBody` answers that copy for an empty body too. A body that parses still reaches the schema. Ignored with `bodyMode: 'lenient'` and `'empty-object'` (the schema decides every non-JSON body there), and when `body` is not set.
- `pageLoad()` builds `load`.
- `formAction()` builds `actions`.
- Response helpers: `ok`, `created`, `reply`.

Route files stay wiring-only (rule R8). Auth modes: `public`, `optional`, `user`, `admin`, `cron`.

### Time

Read `ctx.clock.now()`. Pass "now" into rules as a parameter. Format, key and group dates with [time/dates.ts](time/dates.ts) — pass the user's IANA zone (and `now` where the output is relative) explicitly; never write another formatter. A component that needs only a relative label ("3 days ago") imports [time/relative.ts](time/relative.ts): it answers the same words without luxon, which keeps luxon out of pages whose only date need is that label (ADR 0010). An age ("2 days ago", "in 3 hours", from an ISO or Postgres-text stamp) is [time/elapsed.ts](time/elapsed.ts)'s `elapsedAgo`, also luxon-free; unlike `dates.ts` it reads a stamp WITHOUT an offset as wall-clock time in the zone, because that is what Luxon's `fromISO`/`fromSQL` did for the rows it serves.

Client timers (toasts, debounced search, the ticker) go through the `Scheduler` port in `time/scheduler.ts`: `systemScheduler` in real code, `manualScheduler()` (kernel/testing) in tests. Never `setInterval` in a component.
Every function parses strings by one rule (shared by the formatters and `toInstantString`):

- `yyyy-MM-dd` is that calendar day in the zone (its local midnight).
- A date-time **without** an offset is a UTC instant — Postgres `timestamp` without time zone stores UTC — then converted into the zone. `2026-10-07 13:00:00+00` and `2026-10-07T13:00:00` mean the same moment.
- A date-time **with** an offset keeps it, then converts into the zone.

`relativeFromNow` counts calendar days in the zone, so the legacy `lastUsedLabel` wording does not survive: it said "last used yesterday" for one day and bucketed elapsed 24 h blocks. The account port must keep its own legacy copy of that wording.

### Ids

- `ctx.ids.id()` for new rows.
- `ctx.ids.random(count)` for the bytes a token, email code or claim link is built from (`crypto.getRandomValues`; the caller formats them).
- `sha256Hex(text)` for any stored secret (API token, session token, claim token).
- `hmacSha256Hex(key, text)` when the value is guessable offline — a 6–8 digit email code (Q-117): HMAC-SHA-256 with the server pepper (`ctx.config.codePepper`), never a bare digest.

### Rate limits

Declare `rateLimit: { scope, limit, windowMs, message }` on the endpoint. For custom flows, call `ctx.limiter.allow(clientKeyOf(request, scope), limit, windowMs)` directly.

### Log

`ctx.log.info|warn|error(event, fields)`. Never log request bodies or emails.

### Mail

`ctx.mail.send({ to, subject, html, text?, from?, replyTo? })` sends one message and resolves when the provider accepted it; it **rejects** when it did not, which a legacy caller maps to its `send-failed` branch. The default sender is the adapter's `from`; `ctx.config.mailFrom` carries the same value (`NOREPLYEMAIL`) for a service that must pass `from` explicitly. Production builds `createResendMailer` in [src/lib/app/appCtx.server.ts](../app/appCtx.server.ts); tests get `createMemoryMailer` from `testCtx` and assert `ctx.mail.outbox`. Never log a recipient address or a message body.

### Push

- `ctx.push.send({ channel: 'web', subscription, notice })` sends one browser notification (`{ title, body, link? }`), and `{ channel: 'device', token, body }` one FCM message. The answer is `sent`, `dead`, `skipped` (that channel is unconfigured — the legacy silent return) or `failed` (a real error, logged where it happens, as the legacy transport's `console.error` did — the caller must not log it again).
- Only `dead` means the **target** is gone: a Web Push 404/410, or an FCM `unregistered` token. Delete the subscription row or the device token; keep it on `failed`.
- `ctx.push.webPublicKey()` is the VAPID public key for `GET /api/push/public-key`; `ctx.push.devicesConfigured()` is the legacy cheap gate for the silent `events_changed` nudge.
- The port is a transport, not a fan-out: the module that owns the rows (alerts) lists the user's subscriptions and tokens and sends one message per target. Production builds `createPushTransport` in [src/lib/app/pushTransport.server.ts](../app/pushTransport.server.ts) (`web-push` plus [push/fcm.server.ts](push/fcm.server.ts)); tests get `createMemoryPush` and assert `ctx.push.sent`, scripting answers with `willDeliver(...)`. `testCtx`'s memory push starts **unconfigured** (`webPublicKey()` null, `devicesConfigured()` false), like a zero-env process; pass `createMemoryPush({ webPublicKey, devicesConfigured })` to model a configured one.

### AI

- `ctx.ai.chatJson(system, user)` asks for one JSON-mode completion and answers the parsed object or `null`; `ctx.ai.configured()` says whether a key is set. `null` covers every legacy failure (no key, network, non-2xx, no string content, invalid JSON) — a caller validates the object and never retries here.
- Production builds `createCerebrasAi` in [src/lib/app/appCtx.server.ts](../app/appCtx.server.ts) (`ctx.config.cerebrasApiKey`/`cerebrasModel` are the same values); tests get `createMemoryAi`, script replies with `ctx.ai.script(...)` and assert `ctx.ai.calls`. `testCtx`'s memory AI starts **unconfigured** (`configured()` false), so a golden takes the legacy local-parser fallback; pass `createMemoryAi({ configured: true })` to model a keyed process.

### Outbound HTTP

- `ctx.http.request({ url, method?, headers?, body?, timeoutMs? })` answers `{ status, ok, body }` as text; a caller parses it. A non-2xx is a response, a network failure or timeout **rejects**, so the porting service keeps its legacy empty result.
- Default timeout is 10 s (the legacy geocoder's `AbortSignal.timeout`). Production builds `createFetchOutboundHttp` in [src/lib/app/appCtx.server.ts](../app/appCtx.server.ts); tests get `createMemoryHttp`, script replies per exact URL with `ctx.http.reply(url, { status, body })`, and assert `ctx.http.calls`. Pass `ctx.config.userAgent` as the Nominatim `User-Agent`.

### Database

- Repos take `db: Db`.
- Services pass `ctx.db` and use `withTx(ctx, (txCtx) => ...)` for atomic work.
- Tables come from `$lib/kernel/db/tables.server`.
- `runMigrations(db)` brings a database up to date at cold start (`hooks.server.ts`). `splitStatements(sql)` is the one statement split; `scripts/db-apply.mjs` and `db-exec.mjs` mirror it.
- `runMigrations` never throws. It returns `{ ok: true, applied }` when every pending file applied, or `{ ok: false, applied, failed }` when one failed: `applied` lists the files committed before it, and `failed` names the file that broke — or is `null` when the run failed outside a file (advisory lock, tracking table, unlock). A failed file is rolled back, and the next cold start retries it.
- One in-flight run is shared process-wide: a concurrent `runMigrations` call joins the first run's promise whatever `db` it passes, so only the first caller's connection is used.

### Testing

`testCtx`, `invoke*`, `rollbackTest`, `truncateAll`, `seedUser`, `manualScheduler`. The full guide is [docs/architecture/testing.md](../../../docs/architecture/testing.md).

The v2 projects pin UTC themselves: `unit`, `db` and `ui` set `test.env: { TZ: 'UTC' }` in [vite.config.ts](../../../vite.config.ts), which vitest writes into each worker before any test file loads, and the db project's globalSetup makes the test database's default time zone UTC. That is production parity (Node there runs in UTC, so Postgres renders `timestamptz` as `'2026-10-07 13:00:00+00'`), so a `npm run gate` or `npx vitest --project db` on a non-UTC machine behaves the same.

### Client

Browser-side pieces in `kernel/client`, plus `Ticker` and the `Scheduler` in `kernel/time`. They take their browser globals as injectable parameters with real defaults, so tests need no DOM and no `vi.mock`.

- `createApiClient(fetcher)` → `{ request(method, path, body?) }` returning `ApiResult<T>`; a module's `*.api.ts` wraps it with typed methods.
- `createToasts({ schedule })` → `success/error/info(text, action?)`, where `action` is `{ label, run }` for an Undo button; pass it to a state class and render `items` with kernel/ui's `Toaster` (K-08a). `memoryToasts()` records `{kind, text, action?}` for tests.
- `localPref({ key, version, fallback, parse, storage? })` → `read/write/clear` for one device preference.
- `new SearchBox(search, { debounceMs?, minLength?, schedule? })` → `query`, `results`, `failed`, `searchedFor`, `pending`, `setQuery`, `clear`.
- `new Ticker(clock, everyMs, schedule?)` → reactive `now`; call `start()` on mount and `stop()` on destroy.
- `copyOrShare(text, options, env?)` → `'shared' | 'copied' | 'cancelled' | 'failed'`.
- The offline mutation queue: `queueMutation`, `getPendingCount`, `replayPending`, `isOnline`, `subscribeToOnlineStatus`, `initOfflineSync`, plus its replay-policy helpers `sortReplayQueue`, `getReplayDisposition` and `shouldDropAfterReplay`.

### UI

Components and helpers in `kernel/ui`, imported by path. Props in, callbacks out: no `$app/*`, no domain module, no fetch.

- `Sheet` — `{ open, onclose, title, subtitle?, variant?: 'modal' | 'bottom', swipeToClose?, testid?, children, footer? }`: the dialog/sheet shell. `onclose` fires for Esc, the backdrop, the header button and a downward swipe; a child that already handled Esc (`preventDefault()`) keeps the sheet open. Test ids `testid` (default `sheet`), `${testid}-close`, `${testid}-backdrop`.
- `ConfirmAction` — `{ label, ask?, confirmLabel?, cancelLabel?, onconfirm?, variant?: 'default' | 'icon' | 'form' | 'text', formAction?, formFields?, pendingLabel?, disabled?, testid? }`: the two-step destructive control. The first click only asks; `onconfirm` fires once, and a Promise it returns keeps the ask open with both buttons disabled until it settles. `variant="icon"` is a row's trash trigger, `variant="form"` POSTs `formAction` with `formFields`, `variant="text"` is the legacy tasks footer's plain "Clear completed". Test ids `testid` (default `confirm-action`), `-confirm`, `-cancel`.
- `Pill` — `{ tone?, size?: 'default' | 'compact', truncate?, title?, testid?, children }`: the one chip. Tones `neutral | accent | warning | danger | success | category | categoryMuted | family | doneCount` (the count bold); `compact` is the row chip, `truncate` clips long names.
- `Skeleton` — `{ shape?: 'lines' | 'toggle' | 'row' | 'chips', lines?, label?, class?, testid? }`: `role="status"` placeholder named by `label` ("Loading checklist"); each shape is one legacy copy.
- `Toaster` — `{ items: ToastItem[], ondismiss: (id: number) => void }`: renders `createToasts(...).items` in one polite live region; an item's action runs, then dismisses.
- `trapFocus` — `use:trapFocus`: Tab/Shift+Tab cycle inside the node, the first control takes focus, destroy returns focus; disabled, `hidden` and `inert` subtrees and `input[type=hidden]` are skipped.
- `sheetSwipe` — `createSheetSwipe`, `startSheetSwipe`, `moveSheetSwipe`, `endSheetSwipe(state)`: pure swipe maths; `endSheetSwipe` reports `closed` past the legacy 100 px.
- `BrandMark` — `{ size?, class?, label? }`: the inline calendar glyph in `currentColor`, `aria-hidden` unless given a label.
- `DayNav` — `{ period?, isToday?, todayHref?, previousHref?, nextHref?, onToday?, onPrevious?, onNext?, leading? }`: one pill of Today/previous/next, each a link when given an href (an href beats a callback) and a disabled-until-it-has-a-callback button otherwise.
- `MentionInput` — `{ value, people?, everyone?, onsubmit?, submitOnEnter?, onchange?, placeholder?, class?, id?, 'aria-label'?, testid? }`: the `@`-suggest textarea; Enter picks the highlighted row while the list is open and otherwise submits (unless `submitOnEnter={false}`); Shift+Enter is a newline.
- `mentionFilter` — `filterMentions(fragment, people)` plus the prop types `MentionPerson` and `MentionEveryoneOption`.
- `colorHash` — `nameColor(name)`, `idColor(id)`, `initials(first, last?)`.

### Conformance (#131)

The design-conformance harness's shared half; the e2e side is `e2e/conformance/helpers.ts`.

- `collect` — `collectMeasurements(props)`: the in-page collector, run through `page.evaluate` (visible elements only).
- `rules` — `PROPERTIES`, `RULES` and the normalisers `normaliseColor`, `normaliseLength`, `normaliseKeyword`, `normaliseShadow`.
- `tokens` — `deriveTokens(pages)` (the reference token set from the marketing pages), `findDeviations(measurements, tokens)`, `formatDeviations(deviations)`.

## How to test

- `npm run test:mod -- kernel` runs the unit, ui and db projects for this folder (ui tests are the `*.svelte.test.ts` files, in jsdom).
- The db tests need Postgres: run `docker start familycalendar-db` (127.0.0.1:5433). The test database is rebuilt from `sql/migrations` on every run.

## Invariants

- 401 body is exactly `{"error":"Unauthorized"}` and 403 is `{"error":"Forbidden"}`: Android maps them (task-api-spec "Universal responses"). Pinned by `endpoint.test.ts › answers 401 …` and `› answers 403 …`.
- A malformed JSON body gets `400 {"error":"Invalid JSON"}`, never a 500. Pinned by `endpoint.test.ts › answers 400 {"error":"Invalid JSON"} …`. An endpoint that sets `malformedBody` answers that route's own pinned copy and status instead (groceries and the focus sessions: `400 {"error":"Invalid JSON body"}` on a malformed, unreadable or empty body), still never a 500. Pinned by `endpoint.test.ts › endpoint malformed body copy`.
- A repeated query key keeps the FIRST value for a scalar, as legacy `get(k)` did (`Object.fromEntries`'s last-value keep was the bug), and every value for a `queryArrays` key, as legacy `getAll(k)` did; an absent array key is `[]`. Pinned by `endpoint.test.ts › a repeated scalar key keeps the FIRST value …` and `› an array key with 2 values keeps them all …`.
- An AppError's extra fields merge into the body, but can't replace `error` (the 409 `openSessionId` contract). Pinned by `endpoint.test.ts › maps AppError …` and `appError.test.ts › puts extra fields …`.
- Rate-limit keys are `${scope}:${ip}`, the same as legacy `clientKey`, so every endpoint shares the one bucket map (issue 288's web + mobile sign-in). Pinned by `rateLimiter.test.ts › keys …`.
- Stored-secret hashes are byte-identical to the legacy ones. Pinned by `ids.test.ts › hashes UTF-8 bytes exactly like the legacy …`.
- New row ids keep the legacy 15-char a-z0-9 format. Pinned by `ids.test.ts › keeps the existing row-id format …`.
- db tests can only reach `127.0.0.1:5433/familycalendar_v2_test` (or `familycalendar_v2_test_<id>` via `V2_TEST_DB`), and unit tests can't reach any database (lane guards in `testDbConfig.ts`, `vitestSetup.unit.ts`) — enforced by those guards themselves; a guard that only throws inside the lane setup has no test of its own.
- `unit`, `db` and `ui` run in UTC (production's Node zone), and the test database's default `timezone` is UTC, so `timestamptz` renders as `'2026-10-07 13:00:00+00'` on any machine. Pinned by `utcEnvironment.test.ts › runs in UTC, like production` and `testDb.db.test.ts › renders timestamptz in UTC, the way production does`.
- Every `rollbackTest` leaves no rows behind, and service transactions inside it are savepoints. Pinned by `testDb.db.test.ts › leaves nothing behind afterwards`, `› runs service-level transactions as savepoints that can fail independently`.
- truncateAll resets in under 250 ms (median of 5); pinned by `testDb.db.test.ts › resets in under 250 ms`.
- truncateAll switches FK checks off only for its own transaction, so the next test's inserts are enforced again. Pinned by `testDb.db.test.ts › leaves foreign keys enforced …`.
- The migration runner is a no-op on an up-to-date database: `{ ok: true, applied: [] }`. Pinned by `migrationRunner.db.test.ts › applies nothing to the already-migrated test database …`.
- `ConfirmAction`'s first click only asks: nothing is confirmed until the confirm button is pressed. Pinned by `ConfirmAction.svelte.test.ts › asks before acting …`.
- `ConfirmAction` fires the caller's action exactly once and closes the ask in the same breath. Pinned by `ConfirmAction.svelte.test.ts › confirm calls onconfirm exactly once …`.
- A bottom sheet closes on a downward swipe of more than 100 px, and not at exactly 100. Pinned by `sheetSwipe.test.ts › tracks the downward offset and closes past the legacy 100 px threshold`, its `drag …` table and `Sheet.svelte.test.ts › closes the bottom variant on a downward swipe past the threshold`.
- Closing a sheet returns focus to the element that opened it. Pinned by `Sheet.svelte.test.ts › returns focus to the previously focused element when it closes`.
- `colorHash`'s pinned outputs never change: a name keeps its store and contact colour, and an id its avatar, across the rewrite. Pinned by `colorHash.test.ts › pins the name hash for …` and `› pins the avatar colour for …` (literals taken from the legacy functions, `colorHash.test.ts:4-7`).
- Mail posts the legacy `resend.emails.send` body: `from`, `to`, `subject`, `html`, plus `text` and `reply_to` only when the message gives them. Pinned by `resendMailer.test.ts › posts the legacy …` and `› carries text, reply_to …`; a refusal rejects, pinned by `› rejects with the provider message …`.
- One word for a dead push target: a Web Push 404/410 and an FCM `unregistered` token are both `dead`; every other refusal is `failed` and keeps the target. Pinned by `pushTransport.test.ts › reports a 404 or 410 subscription as dead …` and `› sends one device message per token and maps FCM results`.
- A push channel that is not configured sends nothing and answers `skipped`. Pinned by `pushTransport.test.ts › skips web push silently …` and `› skips device sends when FCM is not configured`.
- An AI completion answers `null` for every failure mode and makes no request without a key. Pinned by `cerebrasAi.test.ts › answers null for a refused request …`, `› answers null when the request itself throws` and `› makes no request and answers null without a key`.
- Every outbound HTTP request carries a timeout signal, a non-2xx is a response and a network failure rejects. Pinned by `fetchOutboundHttp.test.ts › passes the method, headers, body and a timeout signal …`, `› reports a non-2xx status as a response …` and `› propagates a network failure …`.
- `ctx.ids.random(count)` draws from `crypto.getRandomValues`, and the test ids' bytes count up without renumbering a row id. Pinned by `ids.test.ts › draws the requested number of random bytes` and `› draws bytes from their own counter …`.

## Depends on

- **May import:** kernel only (rule R1). The table files under `db/tables/` follow it too: they import their sibling tables plus the id and clock ports by relative path; [db/tables.server.ts](db/tables.server.ts) stays the one public import path.
- **Owns tables:** none: each table belongs to the module named for it in [scripts/arch/registry.mjs](../../../scripts/arch/registry.mjs) `TABLE_OWNERS`, even though its definition lives under `db/tables/`.
- **Called by:** every module, `src/lib/app`, and route files.
