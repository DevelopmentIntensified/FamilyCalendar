/**
 * The Nextcloud picker: opens the root, enters a folder, and hands a chosen
 * file (or "Link folder") to the parent.
 *
 * Doc: ../README.md#nextcloud
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import type {
	CalendarNextcloudBrowseResponse,
	CalendarNextcloudEntryWire
} from '../calendar.contract';
import CalendarNextcloudPicker from './CalendarNextcloudPicker.svelte';

afterEach(cleanup);

const folder: CalendarNextcloudEntryWire = {
	name: 'Leases',
	path: '/Leases',
	folder: true,
	mime: null,
	url: 'https://c.example.com/apps/files/?dir=%2FLeases'
};
const file: CalendarNextcloudEntryWire = {
	name: 'lease.pdf',
	path: '/Leases/lease.pdf',
	folder: false,
	mime: 'application/pdf',
	url: 'https://c.example.com/f/9'
};

const api = {
	browseNextcloud: async (path: string) => ({
		ok: true as const,
		data: (path === ''
			? { path: '', parent: null, entries: [folder] }
			: { path, parent: '', entries: [file] }) satisfies CalendarNextcloudBrowseResponse
	})
};

describe('CalendarNextcloudPicker', () => {
	it('walks into a folder and picks a file', async () => {
		const picked: string[] = [];
		render(CalendarNextcloudPicker, {
			api,
			onpick: (e: CalendarNextcloudEntryWire) => picked.push(e.url),
			oncancel: () => {}
		});
		await fireEvent.click(await screen.findByText(/Leases/, { selector: 'button' }));
		await fireEvent.click(await screen.findByText(/lease\.pdf/));
		expect(picked).toEqual(['https://c.example.com/f/9']);
	});

	it('can link a folder itself', async () => {
		const picked: string[] = [];
		render(CalendarNextcloudPicker, {
			api,
			onpick: (e: CalendarNextcloudEntryWire) => picked.push(e.name),
			oncancel: () => {}
		});
		await fireEvent.click(await screen.findByText('Link folder'));
		expect(picked).toEqual(['Leases']);
	});
});
