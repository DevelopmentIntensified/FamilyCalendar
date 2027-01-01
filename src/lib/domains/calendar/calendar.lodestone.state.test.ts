/**
 * The Lodestone card state over a fake api: load, link, sync words, refusals
 * and unlink.
 *
 * Doc: ./README.md#lodestone-link
 */
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '$lib/kernel/client/apiClient';
import type {
	CalendarLodestoneLinkResponse,
	CalendarLodestoneSyncResponse
} from './calendar.contract';
import {
	CalendarLodestoneState,
	lodestoneSyncNote,
	type LodestoneApi
} from './calendar.lodestone.state.svelte';

const unlinked: CalendarLodestoneLinkResponse = {
	linked: false,
	baseUrl: null,
	calendarId: null,
	calendarName: null,
	lastSyncedAt: null,
	needsNewToken: false,
	calendars: [{ id: 'cal-1', name: 'Personal Calendar' }]
};

function fakeApi(overrides: Partial<LodestoneApi> = {}): LodestoneApi & { saved: unknown[] } {
	const saved: unknown[] = [];
	const ok = <T>(data: T): Promise<ApiResult<T>> => Promise.resolve({ ok: true, data });
	return {
		saved,
		getLodestoneLink: () => ok(unlinked),
		saveLodestoneLink: (body) => {
			saved.push(body);
			return ok({
				...unlinked,
				linked: true,
				baseUrl: body.baseUrl,
				calendarId: body.calendarId,
				calendarName: 'Personal Calendar'
			});
		},
		removeLodestoneLink: () => ok({ removed: true }),
		syncLodestone: () =>
			ok({
				added: 2,
				updated: 0,
				peopleSent: 0,
				peopleEdited: 0,
				removed: 0,
				sent: 1,
				skipped: 0,
				unmatched: ['Bo'],
				errors: [],
				lastSyncedAt: '2026-12-13T21:00:00.000Z'
			}),
		...overrides
	};
}

describe('CalendarLodestoneState', () => {
	it('loads, defaults the calendar, links without keeping the token', async () => {
		const api = fakeApi();
		const state = new CalendarLodestoneState(api);
		await state.load();
		expect(state.calendarId).toBe('cal-1');
		state.baseUrl = 'https://crm.example.com';
		state.token = '  lds_x  ';
		await state.save();
		expect(api.saved).toEqual([
			{ baseUrl: 'https://crm.example.com', token: 'lds_x', calendarId: 'cal-1' }
		]);
		expect(state.token).toBe('');
		expect(state.link?.linked).toBe(true);
		expect(state.note?.line).toContain('Linked to Lodestone');
	});

	it('shows a refusal in words and keeps the typed token', async () => {
		const state = new CalendarLodestoneState(
			fakeApi({
				saveLodestoneLink: () =>
					Promise.resolve({ ok: false, status: 400, error: 'Lodestone did not accept that token.' })
			})
		);
		state.token = 'bad';
		await state.save();
		expect(state.note).toEqual({
			ok: false,
			line: 'Lodestone did not accept that token.',
			details: []
		});
		expect(state.token).toBe('bad');
		expect(state.busy).toBeNull();
	});

	it('syncs and unlinks', async () => {
		const state = new CalendarLodestoneState(fakeApi());
		await state.load();
		await state.sync();
		expect(state.note?.line).toBe(
			'Synced: added 2 dates from Lodestone, sent 1 birthday to Lodestone.'
		);
		expect(state.link?.lastSyncedAt).toBe('2026-12-13T21:00:00.000Z');
		await state.remove();
		expect(state.link?.linked).toBe(false);
	});
});

describe('lodestoneSyncNote', () => {
	it('says when nothing changed, and lists errors first', () => {
		const report: CalendarLodestoneSyncResponse = {
			added: 0,
			updated: 0,
			peopleSent: 0,
			peopleEdited: 0,
			removed: 0,
			sent: 0,
			skipped: 4,
			unmatched: [],
			errors: ['Birthdays were not sent.'],
			lastSyncedAt: 'x'
		};
		expect(lodestoneSyncNote(report)).toEqual({
			ok: false,
			line: 'Synced. Everything was already up to date.',
			details: ['Birthdays were not sent.']
		});
	});
});
