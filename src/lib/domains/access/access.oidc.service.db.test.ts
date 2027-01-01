/**
 * OIDC sign-in against a scripted provider: begin builds the PKCE redirect,
 * complete trades the code, then signs in or creates the account by email.
 *
 * Doc: ./README.md#files
 */
import { describe, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { users } from '$lib/kernel/db/tables.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { accessTestIds } from './access.fixtures.server';
import { beginOidcLogin, completeOidcLogin } from './access.oidc.service.server';

const ISSUER = 'https://sso.home.test/application/o/planz';
const oidc = { issuer: ISSUER, clientId: 'planz', clientSecret: 'shh', label: 'Sign in with SSO' };
const discovery = JSON.stringify({
	authorization_endpoint: `${ISSUER}/authorize`,
	token_endpoint: `${ISSUER}/token`,
	userinfo_endpoint: `${ISSUER}/userinfo`
});

const NOW = '2026-05-03T12:00:00.000Z';

describe('oidc sign-in', () => {
	rollbackTest('answers disabled when not configured', async (db) => {
		const ctx = { ...testCtx({ db, now: NOW }), ids: accessTestIds() };
		expect(await beginOidcLogin(ctx, { redirectTo: '/calendar', client: 'web' })).toEqual({
			outcome: 'disabled'
		});
	});

	rollbackTest('creates the account on first sign-in, signs the same one in again, and hands Android a token', async (db) => {
		{
			const base = { ...testCtx({ db, now: NOW }), ids: accessTestIds() };
			const ctx = { ...base, config: { ...base.config, oidc } };
			base.http.reply(`${ISSUER}/.well-known/openid-configuration`, { body: discovery });
			base.http.reply(`${ISSUER}/token`, { body: JSON.stringify({ access_token: 'at' }) });
			base.http.reply(`${ISSUER}/userinfo`, {
				body: JSON.stringify({ email: 'Ann@Home.test', email_verified: true, given_name: 'Ann', family_name: 'Lee' })
			});

			const begun = await beginOidcLogin(ctx, { redirectTo: '/calendar', client: 'web' });
			if (begun.outcome !== 'redirect') throw new Error('expected redirect');
			const url = new URL(begun.url);
			expect(url.searchParams.get('code_challenge_method')).toBe('S256');
			expect(url.searchParams.get('redirect_uri')).toBe(`${ctx.config.siteUrl}/login/oidc/callback`);

			const first = await completeOidcLogin(ctx, {
				code: 'c',
				state: url.searchParams.get('state'),
				stateCookie: begun.stateCookie,
				actor: null,
				sessionId: null
			});
			expect(first.outcome).toBe('signed-in');

			const wrongState = await completeOidcLogin(ctx, {
				code: 'c',
				state: 'forged',
				stateCookie: begun.stateCookie,
				actor: null,
				sessionId: null
			});
			expect(wrongState.outcome).toBe('failed');

			const app = await beginOidcLogin(ctx, { redirectTo: '/calendar', client: 'android' });
			if (app.outcome !== 'redirect') throw new Error('expected redirect');
			const second = await completeOidcLogin(ctx, {
				code: 'c',
				state: new URL(app.url).searchParams.get('state'),
				stateCookie: app.stateCookie,
				actor: null,
				sessionId: null
			});
			expect(second.outcome).toBe('app-token');
			if (second.outcome === 'app-token') expect(second.token.startsWith('fp_')).toBe(true);
			expect(await db.select().from(users).where(eq(users.email, 'ann@home.test'))).toHaveLength(1);
		}
	});
});
