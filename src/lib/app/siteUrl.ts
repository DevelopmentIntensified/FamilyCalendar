/**
 * The public origin mailed links and the OIDC redirect URI point at.
 *
 * `SITE_URL` wins when set (self-hosting; Vercel leaves it unset). Otherwise
 * the legacy `getUrl()` rule: localhost while developing, the test host under
 * NODE_ENV=test, the marketing origin in production.
 */
export function resolveSiteUrl(siteUrl: string | undefined, nodeEnv: string | undefined): string {
	const configured = siteUrl?.trim().replace(/\/+$/, '');
	if (configured) return configured;
	if (nodeEnv === 'development') return 'http://localhost:5173';
	if (nodeEnv === 'test') return 'https://test.familyplanz.com';
	return 'https://familyplanz.com';
}
