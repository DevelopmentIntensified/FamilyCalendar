import { describe, expect, it } from 'vitest';
import {
	documentTitleFor,
	normalizeDocumentUrl,
	normalizeFeedUrl,
	planFeedSync
} from './calendar.feeds.rules';
import { parseIcsWithUids, type IcsEventWithUid } from './calendar.ics.rules';

const draft = (title: string, day = '2027-03-01') => ({
	title,
	startIso: `${day}T00:00:00.000Z`,
	endIso: null,
	allDay: true,
	location: null,
	description: null,
	recurrenceFrequency: null,
	recurrenceInterval: null,
	recurrenceByDay: null,
	recurrenceCount: null,
	recurrenceUntil: null
});
const entry = (uid: string | null, title: string, isOverride = false): IcsEventWithUid => ({
	uid,
	isOverride,
	draft: draft(title)
});

describe('normalizeFeedUrl', () => {
	it.each([
		[
			'https://leases.example.com/feed.ics?token=abc',
			'https://leases.example.com/feed.ics?token=abc'
		],
		['webcal://leases.example.com/feed.ics', 'https://leases.example.com/feed.ics'],
		['  https://8.8.4.4:8080/cal.ics  ', 'https://8.8.4.4:8080/cal.ics']
	])('accepts %s', (raw, expected) => {
		expect(normalizeFeedUrl(raw, false)).toBe(expected);
	});

	it.each([
		'',
		'not a url',
		'http://leases.example.com/feed.ics',
		'https://user:pw@leases.example.com/x.ics',
		'https://localhost/x.ics',
		'https://127.0.0.1/x.ics',
		'https://169.254.169.254/latest',
		'https://[::1]/x.ics',
		'file:///etc/passwd',
		'ftp://x.example.com/a.ics'
	])('refuses %s', (raw) => {
		expect(normalizeFeedUrl(raw, false)).toBeNull();
	});

	it('allows a home-network feed only when self-hosted', () => {
		expect(normalizeFeedUrl('https://192.168.1.20/cal.ics', false)).toBeNull();
		expect(normalizeFeedUrl('https://192.168.1.20/cal.ics', false, true)).toBe(
			'https://192.168.1.20/cal.ics'
		);
	});

	it('allows http only when asked (local development)', () => {
		expect(normalizeFeedUrl('http://leases.example.com/a.ics', true)).toBe(
			'http://leases.example.com/a.ics'
		);
	});
});

describe('planFeedSync', () => {
	it('adds new entries, refreshes linked ones, leaves a deleted one out', () => {
		const plan = planFeedSync(
			[entry('a', 'Lease start'), entry('b', 'Rent due'), entry('c', 'Inspection')],
			[
				{ uid: 'a', eventId: 'ev-a' },
				{ uid: 'b', eventId: null }
			]
		);
		expect(plan.add.map((row) => row.uid)).toEqual(['c']);
		expect(plan.refresh.map((row) => row.eventId)).toEqual(['ev-a']);
		expect(plan.remove).toEqual([]);
		expect(plan.forget).toEqual([]);
	});

	it('removes events whose entry left the feed, and forgets deleted ones too', () => {
		const plan = planFeedSync(
			[entry('a', 'Lease start')],
			[
				{ uid: 'a', eventId: 'ev-a' },
				{ uid: 'b', eventId: 'ev-b' },
				{ uid: 'c', eventId: null }
			]
		);
		expect(plan.remove).toEqual(['ev-b']);
		expect(plan.forget).toEqual(['b', 'c']);
	});

	it('makes a uid for an entry without one and skips overrides and repeats', () => {
		const plan = planFeedSync(
			[
				entry(null, 'No uid'),
				entry('x', 'Series'),
				entry('x', 'Series again'),
				entry('x', 'Moved', true)
			],
			[]
		);
		expect(plan.add.map((row) => row.uid)).toEqual(['nouid:No uid|2027-03-01T00:00:00.000Z', 'x']);
		expect(plan.skipped).toBe(2);
	});
});

describe('parseIcsWithUids', () => {
	const ics = [
		'BEGIN:VCALENDAR',
		'BEGIN:VEVENT',
		'UID:lease-1@leases',
		'SUMMARY:Lease ends',
		'DTSTART;VALUE=DATE:20270831',
		'END:VEVENT',
		'BEGIN:VEVENT',
		'UID:lease-1@leases',
		'RECURRENCE-ID;VALUE=DATE:20270901',
		'SUMMARY:Moved',
		'DTSTART;VALUE=DATE:20270902',
		'END:VEVENT',
		'END:VCALENDAR'
	].join('\r\n');

	it('keeps the uid and flags the override', () => {
		const parsed = parseIcsWithUids(ics);
		expect(parsed.map((row) => [row.uid, row.isOverride, row.draft.title])).toEqual([
			['lease-1@leases', false, 'Lease ends'],
			['lease-1@leases', true, 'Moved']
		]);
		expect(parsed[0]?.draft.allDay).toBe(true);
	});
});

describe('document links', () => {
	it('accepts http(s) addresses, adds https to a bare host', () => {
		expect(normalizeDocumentUrl('https://cloud.example.com/f/123')).toBe(
			'https://cloud.example.com/f/123'
		);
		expect(normalizeDocumentUrl('docs.example.com/lease.pdf')).toBe(
			'https://docs.example.com/lease.pdf'
		);
	});

	it.each([
		'',
		'javascript:alert(1)',
		'data:text/html,hi',
		'https://u:p@a.example.com/',
		'hello',
		'ftp://a.example.com/x'
	])('refuses %s', (raw) => {
		expect(normalizeDocumentUrl(raw)).toBeNull();
	});

	it('titles a link by what was typed, else its file name, else its host', () => {
		expect(documentTitleFor('https://a.example.com/x/Lease%202027.pdf', 'Signed lease')).toBe(
			'Signed lease'
		);
		expect(documentTitleFor('https://a.example.com/x/Lease%202027.pdf', ' ')).toBe(
			'Lease 2027.pdf'
		);
		expect(documentTitleFor('https://a.example.com/', '')).toBe('a.example.com');
	});
});
