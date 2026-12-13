/**
 * The `/admin/bugs` page body: the legacy heading and subtitle, feedback's
 * register with its open cards and empty state, the "Export for agent" panel
 * on the page's own clock and zone, and one Resolve that goes through the
 * browser api client to `/api/admin/bugs/{id}/resolve` and moves the row in
 * both the register and the export text (issue 262).
 *
 * Doc: ../README.md#invariants
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { createFeedbackApi } from '$lib/domains/feedback';
import { createApiClient } from '$lib/kernel/client/apiClient';
import { memoryToasts } from '$lib/kernel/client/toasts.svelte.js';
import type { AdminBugRegisterData } from '../admin.contract';
import AdminBugRegister from './AdminBugRegister.svelte';

const NOW = new Date('2026-11-21T12:00:00.000Z');
const ROW_AT = new Date('2026-11-01T09:00:00.000Z');

afterEach(cleanup);

function bugData(overrides: Partial<AdminBugRegisterData> = {}): AdminBugRegisterData {
	return {
		open: [
			{
				id: 'bug-1',
				userId: null,
				area: 'tasks',
				description: 'Save button does nothing',
				url: null,
				status: 'open',
				resolvedAt: null,
				createdAt: ROW_AT,
				updatedAt: ROW_AT,
				reporterFirstName: 'Ada',
				reporterLastName: 'Lovelace'
			}
		],
		resolved: [],
		now: NOW,
		zone: 'UTC',
		...overrides
	};
}

/** The real api client over a fake transport, so the route path is what is asserted. */
function fakeApi(paths: string[]) {
	return createFeedbackApi(
		createApiClient(async (path, init) => {
			paths.push(path);
			if (path === '/api/admin/bugs/resolve' || path === '/api/admin/bugs/reopen') {
				// SAFETY: the api client always posts `{ ids }` JSON to the bulk routes.
				const { ids } = JSON.parse(String(init?.body)) as { ids: string[] };
				return Response.json({ success: true, count: ids.length, ids });
			}
			return new Response('{}', { status: 200 });
		})
	);
}

function bugRow(id: string, description: string): AdminBugRegisterData['open'][number] {
	return {
		id,
		userId: null,
		area: 'tasks',
		description,
		url: null,
		status: 'open',
		resolvedAt: null,
		createdAt: ROW_AT,
		updatedAt: ROW_AT,
		reporterFirstName: null,
		reporterLastName: null
	};
}

describe('AdminBugRegister', () => {
	it('renders the legacy page copy and the empty register', () => {
		render(AdminBugRegister, {
			props: { data: bugData({ open: [] }), api: fakeApi([]), toasts: memoryToasts() }
		});
		expect(screen.getByRole('heading', { name: 'Bug Reports' })).toBeInTheDocument();
		expect(screen.getByText('User-submitted bug reports, newest first.')).toBeInTheDocument();
		expect(screen.getByText('No open bug reports. 🎉')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Export for agent' })).toBeInTheDocument();
	});

	it('resolves a report through the api and moves it out of the open list and the export', async () => {
		const paths: string[] = [];
		const toasts = memoryToasts();
		render(AdminBugRegister, {
			props: { data: bugData(), api: fakeApi(paths), toasts }
		});

		expect(screen.getByText('Save button does nothing')).toBeInTheDocument();
		expect(screen.getByText('Tasks')).toBeInTheDocument();
		expect(screen.getByText(/Reported by Ada Lovelace/)).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));

		await waitFor(() => expect(toasts.items).toEqual([{ kind: 'success', text: 'Resolved' }]));
		expect(paths).toEqual(['/api/admin/bugs/bug-1/resolve']);
		expect(screen.queryByText('Save button does nothing')).toBeNull();
		expect(screen.getByText(/Resolved \(1\)/)).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Export for agent' }));
		const textarea = document.querySelector<HTMLTextAreaElement>('#bug-export-text');
		if (!textarea) throw new Error('expected the bug export textarea');
		expect(textarea.value).toContain('BUG REPORTS EXPORT');
		expect(textarea.value).not.toContain('Save button does nothing');
	});

	it('hides the bulk bar when nothing is open', () => {
		render(AdminBugRegister, {
			props: { data: bugData({ open: [] }), api: fakeApi([]), toasts: memoryToasts() }
		});
		expect(screen.queryByRole('button', { name: /Resolve all open/ })).toBeNull();
	});

	it('resolves every open report after a confirm that states the count, with Undo', async () => {
		const paths: string[] = [];
		const toasts = memoryToasts();
		const open = [bugRow('b1', 'First bug'), bugRow('b2', 'Second bug'), bugRow('b3', 'Third')];
		render(AdminBugRegister, { props: { data: bugData({ open }), api: fakeApi(paths), toasts } });

		await fireEvent.click(screen.getByRole('button', { name: 'Resolve all open (3)' }));
		expect(screen.getByText('Resolve all 3 open bug reports?')).toBeInTheDocument();
		expect(paths).toEqual([]);

		await fireEvent.click(screen.getByRole('button', { name: 'Yes, resolve all' }));

		await waitFor(() => expect(toasts.items[0]?.text).toBe('Resolved 3 bug reports'));
		expect(paths).toEqual(['/api/admin/bugs/resolve']);
		expect(screen.queryByText('First bug')).toBeNull();
		expect(screen.getByText('No open bug reports. 🎉')).toBeInTheDocument();
		expect(screen.getByText(/Resolved \(3\)/)).toBeInTheDocument();

		toasts.items[0]?.action?.run();
		await waitFor(() => expect(toasts.items[1]?.text).toBe('Reopened 3 bug reports'));
		expect(paths).toEqual(['/api/admin/bugs/resolve', '/api/admin/bugs/reopen']);
		expect(screen.getByText('First bug')).toBeInTheDocument();
	});

	it('cancelling the confirm resolves nothing', async () => {
		const paths: string[] = [];
		render(AdminBugRegister, {
			props: { data: bugData(), api: fakeApi(paths), toasts: memoryToasts() }
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Resolve all open (1)' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(paths).toEqual([]);
		expect(screen.getByText('Save button does nothing')).toBeInTheDocument();
	});

	it('resolves only the ticked reports', async () => {
		const paths: string[] = [];
		const toasts = memoryToasts();
		const open = [bugRow('b1', 'First bug'), bugRow('b2', 'Second bug')];
		render(AdminBugRegister, { props: { data: bugData({ open }), api: fakeApi(paths), toasts } });

		expect(screen.queryByRole('button', { name: /Resolve selected/ })).toBeNull();
		await fireEvent.click(screen.getByRole('checkbox', { name: 'Select: Second bug' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Resolve selected (1)' }));

		await waitFor(() => expect(toasts.items[0]?.text).toBe('Resolved 1 bug report'));
		expect(paths).toEqual(['/api/admin/bugs/resolve']);
		expect(screen.getByText('First bug')).toBeInTheDocument();
		expect(screen.queryByText('Second bug')).toBeNull();
		expect(screen.queryByRole('button', { name: /Resolve selected/ })).toBeNull();
	});
});
