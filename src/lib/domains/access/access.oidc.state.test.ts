import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { OidcState } from './access.oidc.rules';
import { newPkce, openOidcState, sealOidcState } from './access.oidc.state.server';

const state: OidcState = {
	state: 's',
	verifier: 'v',
	redirectTo: '/calendar',
	client: 'web',
	expiresAt: 2000
};

describe('oidc state cookie', () => {
	it('round-trips and rejects tampering, a wrong secret and expiry', () => {
		const sealed = sealOidcState('secret', state);
		expect(openOidcState('secret', sealed, 1000)).toEqual(state);
		expect(openOidcState('other', sealed, 1000)).toBeNull();
		expect(openOidcState('secret', sealed, 3000)).toBeNull();
		expect(openOidcState('secret', `x${sealed}`, 1000)).toBeNull();
		expect(openOidcState('secret', undefined, 1000)).toBeNull();
	});
});

describe('newPkce', () => {
	it('challenges the verifier with S256', () => {
		const { verifier, challenge } = newPkce();
		expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
	});
});

