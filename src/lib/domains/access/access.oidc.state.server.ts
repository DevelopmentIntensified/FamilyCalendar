/**
 * access OIDC state: PKCE and the signed one-shot state cookie (node:crypto).
 * The rules file owns the shapes; this file only mints and checks them.
 *
 * Doc: ./README.md#files
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { OidcState } from './access.oidc.rules';

const base64url = (bytes: Buffer): string => bytes.toString('base64url');

/** A fresh state, PKCE verifier and their challenge. */
export function newPkce(): { state: string; verifier: string; challenge: string } {
	const verifier = base64url(randomBytes(32));
	return {
		state: base64url(randomBytes(16)),
		verifier,
		challenge: base64url(createHash('sha256').update(verifier).digest())
	};
}

function sign(secret: string, payload: string): string {
	return createHmac('sha256', secret).update(`oidc:${payload}`).digest('base64url');
}

/** `payload.signature`, both base64url, safe in a cookie value. */
export function sealOidcState(secret: string, value: OidcState): string {
	const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
	return `${payload}.${sign(secret, payload)}`;
}

/** The state back, or null for a forged, mangled or expired cookie. */
export function openOidcState(secret: string, cookie: string | undefined, nowMs: number): OidcState | null {
	if (!cookie) return null;
	const [payload, signature, ...rest] = cookie.split('.');
	if (!payload || !signature || rest.length > 0) return null;
	const expected = Buffer.from(sign(secret, payload));
	const actual = Buffer.from(signature);
	if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
	try {
		const value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as OidcState;
		if (
			typeof value.state !== 'string' ||
			typeof value.verifier !== 'string' ||
			typeof value.redirectTo !== 'string' ||
			(value.client !== 'web' && value.client !== 'android') ||
			typeof value.expiresAt !== 'number' ||
			value.expiresAt < nowMs
		) {
			return null;
		}
		return value;
	} catch {
		return null;
	}
}
