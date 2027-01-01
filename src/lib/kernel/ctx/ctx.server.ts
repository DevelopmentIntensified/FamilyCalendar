/**
 * Ctx = every side-effecting dependency a service may use, passed explicitly
 * as the FIRST argument of every service function:
 *
 *   export async function createTask(ctx: Ctx, actor: Actor, input: NewTask): Promise<Task>
 *
 * Production builds one Ctx per process (src/lib/app/appCtx.server.ts) and
 * the hooks put it on `event.locals.ctx`. Tests build one with
 * `testCtx()` (src/lib/kernel/testing/testCtx.server.ts) and swap any port.
 * This is why no test ever needs `vi.mock` (arch rule R9).
 *
 * Add a port only when a ported module needs it (mail, push, ai, http ...):
 * recipe in docs/rewrite/playbooks/add-a-port.md.
 *
 * Doc: src/lib/kernel/README.md#ctx-and-actor
 */
import type { Ai } from '../ai/ai';
import type { Db } from '../db/database.server';
import type { Http } from '../http/outboundHttp';
import type { Ids } from '../ids/ids';
import type { Log } from '../log/jsonLog';
import type { Mailer } from '../mail/mailer';
import type { Push } from '../push/push';
import type { RateLimiter } from '../ratelimit/rateLimiter';
import type { Clock } from '../time/clock';

/** A server fault (5xx) worth filing as a bug report. */
export type Fault = {
	readonly status: number;
	readonly message: string;
	readonly path: string;
	readonly userId: string | null;
};

/** Files faults; fire-and-forget, never throws, throttles itself. */
export type FaultReporter = {
	report(fault: Fault): void;
};

/** OpenID Connect sign-in against the household's own identity provider (self-hosting). */
export type OidcConfig = {
	/** Issuer URL; `/.well-known/openid-configuration` is fetched from it. */
	readonly issuer: string;
	readonly clientId: string;
	readonly clientSecret: string;
	/** Text of the sign-in button. */
	readonly label: string;
};

/** Configuration values read once from the environment by src/lib/app. */
export type AppConfig = {
	/** Shared secret for `/api/cron/*` (Vercel Cron). Null = cron endpoints refuse everyone. */
	readonly cronSecret: string | null;
	/** Signs session cookies (`BETTER_AUTH_SECRET`); resolved fail-closed by `src/lib/app`. */
	readonly sessionSecret: string;
	/** Peppers email-code digests (`EMAILSECRET`); resolved fail-closed by `src/lib/app` (Q-117). */
	readonly codePepper: string;
	/** True in production: the session cookie gets `Secure`, and a missing secret refuses to boot. */
	readonly production: boolean;
	/** Default module-mail sender (`NOREPLYEMAIL`), for a service that must pass `from` explicitly. */
	readonly mailFrom: string;
	/** Public site origin for mailed links (`getUrl()`): absolute links in invite, claim and auth mail. */
	readonly siteUrl: string;
	/** Web Push public key (`VAPID_PUBLIC_KEY`) — also what `GET /api/push/public-key` answers. */
	readonly vapidPublicKey: string | null;
	/** Web Push private key (`VAPID_PRIVATE_KEY`); the transport stays off unless both halves are set. */
	readonly vapidPrivateKey: string | null;
	/** VAPID contact (`VAPID_SUBJECT`, the legacy `mailto:` default). */
	readonly vapidSubject: string;
	/** FCM service-account key (`FCM_SERVICE_ACCOUNT_JSON`), raw JSON or base64 of it. Null = no device push. */
	readonly fcmServiceAccount: string | null;
	/** Cerebras API key (`CEREBRAS_API_KEY`). Null = no cloud parse; `/api/parse-event` uses its regex parser. */
	readonly cerebrasApiKey: string | null;
	/** Cerebras model id (`CEREBRAS_MODEL`, legacy default `gpt-oss-120b`). */
	readonly cerebrasModel: string;
	/** `User-Agent` for outbound calls (the legacy Nominatim literal). */
	readonly userAgent: string;
	/** OIDC sign-in (`OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`). Null = no SSO button, routes answer 404. */
	readonly oidc: OidcConfig | null;
	/**
	 * `ALLOW_PRIVATE_NETWORKS=1` (self-hosting): server-side requests to an address a person typed
	 * (feeds, Nextcloud) may reach the home network. Off on the public site.
	 */
	readonly allowPrivateNetworks: boolean;
};

export type Ctx = {
	readonly db: Db;
	readonly clock: Clock;
	readonly ids: Ids;
	readonly log: Log;
	readonly limiter: RateLimiter;
	readonly mail: Mailer;
	readonly push: Push;
	readonly ai: Ai;
	readonly http: Http;
	readonly faults: FaultReporter;
	readonly config: AppConfig;
};
