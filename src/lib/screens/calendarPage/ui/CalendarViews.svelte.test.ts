/**
 * The grid views as QA found them on test.familyplanz.com: the toggle names the
 * active view (Day included), the date pill names the day in Day view, there
 * is one set of period controls, the week header/all-day band share the hour
 * grid's gutter, every grid reads 12-hour, the week now-line sits in today's
 * column only, the list draws no second colour bar beside a chip, and the Key
 * strip clears the floating + button.
 *
 * Doc: ../README.md#day-and-week-views
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import type {
	CalendarPageEventRow,
	CalendarPageGrid,
	CalendarPageModel
} from '../calendarPage.contract';
import type { CalendarView } from '../calendarPage.view.rules';
import CalendarPage from './CalendarPage.svelte';

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-03-10T15:00:00.000Z'));
	try {
		localStorage.clear();
	} catch {
		/* no storage */
	}
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

function eventRow(overrides: Partial<CalendarPageEventRow> = {}): CalendarPageEventRow {
	return {
		id: 'evt-1',
		masterId: null,
		occurrenceDate: null,
		title: 'Piano',
		description: null,
		location: null,
		date: '2026-03-10',
		start: '2026-03-10T15:00:00.000Z',
		end: '2026-03-10T16:00:00.000Z',
		allDay: false,
		calendarId: 'personal',
		ownerId: 'me',
		creatorName: null,
		rsvpStatus: null,
		attendance: null,
		recurrenceFrequency: null,
		...overrides
	};
}

function model(
	opts: { view?: CalendarView | null; defaultView?: string; events?: CalendarPageEventRow[] } = {}
): CalendarPageModel {
	const grid: CalendarPageGrid = {
		events: opts.events ?? [eventRow()],
		tasks: [],
		ads: [],
		warnings: []
	};
	return {
		shell: {
			viewerId: 'me',
			today: '2026-03-10',
			zone: 'UTC',
			weekStart: 'sunday',
			settings: {
				weekStart: 'sunday',
				defaultView: opts.defaultView ?? 'monthView',
				timeZone: 'UTC',
				color: null,
				showAdsAsEvents: false,
				defaultCalendarId: null,
				autoParseEventDetails: null,
				useCloudAI: null
			},
			calendars: [
				{ id: 'personal', name: 'Personal Calendar', color: '#fa8072', kind: 'personal' }
			],
			roster: [{ userId: 'me', firstName: 'Mia', lastName: 'R' }],
			seeds: { date: null, view: opts.view ?? null, edit: null, create: null },
			warnings: []
		},
		grid: Promise.resolve(grid)
	};
}

async function renderPage(opts: Parameters<typeof model>[0] = {}) {
	render(CalendarPage, { props: { model: model(opts), oninvalidate: async () => {} } });
	await screen.findByTestId('calendar-card');
}

describe('the view toggle and the date pill', () => {
	it('highlights Day when the settings default opens Day view', async () => {
		await renderPage({ defaultView: 'dayView' });
		await screen.findByTestId('day-grid');
		expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true');
		for (const other of ['Month', 'Week', 'List']) {
			expect(screen.getByRole('button', { name: other })).toHaveAttribute('aria-pressed', 'false');
		}
	});

	it('names the day, not the month, in Day view', async () => {
		await renderPage({ view: 'day' });
		const nav = screen.getByTestId('date-nav');
		expect(within(nav).getByRole('button', { name: 'Tuesday, March 10' })).toBeTruthy();
		expect(within(nav).queryByText('March 2026')).toBeNull();
	});

	it('keeps the month label in Month view', async () => {
		await renderPage({ view: 'month' });
		expect(within(screen.getByTestId('date-nav')).getByText('March 2026')).toBeTruthy();
	});

	it('draws one set of period controls and no Back button in Day view', async () => {
		await renderPage({ view: 'day' });
		await screen.findByTestId('day-grid');
		expect(screen.getAllByRole('button', { name: 'Previous period' })).toHaveLength(1);
		expect(screen.getAllByRole('button', { name: 'Next period' })).toHaveLength(1);
		expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
	});
});

