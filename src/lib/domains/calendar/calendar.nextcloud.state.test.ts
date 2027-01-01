import { describe, expect, it } from 'vitest';
import type { ApiResult } from '$lib/kernel/client/apiClient';
import type {
	CalendarNextcloudBrowseResponse,
	CalendarNextcloudResponse
} from './calendar.contract';
import {
	CalendarNextcloudPickerState,
	CalendarNextcloudState,
	type NextcloudApi
} from './calendar.nextcloud.state.svelte';

const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });
const fail = (error: string): ApiResult<never> => ({ ok: false, status: 400, error });
const linked: CalendarNextcloudResponse = {
	linked: true,
	baseUrl: 'https://c.example.com',
	username: 'sam',
	lastCheckedAt: null,
	needsNewPassword: false
};

function fakeApi(): NextcloudApi & { saved: unknown[] } {
	const saved: unknown[] = [];
	return {
		saved,
		getNextcloud: async () => ok({ ...linked, linked: false, baseUrl: null, username: null }),
		saveNextcloud: async (body) => {
			saved.push(body);
			return body.appPassword === 'bad' ? fail('Nextcloud did not accept that.') : ok(linked);
		},
		removeNextcloud: async () => ok({ removed: true }),
		browseNextcloud: async (path) =>
			ok<CalendarNextcloudBrowseResponse>({
				path,
				parent: path === '' ? null : '',
				entries: [
					{
						name: 'Docs',
						path: '/Docs',
						folder: true,
						mime: null,
						url: 'https://c.example.com/apps/files/?dir=%2FDocs'
					}
				]
			})
	};
}

describe('CalendarNextcloudState', () => {
	it('connects without keeping the password, then disconnects', async () => {
		const api = fakeApi();
		const state = new CalendarNextcloudState(api);
		await state.load();
		state.baseUrl = 'https://c.example.com';
		state.username = 'sam';
		state.appPassword = 'abc';
		await state.save();
		expect(state.link?.linked).toBe(true);
		expect(state.appPassword).toBe('');
		expect(state.note?.line).toContain('Connected');
		expect(api.saved).toEqual([
			{ baseUrl: 'https://c.example.com', username: 'sam', appPassword: 'abc' }
		]);
		await state.remove();
		expect(state.link?.linked).toBe(false);
	});

	it('shows the refusal and keeps what was typed', async () => {
		const state = new CalendarNextcloudState(fakeApi());
		state.appPassword = 'bad';
		await state.save();
		expect(state.note).toEqual({ ok: false, line: 'Nextcloud did not accept that.' });
		expect(state.appPassword).toBe('bad');
	});
});

describe('CalendarNextcloudPickerState', () => {
	it('opens the root, enters a folder and goes back up', async () => {
		const picker = new CalendarNextcloudPickerState(fakeApi());
		await picker.open();
		expect(picker.page?.path).toBe('');
		await picker.enter(picker.page!.entries[0]);
		expect(picker.page?.path).toBe('/Docs');
		await picker.up();
		expect(picker.page?.path).toBe('');
	});
});
