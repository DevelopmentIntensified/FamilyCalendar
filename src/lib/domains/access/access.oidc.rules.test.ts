import { describe, expect, it } from 'vitest';
import { parseDiscovery, profileFromClaims } from './access.oidc.rules';

describe('parseDiscovery', () => {
	it('needs the three endpoints', () => {
		expect(parseDiscovery('{"authorization_endpoint":"a","token_endpoint":"t","userinfo_endpoint":"u"}')).toEqual({
			authorization: 'a',
			token: 't',
			userinfo: 'u'
		});
		expect(parseDiscovery('{"token_endpoint":"t"}')).toBeNull();
		expect(parseDiscovery('nope')).toBeNull();
	});
});

describe('profileFromClaims', () => {
	it('reads given and family names', () => {
		expect(
			profileFromClaims('{"email":"Ann@Home.test","given_name":"Ann","family_name":"Lee","email_verified":true}')
		).toEqual({ ok: true, profile: { email: 'ann@home.test', firstName: 'Ann', lastName: 'Lee' } });
	});
	it('splits name when there are no given/family names', () => {
		expect(profileFromClaims('{"email":"a@b.c","name":"Ann Marie Lee"}')).toEqual({
			ok: true,
			profile: { email: 'a@b.c', firstName: 'Ann', lastName: 'Marie Lee' }
		});
	});
	it('refuses an unverified or missing email', () => {
		expect(profileFromClaims('{"email":"a@b.c","email_verified":false}')).toEqual({ ok: false, reason: 'unverified' });
		expect(profileFromClaims('{"name":"x"}')).toEqual({ ok: false, reason: 'invalid' });
		expect(profileFromClaims('x')).toEqual({ ok: false, reason: 'invalid' });
	});
});
