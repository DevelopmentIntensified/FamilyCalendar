import { describe, expect, it } from 'vitest';
import { resolveOidcConfig } from './oidcConfig';

describe('resolveOidcConfig', () => {
	it('is off unless all three settings are present', () => {
		expect(resolveOidcConfig({})).toBeNull();
		expect(resolveOidcConfig({ OIDC_ISSUER: 'https://sso.example', OIDC_CLIENT_ID: 'a' })).toBeNull();
	});
	it('trims the issuer and defaults the label', () => {
		expect(
			resolveOidcConfig({
				OIDC_ISSUER: 'https://sso.example/application/o/planz/',
				OIDC_CLIENT_ID: 'id',
				OIDC_CLIENT_SECRET: 'secret'
			})
		).toEqual({
			issuer: 'https://sso.example/application/o/planz',
			clientId: 'id',
			clientSecret: 'secret',
			label: 'Sign in with SSO'
		});
	});
});
