import { describe, expect, it } from 'vitest';
import type { ApiResult } from '$lib/kernel/client/apiClient';
import type {
	CalendarDocumentLinkWire,
	CalendarFeedSyncResponse,
	CalendarFeedWire
} from './calendar.contract';
import {
	CalendarDocumentLinksState,
	CalendarFeedsState,
	feedSyncNote,
	type DocumentLinksApi,
	type FeedsApi
} from './calendar.feeds.state.svelte';

const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });
const fail = (error: string): ApiResult<never> => ({ ok: false, status: 400, error });

const feed = (over: Partial<CalendarFeedWire> = {}): CalendarFeedWire => ({
	id: 'f1',
	name: 'Leases',
	url: 'https://l.example.com/a.ics',
	calendarId: 'c1',
	calendarName: 'Personal Calendar',
	lastSyncedAt: '2027-01-01T00:00:00.000Z',
	lastError: null,
	...over
});
const report = (over: Partial<CalendarFeedSyncResponse> = {}): CalendarFeedSyncResponse => ({
	feed: feed(),
	added: 0,
	updated: 0,
	removed: 0,
	...over
});

describe('feedSyncNote', () => {
	it('words what changed, or that nothing did', () => {
		expect(feedSyncNote(report({ added: 2, updated: 1, removed: 1 })).line).toBe(
			'Leases: added 2 events, updated 1, removed 1.'
		);
		expect(feedSyncNote(report()).line).toBe('Leases: already up to date.');
		expect(feedSyncNote(report({ feed: feed({ lastError: "Couldn't add 1 entry." }) })).ok).toBe(
			false
		);
	});
});

describe('CalendarFeedsState', () => {
	function fakeApi(): FeedsApi & { calls: string[] } {
		const calls: string[] = [];
		return {
			calls,
			getFeeds: async () => ok({ feeds: [], calendars: [{ id: 'c1', name: 'Personal Calendar' }] }),
			addFeed: async (body) => {
				calls.push(`add:${body.url}`);
				return body.url === 'bad' ? fail('Enter the feed address.') : ok(report({ added: 1 }));
			},
			syncFeed: async () => ok(report({ updated: 1 })),
			removeFeed: async () => ok({ removed: true })
		};
	}

	it('loads, subscribes, syncs and unsubscribes', async () => {
		const api = fakeApi();
		const state = new CalendarFeedsState(api);
		await state.load();
		expect(state.calendarId).toBe('c1');
		state.url = 'https://l.example.com/a.ics';
		await state.add();
		expect(state.data?.feeds.map((row) => row.id)).toEqual(['f1']);
		expect(state.url).toBe('');
		expect(state.note?.line).toContain('added 1 event');
		await state.sync('f1');
		expect(state.note?.line).toContain('updated 1');
		await state.remove('f1');
		expect(state.data?.feeds).toEqual([]);
		expect(state.busy).toBeNull();
	});

	it('keeps the typed address and shows the refusal', async () => {
		const state = new CalendarFeedsState(fakeApi());
		await state.load();
		state.url = 'bad';
		await state.add();
		expect(state.url).toBe('bad');
		expect(state.note).toEqual({ ok: false, line: 'Enter the feed address.' });
	});
});

describe('CalendarDocumentLinksState', () => {
	const link = (id: string): CalendarDocumentLinkWire => ({
		id,
		url: 'https://d.example.com/x',
		title: id,
		createdAt: '2027-01-01T00:00:00.000Z'
	});

	it('adds, and puts a link back when removing it fails', async () => {
		let removeOk = false;
		const api: DocumentLinksApi = {
			listDocumentLinks: async () => ok({ links: [link('a')] }),
			addDocumentLink: async () => ok(link('b')),
			removeDocumentLink: async () => (removeOk ? ok({ removed: true }) : fail('Nope'))
		};
		const state = new CalendarDocumentLinksState(api, 'event', 'e1');
		await state.load();
		state.url = 'https://d.example.com/x';
		await state.add();
		expect(state.links.map((row) => row.id)).toEqual(['a', 'b']);
		await state.remove('a');
		expect(state.links.map((row) => row.id)).toEqual(['a', 'b']);
		expect(state.error).toBe('Nope');
		removeOk = true;
		await state.remove('a');
		expect(state.links.map((row) => row.id)).toEqual(['b']);
	});
});
