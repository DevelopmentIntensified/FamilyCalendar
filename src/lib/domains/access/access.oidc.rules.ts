/**
 * access OIDC rules: the pure parts of "Sign in with your own identity
 * provider" (self-hosting) — PKCE, the signed one-shot state cookie, and
 * reading a person out of the provider's userinfo claims. No I/O, no clock.
 *
 * Doc: ./README.md#files
 */
/** The cookie that carries the sign-in's state between the redirect and the callback. */
export const OIDC_STATE_COOKIE = 'fp_oidc';
/** The provider's answer must come back within ten minutes. */
export const OIDC_STATE_TTL_MS = 10 * 60 * 1000;
export const OIDC_CALLBACK_PATH = '/login/oidc/callback';
/** `?client=android` hands the finished sign-in back to the app as a `fp_` token. */
export const OIDC_ANDROID_RETURN = 'com.familyplanz.app://oidc';
export const OIDC_FAILED_MESSAGE = 'Single sign-on failed, please try again.';
export const OIDC_UNVERIFIED_MESSAGE =
	'Your identity provider has not verified this email address, so it cannot sign in.';

export type OidcClient = 'web' | 'android';

export type OidcState = {
	readonly state: string;
	readonly verifier: string;
	readonly redirectTo: string;
	readonly client: OidcClient;
	readonly expiresAt: number;
};

/** The provider endpoints this feature uses, read from its discovery document. */
export type OidcEndpoints = {
	readonly authorization: string;
	readonly token: string;
	readonly userinfo: string;
};

export function parseDiscovery(body: string): OidcEndpoints | null {
	try {
		const doc = JSON.parse(body) as Record<string, unknown>;
		const { authorization_endpoint: a, token_endpoint: t, userinfo_endpoint: u } = doc;
		if (typeof a !== 'string' || typeof t !== 'string' || typeof u !== 'string') return null;
		return { authorization: a, token: t, userinfo: u };
	} catch {
		return null;
	}
}

export type OidcProfile = {
	readonly email: string;
	readonly firstName: string;
	readonly lastName: string;
};

/**
 * A person from the userinfo claims: an email is required and must not be
 * flagged unverified (an explicit `email_verified: false` is refused). Names
 * come from `given_name`/`family_name`, else the `name`/`preferred_username`
 * split at the first space.
 */
export function profileFromClaims(
	body: string
): { ok: true; profile: OidcProfile } | { ok: false; reason: 'unverified' | 'invalid' } {
	let claims: Record<string, unknown>;
	try {
		claims = JSON.parse(body) as Record<string, unknown>;
	} catch {
		return { ok: false, reason: 'invalid' };
	}
	const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
	if (!email.includes('@')) return { ok: false, reason: 'invalid' };
	if (claims.email_verified === false) return { ok: false, reason: 'unverified' };
	const str = (key: string): string => (typeof claims[key] === 'string' ? (claims[key] as string).trim() : '');
	let firstName = str('given_name');
	let lastName = str('family_name');
	if (!firstName) {
		const full = str('name') || str('preferred_username') || email.split('@')[0];
		const [first, ...others] = full.split(/\s+/);
		firstName = first;
		lastName = lastName || others.join(' ');
	}
	return { ok: true, profile: { email, firstName, lastName } };
}
