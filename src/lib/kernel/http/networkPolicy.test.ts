import { describe, expect, it } from 'vitest';
import { isBlockedAddress, isBlockedHost } from './networkPolicy';

const PUBLIC = { allowPrivate: false };
const HOME = { allowPrivate: true };

describe('isBlockedHost', () => {
	it.each([
		'localhost',
		'app.localhost',
		'127.0.0.1',
		'0.0.0.0',
		'169.254.169.254',
		'[::1]',
		'::ffff:10.0.0.1',
		'metadata.google.internal'
	])('refuses %s on both policies', (host) => {
		expect(isBlockedHost(host, PUBLIC)).toBe(true);
		expect(isBlockedHost(host, HOME)).toBe(true);
	});

	it.each([
		'10.1.2.3',
		'172.16.0.5',
		'172.31.9.9',
		'192.168.1.20',
		'100.64.0.1',
		'fd12::1',
		'nas',
		'cloud.home.arpa',
		'files.lan',
		'printer.local'
	])('refuses %s publicly but allows it when self-hosted', (host) => {
		expect(isBlockedHost(host, PUBLIC)).toBe(true);
		expect(isBlockedHost(host, HOME)).toBe(false);
	});

	it.each(['cloud.example.com', '8.8.8.8', '172.32.0.1', '172.15.0.1', '100.63.0.1'])(
		'allows %s on both',
		(host) => {
			expect(isBlockedHost(host, PUBLIC)).toBe(false);
			expect(isBlockedHost(host, HOME)).toBe(false);
		}
	);
});

describe('isBlockedAddress', () => {
	it('judges a resolved address', () => {
		expect(isBlockedAddress('10.0.0.8', PUBLIC)).toBe(true);
		expect(isBlockedAddress('10.0.0.8', HOME)).toBe(false);
		expect(isBlockedAddress('93.184.216.34', PUBLIC)).toBe(false);
		expect(isBlockedAddress('fe80::1', HOME)).toBe(true);
	});
});