describe('the hour grids', () => {
	it('labels Day view hours in 12-hour time, like Week view', async () => {
		await renderPage({ view: 'day' });
		const grid = (await screen.findByTestId('day-grid')).parentElement as HTMLElement;
		const gutter = within(grid).getByTestId('hour-gutter');
		expect(within(gutter).getByText('3 PM')).toBeTruthy();
		expect(within(gutter).getByText('12 AM')).toBeTruthy();
		expect(within(gutter).queryByText('15')).toBeNull();
	});

	it('gives the week header, the all-day band and the hour grid one gutter width', async () => {
		await renderPage({ view: 'week' });
		await screen.findByTestId('week-grid');
		const gutters = screen.getAllByTestId('hour-gutter');
		expect(gutters.length).toBe(3);
		const widths = gutters.map((node) =>
			[...node.classList]
				.filter((name) => /^(sm:)?w-/.test(name))
				.sort()
				.join(' ')
		);
		expect(new Set(widths).size).toBe(1);
		expect(widths[0]).toBe('sm:w-16 w-14');
		// Header and band are flex rows, not an 8-column grid that makes the gutter 1/8.
		for (const node of gutters.slice(0, 2)) {
			expect(node.parentElement?.classList.contains('grid-cols-8')).toBe(false);
			expect(node.parentElement?.classList.contains('flex')).toBe(true);
		}
	});

	it('draws the week now-line inside today’s column only', async () => {
		await renderPage({ view: 'week' });
		await screen.findByTestId('week-grid');
		const lines = screen.getAllByTestId('now-line');
		expect(lines).toHaveLength(1);
		const columns = screen.getAllByTestId('week-day-column');
		// 2026-03-10 is the Tuesday of a Sunday-first week: column index 2.
		expect(lines[0]?.closest('[data-testid="week-day-column"]')).toBe(columns[2]);
	});
});

describe('the list view', () => {
	it('draws no second colour bar beside an event chip', async () => {
		await renderPage({ view: 'list' });
		const day = await screen.findByTestId('calendar-list-day');
		expect(day.querySelector('span.w-1.rounded-full')).toBeNull();
	});

	// Owner QA (2026-12): the calendar name under a chip repeated what its colour
	// says; "by <First>" moves from the chip down to that detail line.
	it('puts "by <First>" under the chip instead of the calendar name', async () => {
		await renderPage({
			view: 'list',
			events: [eventRow({ title: 'Christmas Party', creatorName: 'Matthew' })]
		});
		const day = await screen.findByTestId('calendar-list-day');
		const detail = within(day).getByTestId('calendar-list-detail');
		expect(detail.textContent).toMatch(/by Matthew/);
		expect(day.textContent).not.toMatch(/Personal Calendar/);
		expect(day.textContent?.match(/by Matthew/g)).toHaveLength(1);
	});
});

describe('the Key', () => {
	// Owner QA (2026-12): the Key moved from a strip under the grid to a key
	// icon in the toolbar; it opens on hover or click.
	it('lives in the toolbar, not under the grid', async () => {
		await renderPage({ view: 'month' });
		const key = screen.getByTestId('calendar-key');
		expect(key.closest('[data-testid="calendar-card"]')).toBeTruthy();
		expect(screen.getByTestId('toolbar-controls-row')).toContainElement(key);
		expect(screen.queryByTestId('calendar-key-body')).toBeNull();
	});

	// #349: a busy phone cell trades chips for one mark per item; the Key says so.
	it('explains shapes and the busy-day marks once clicked', async () => {
		await renderPage({ view: 'month' });
		screen.getByTestId('calendar-key-toggle').click();
		await vi.waitFor(() => {
			const body = screen.getByRole('dialog', { name: 'Key' });
			expect(body.textContent).toMatch(/Shape says what an event is/);
			expect(body.textContent).toMatch(/Busy days show one mark per item/);
		});
	});

	it('opens on hover', async () => {
		await renderPage({ view: 'month' });
		await fireEvent.mouseEnter(screen.getByTestId('calendar-key'));
		expect(await screen.findByTestId('calendar-key-body')).toBeTruthy();
	});
});
