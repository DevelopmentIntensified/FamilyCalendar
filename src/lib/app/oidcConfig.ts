import type { OidcConfig } from '$lib/kernel/ctx/ctx.server';

/** OIDC sign-in is on only when issuer, client id and client secret are all set. */
export function resolveOidcConfig(env: Record<string, string | undefined>): OidcConfig | null {
	const issuer = env.OIDC_ISSUER?.trim().replace(/\/+$/, '');
	const clientId = env.OIDC_CLIENT_ID?.trim();
	const clientSecret = env.OIDC_CLIENT_SECRET?.trim();
	if (!issuer || !clientId || !clientSecret) return null;
	return { issuer, clientId, clientSecret, label: env.OIDC_LABEL?.trim() || 'Sign in with SSO' };
}
