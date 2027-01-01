import { describe, expect, it } from 'vitest';
import {
	cleanNextcloudPath,
	encodeNextcloudPath,
	nextcloudEntryUrl,
	normalizeNextcloudUrl,
	parentNextcloudPath,
	parseNextcloudListing
} from './calendar.nextcloud.rules';

const PUBLIC = { allowHttp: false, allowPrivate: false };
const HOME = { allowHttp: false, allowPrivate: true };

describe('normalizeNextcloudUrl', () => {
	it.each([
		['https://cloud.example.com', 'https://cloud.example.com'],
		['  https://cloud.example.com/  ', 'https://cloud.example.com'],
		['https://example.com/nextcloud/', 'https://example.com/nextcloud'],
		['https://cloud.example.com/remote.php/dav/files/sam', 'https://cloud.example.com'],
		['https://cloud.example.com/?x=1#y', 'https://cloud.example.com']
	])('keeps %s as %s', (raw, expected) => {
		expect(normalizeNextcloudUrl(raw, PUBLIC)).toBe(expected);
	});

	it.each([
		'',
		'cloud.example.com',
		'http://cloud.example.com',
		'https://sam:pw@cloud.example.com',
		'https://localhost',
		'https://169.254.169.254',
		'https://192.168.1.5',
		'https://nas.lan',
		'ftp://cloud.example.com'
	])('refuses %s on the public site', (raw) => {
		expect(normalizeNextcloudUrl(raw, PUBLIC)).toBeNull();
	});

	it('allows a home server when self-hosted, but still never loopback or metadata', () => {
		expect(normalizeNextcloudUrl('https://192.168.1.5', HOME)).toBe('https://192.168.1.5');
		expect(normalizeNextcloudUrl('https://nas.lan:8443/nc', HOME)).toBe('https://nas.lan:8443/nc');
		expect(normalizeNextcloudUrl('https://127.0.0.1', HOME)).toBeNull();
		expect(normalizeNextcloudUrl('https://169.254.169.254', HOME)).toBeNull();
	});
});

describe('paths', () => {
	it('cleans a folder path and refuses one that climbs out', () => {
		expect(cleanNextcloudPath('')).toBe('');
		expect(cleanNextcloudPath('/')).toBe('');
		expect(cleanNextcloudPath('Documents//Leases/')).toBe('/Documents/Leases');
		expect(cleanNextcloudPath('/a/../b')).toBeNull();
		expect(cleanNextcloudPath('/a/./b')).toBeNull();
		expect(cleanNextcloudPath('/a\\b')).toBeNull();
		expect(cleanNextcloudPath('/a\nb')).toBeNull();
	});

	it('finds the parent and encodes names', () => {
		expect(parentNextcloudPath('')).toBeNull();
		expect(parentNextcloudPath('/Documents')).toBe('');
		expect(parentNextcloudPath('/Documents/Leases')).toBe('/Documents');
		expect(encodeNextcloudPath('/My Docs/a&b.pdf')).toBe('/My%20Docs/a%26b.pdf');
	});
});

describe('nextcloudEntryUrl', () => {
	it('links a file by its id and a folder to its Files view', () => {
		expect(
			nextcloudEntryUrl('https://c.example.com', {
				path: '/a/b.pdf',
				folder: false,
				fileId: '0042'
			})
		).toBe('https://c.example.com/f/0042');
		expect(
			nextcloudEntryUrl('https://c.example.com', { path: '/a/Leases', folder: true, fileId: '7' })
		).toBe('https://c.example.com/apps/files/?dir=%2Fa%2FLeases');
	});
});

const LISTING = `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
 <d:response><d:href>/nextcloud/remote.php/dav/files/sam/Documents/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><oc:fileid>5</oc:fileid></d:prop></d:propstat></d:response>
 <d:response><d:href>/nextcloud/remote.php/dav/files/sam/Documents/Lease%202027.pdf</d:href>
  <d:propstat><d:prop><d:displayname>Lease 2027.pdf</d:displayname><d:getcontenttype>application/pdf</d:getcontenttype><d:resourcetype/><oc:fileid>0042</oc:fileid></d:prop></d:propstat></d:response>
 <d:response><d:href>/nextcloud/remote.php/dav/files/sam/Documents/Rent%20%26%20Bills/</d:href>
  <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><oc:fileid>9</oc:fileid></d:prop></d:propstat></d:response>
 <d:response><d:href>/nextcloud/remote.php/dav/files/sam/Documents/a.txt</d:href>
  <d:propstat><d:prop><d:getcontenttype>text/plain</d:getcontenttype><d:resourcetype/><oc:fileid>11</oc:fileid></d:prop></d:propstat></d:response>
</d:multistatus>`;

describe('parseNextcloudListing', () => {
	it('lists the folder`s entries, folders first, leaving the folder itself out', () => {
		const entries = parseNextcloudListing(LISTING, {
			baseUrl: 'https://c.example.com/nextcloud',
			davRoot: '/remote.php/dav/files/sam',
			self: '/Documents'
		});
		expect(entries.map((e) => [e.name, e.folder])).toEqual([
			['Rent & Bills', true],
			['a.txt', false],
			['Lease 2027.pdf', false]
		]);
		expect(entries[2]).toMatchObject({
			path: '/Documents/Lease 2027.pdf',
			mime: 'application/pdf',
			fileId: '0042',
			url: 'https://c.example.com/nextcloud/f/0042'
		});
		expect(entries[0].path).toBe('/Documents/Rent & Bills');
	});

	it('reads the root listing and ignores answers that are not a listing', () => {
		const root = parseNextcloudListing(
			'<d:multistatus xmlns:d="DAV:"><d:response><d:href>/remote.php/dav/files/sam/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response></d:multistatus>',
			{ baseUrl: 'https://c.example.com', davRoot: '/remote.php/dav/files/sam', self: '' }
		);
		expect(root).toEqual([]);
		expect(
			parseNextcloudListing('<html>nope</html>', { baseUrl: 'x', davRoot: '/r', self: '' })
		).toEqual([]);
	});
});
