import { describe, expect, it } from 'vitest';
import { resolveSiteUrl } from './siteUrl';

describe('resolveSiteUrl', () => {
	it('prefers SITE_URL and drops trailing slashes', () => {
		expect(resolveSiteUrl('https://planz.home.ts.net/', 'production')).toBe(
			'https://planz.home.ts.net'
		);
	});
	it('keeps the legacy per-environment origins when unset', () => {
		expect(resolveSiteUrl(undefined, 'development')).toBe('http://localhost:5173');
		expect(resolveSiteUrl('  ', 'test')).toBe('https://test.familyplanz.com');
		expect(resolveSiteUrl(undefined, 'production')).toBe('https://familyplanz.com');
	});
});
