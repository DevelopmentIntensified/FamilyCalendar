/**
 * access OIDC sign-in (self-hosting): authorization-code flow with PKCE
 * against the household's own identity provider (Authentik, Keycloak, ...).
 *
 * `beginOidcLogin` builds the provider URL and the sealed state cookie;
 * `completeOidcLogin` checks the state, trades the code for an access token,
 * reads the person's email and names from `userinfo` (the token came straight
 * from the provider's TLS endpoint, so no ID-token signature check is needed,
 * OIDC Core 3.1.3.7), then signs an existing account in or creates one, and
 * either starts the cookie session or — for the Android app — mints an `fp_`
 * token. Accounts are matched by email, the same key every other door uses.
 *
 * Doc: ./README.md#files
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx, OidcConfig } from '$lib/kernel/ctx/ctx.server';
import {
	createEmailPerson,
	endSession,
	ensurePersonSettings,
	findPersonForSignIn,
	mintApiToken,
	startSession,
	type SessionCookie
} from '$lib/domains/identity/index.server';
import { ensurePersonalCalendar } from '$lib/domains/calendar/index.server';
import { mobileTokenName } from './access.device.rules';
import {
	OIDC_CALLBACK_PATH,
	OIDC_STATE_TTL_MS,
	parseDiscovery,
	profileFromClaims,
	type OidcClient,
	type OidcEndpoints,
	type OidcState
} from './access.oidc.rules';
import { newPkce, openOidcState, sealOidcState } from './access.oidc.state.server';
import { isGuestPerson } from './access.person.rules';

function redirectUri(ctx: Ctx): string {
	return `${ctx.config.siteUrl}${OIDC_CALLBACK_PATH}`;
}

async function discover(ctx: Ctx, oidc: OidcConfig): Promise<OidcEndpoints | null> {
	const response = await ctx.http.request({
		url: `${oidc.issuer}/.well-known/openid-configuration`,
		headers: { 'user-agent': ctx.config.userAgent, accept: 'application/json' }
	});
	return response.ok ? parseDiscovery(response.body) : null;
}

export type BeginOidc =
	| { readonly outcome: 'disabled' }
	| { readonly outcome: 'unavailable' }
	| { readonly outcome: 'redirect'; readonly url: string; readonly stateCookie: string };

export async function beginOidcLogin(
	ctx: Ctx,
	input: { readonly redirectTo: string; readonly client: OidcClient }
): Promise<BeginOidc> {
	const oidc = ctx.config.oidc;
	if (!oidc) return { outcome: 'disabled' };
	const endpoints = await discover(ctx, oidc).catch(() => null);
	if (!endpoints) return { outcome: 'unavailable' };

	const pkce = newPkce();
	const url = new URL(endpoints.authorization);
	url.searchParams.set('response_type', 'code');
	url.searchParams.set('client_id', oidc.clientId);
	url.searchParams.set('redirect_uri', redirectUri(ctx));
	url.searchParams.set('scope', 'openid email profile');
	url.searchParams.set('state', pkce.state);
	url.searchParams.set('code_challenge', pkce.challenge);
	url.searchParams.set('code_challenge_method', 'S256');
	const stateCookie = sealOidcState(ctx.config.sessionSecret, {
		state: pkce.state,
		verifier: pkce.verifier,
		redirectTo: input.redirectTo,
		client: input.client,
		expiresAt: ctx.clock.now().getTime() + OIDC_STATE_TTL_MS
	});
	return { outcome: 'redirect', url: url.toString(), stateCookie };
}

export type CompleteOidc =
	| { readonly outcome: 'failed' }
	| { readonly outcome: 'unverified' }
	| {
			readonly outcome: 'signed-in';
			readonly cookie: SessionCookie;
			readonly redirectTo: string;
	  }
	| { readonly outcome: 'app-token'; readonly token: string };

export async function completeOidcLogin(
	ctx: Ctx,
	input: {
		readonly code: string | null;
		readonly state: string | null;
		readonly stateCookie: string | undefined;
		readonly actor: Actor | null;
		readonly sessionId: string | null;
	}
): Promise<CompleteOidc> {
	const oidc = ctx.config.oidc;
	const saved: OidcState | null = openOidcState(
		ctx.config.sessionSecret,
		input.stateCookie,
		ctx.clock.now().getTime()
	);
	if (!oidc || !saved || !input.code || input.state !== saved.state) return { outcome: 'failed' };

	try {
		const endpoints = await discover(ctx, oidc);
		if (!endpoints) return { outcome: 'failed' };
		const tokenResponse = await ctx.http.request({
			url: endpoints.token,
			method: 'POST',
			headers: {
				'content-type': 'application/x-www-form-urlencoded',
				accept: 'application/json',
				'user-agent': ctx.config.userAgent
			},
			body: new URLSearchParams({
				grant_type: 'authorization_code',
				code: input.code,
				redirect_uri: redirectUri(ctx),
				client_id: oidc.clientId,
				client_secret: oidc.clientSecret,
				code_verifier: saved.verifier
			}).toString()
		});
		if (!tokenResponse.ok) return { outcome: 'failed' };
		const accessToken = (JSON.parse(tokenResponse.body) as { access_token?: unknown }).access_token;
		if (typeof accessToken !== 'string' || !accessToken) return { outcome: 'failed' };

		const info = await ctx.http.request({
			url: endpoints.userinfo,
			headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' }
		});
		if (!info.ok) return { outcome: 'failed' };
		const claims = profileFromClaims(info.body);
		if (!claims.ok) return { outcome: claims.reason === 'unverified' ? 'unverified' : 'failed' };
		const { profile } = claims;

		const lookup = await findPersonForSignIn(ctx, profile.email);
		const person =
			lookup.person ??
			(await (async () => {
				const created = await createEmailPerson(ctx, {
					email: profile.email,
					firstName: profile.firstName,
					lastName: profile.lastName
				});
				await ensurePersonalCalendar(ctx, created.id);
				return created;
			})());
		await ensurePersonSettings(ctx, person.id);

		if (saved.client === 'android') {
			const minted = await mintApiToken(
				ctx,
				{ id: person.id, email: person.email, isAdmin: false, via: 'token' },
				{ name: mobileTokenName('SSO') }
			);
			return { outcome: 'app-token', token: minted.token };
		}

		const started = await startSession(ctx, person.id);
		// As every other door: a guest who signs in as a real account loses the guest session.
		if (
			input.actor &&
			input.sessionId &&
			isGuestPerson(input.actor) &&
			input.actor.id !== person.id &&
			input.sessionId !== started.session.id
		) {
			await endSession(ctx, input.sessionId);
		}
		return { outcome: 'signed-in', cookie: started.cookie, redirectTo: saved.redirectTo };
	} catch (cause) {
		ctx.log.warn('oidc_login_failed', { message: cause instanceof Error ? cause.message : 'unknown' });
		return { outcome: 'failed' };
	}
}
