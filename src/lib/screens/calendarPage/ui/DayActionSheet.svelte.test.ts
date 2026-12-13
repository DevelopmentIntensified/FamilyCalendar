/**
 * The narrow-width day sheet: every action closes it AND acts on the day it was
 * opened for. The page feeds `day` from `daySheetDate`, and closing clears that
 * field, so an action that read `day` after `onclose()` saw `null` ("View this
 * day's events" opened nothing).
 *
 * Doc: ../README.md#selection-bulk-edit-and-the-modals
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { DateTime } from 'luxon';
import DayActionSheet from './DayActionSheet.svelte';
import type { CalendarPageState } from '../calendarPage.state.svelte';

afterEach(cleanup);

const SUNDAY = DateTime.fromISO('2026-11-22', { zone: 'UTC' });

/** Only what the sheet reads: an empty day map, the calendars and two openers. */
function fakeState() {
	const openCreate = vi.fn();
	const openDay = vi.fn();
	const state = {
		days: new Map(),
		shell: { calendars: [] },
		zone: 'UTC',
		openCreate,
		openDay
	} as unknown as CalendarPageState;
	return { state, openCreate, openDay };
}

/** Props whose `day` clears the moment the sheet closes, as the page's does. */
function mount() {
	const { state, openCreate, openDay } = fakeState();
	let daySheetDate: DateTime | null = SUNDAY;
	const onviewevents = vi.fn();
	const props = {
		state,
		open: true,
		get day() {
			return daySheetDate as DateTime;
		},
		onclose: () => {
			daySheetDate = null;
		},
		onviewevents
	};
	render(DayActionSheet, { props });
	return { openCreate, openDay, onviewevents };
}

describe('DayActionSheet', () => {
	it("hands the opened day to 'View this day's events' even though closing clears it", () => {
		const { onviewevents } = mount();

		screen.getByText("View this day's events").click();

		expect(onviewevents).toHaveBeenCalledTimes(1);
		expect(onviewevents.mock.calls[0][0].toISODate()).toBe('2026-11-22');
	});

	it.each<{ label: string; opener: 'openCreate' | 'openDay' }>([
		{ label: 'Add event', opener: 'openCreate' },
		{ label: 'Open Day View', opener: 'openDay' }
	])('hands the opened day to $label', ({ label, opener }) => {
		const mounted = mount();

		screen.getByText(label).click();

		expect(mounted[opener].mock.calls[0][0].toISODate()).toBe('2026-11-22');
	});
});

/**
 * Owner, Android Chrome: "I need the UI to just look like it used to. It looks
 * a bit small ... not easy to navigate on mobile." The v2 port drew the tiny
 * month chip (a button) inside each row button, repeated "by" under it, and
 * left the date heading flush to the screen edge. Restored the legacy rows
 * (pre-d1173f1 `components/calendar/DayActionSheet.svelte`): one big button
 * per event carrying the calendar colour rail, the title, the time range and
 * one "by" line, under a padded date header.
 */
describe('DayActionSheet event rows (legacy look)', () => {
	function row(overrides: Record<string, unknown>) {
		return {
			id: 'evt',
			masterId: null,
			occurrenceDate: null,
			title: 'Saturday Long Run',
			description: null,
			location: null,
			date: '2026-11-22T14:00:00.000Z',
			start: '2026-11-22T14:00:00.000Z',
			end: '2026-11-22T15:30:00.000Z',
			allDay: false,
			calendarId: 'cal-1',
			ownerId: 'u1',
			creatorName: 'Matthew',
			rsvpStatus: 'going',
			attendance: null,
			recurrenceFrequency: null,
			isAd: false,
			...overrides
		};
	}

	function mountWithRows() {
		const openEdit = vi.fn();
		const onclose = vi.fn();
		const state = {
			days: new Map([
				[
					'2026-11-22',
					{
						rows: [
							row({}),
							row({ id: 'bday', title: "Grandma's birthday", allDay: true, creatorName: null })
						],
						tasks: []
					}
				]
			]),
			shell: { calendars: [{ id: 'cal-1', name: 'Personal', color: '#22c55e' }] },
			zone: 'UTC',
			openCreate: vi.fn(),
			openDay: vi.fn(),
			openEdit
		} as unknown as CalendarPageState;
		render(DayActionSheet, {
			props: { state, open: true, day: SUNDAY, onclose, onviewevents: vi.fn() }
		});
		return { openEdit, onclose };
	}

	const eventRow = (title: string) =>
		screen.getAllByRole('button').find((button) => button.textContent?.includes(title))!;

	it('draws each event as one button, never a chip button nested in a row button', () => {
		mountWithRows();
		const run = eventRow('Saturday Long Run');
		expect(run).toBeDefined();
		expect(within(run).queryAllByRole('button')).toHaveLength(0);
	});

	it('is a large tap target with a readable title, its time range and one "by" line', () => {
		mountWithRows();
		const run = eventRow('Saturday Long Run');
		expect(run.className).toMatch(/min-h-\[(4[4-9]|[5-9]\d)px\]|min-h-1[1-9]|min-h-[2-9]\d/);
		const title = within(run).getByText('Saturday Long Run');
		expect(title.className).toContain('text-base');
		expect(run.textContent).toContain('2:00 PM – 3:30 PM');
		expect(run.textContent!.match(/by Matthew/g)).toHaveLength(1);
		expect(run.textContent).toContain('Going');
	});

	it('paints the row in its calendar colour', () => {
		mountWithRows();
		expect(eventRow('Saturday Long Run').getAttribute('style')).toContain('#22c55e');
	});

	it('spells out an all-day row instead of a time', () => {
		mountWithRows();
		expect(eventRow("Grandma's birthday").textContent).toMatch(/All day/i);
	});

	it('pads the date heading off the screen edge', () => {
		mountWithRows();
		const heading = screen.getByRole('heading', { name: 'Sunday, November 22' });
		expect(heading.parentElement!.className).toMatch(/\bpx-\d/);
	});

	it('opens the tapped event and closes the sheet', () => {
		const { openEdit, onclose } = mountWithRows();
		eventRow('Saturday Long Run').click();
		expect(onclose).toHaveBeenCalledTimes(1);
		expect(openEdit).toHaveBeenCalledWith('evt');
	});
});
