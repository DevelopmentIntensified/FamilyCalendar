/**
 * The month cell's chip layout (#329): the day number owns its own row and
 * every chip stacks below it at the full cell width, one left edge, long
 * titles truncated.
 *
 * Doc: ../README.md
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { DateTime } from 'luxon';
import type { CalendarPageTaskRow } from '../calendarPage.contract';
import type { CalendarPageDisplayRow, CalendarPageState } from '../calendarPage.state.svelte';
import MonthCell from './MonthCell.svelte';

const DAY = DateTime.fromISO('2026-03-10', { zone: 'UTC' });
const LONG = 'A very long title that cannot possibly fit a month cell';

function row(id: string, title: string): CalendarPageDisplayRow {
	return {
		id,
		masterId: null,
		occurrenceDate: null,
		title,
		description: null,
		location: null,
		date: '2026-03-10',
		start: '2026-03-10T10:00:00.000Z',
		end: null,
		allDay: false,
		calendarId: 'personal',
		ownerId: 'me',
		creatorName: null,
		rsvpStatus: null,
		attendance: null,
		recurrenceFrequency: null,
		isAd: false
	};
}

const task: CalendarPageTaskRow = {
	id: 't1',
	title: 'Water plants',
	dueDate: '2026-03-10T12:00:00.000Z',
	calendarId: null,
	assignedTo: null,
	assigneeFirstName: null,
	assigneeLastName: null,
	recurrenceFrequency: null,
	recurrenceInterval: null
};

function renderCell(
	rows: CalendarPageDisplayRow[],
	tasks: CalendarPageTaskRow[] = [],
	{ narrow = false, selectionMode = false, roomy = true } = {}
) {
	const opened: string[] = [];
	const state = {
		days: new Map([['2026-03-10', { rows, tasks }]]),
		todayKey: '2026-03-01',
		now: new Date('2026-03-10T00:00:00.000Z'),
		selectionMode,
		selectedSet: new Set<string>(),
		shell: { calendars: [{ id: 'personal', name: 'Personal', color: '#0ea5e9' }] },
		openDaySheet: (day: DateTime) => opened.push(`sheet:${day.toISODate()}`),
		openDay: (day: DateTime) => opened.push(`day:${day.toISODate()}`),
		openDayList: (day: DateTime) => opened.push(`list:${day.toISODate()}`),
		openEdit: (id: string) => opened.push(`edit:${id}`),
		openTaskDetail: (id: string) => opened.push(`task:${id}`)
	} as unknown as CalendarPageState;
	render(MonthCell, { props: { state, day: DAY, inMonth: true, narrow, roomy } });
	return opened;
}

const chips = () => document.querySelector('[data-testid="month-chips"]')!;
const icons = () => document.querySelector('[data-testid="month-icons"]');
const marks = () => [...document.querySelectorAll<HTMLElement>('[data-month-icon]')];
const rows = (n: number, allDay = 0) =>
	Array.from({ length: n }, (_, i) => ({
		...row(`e${i + 1}`, `Event ${i + 1}`),
		allDay: i < allDay
	}));
const tasks = (n: number) =>
	Array.from({ length: n }, (_, i) => ({ ...task, id: `t${i + 1}`, title: `Task ${i + 1}` }));
const disc = () => document.querySelector('[data-testid="day-disc"]')!;

afterEach(cleanup);

describe('MonthCell stacked chips (#329)', () => {
	it('puts the day number on its own row, before and outside the chips', () => {
		renderCell([row('e1', 'Piano')]);
		expect(chips().contains(disc())).toBe(false);
		expect(disc().parentElement).toBe(chips().parentElement);
		expect(disc().nextElementSibling).toBe(chips());
		expect(chips().firstElementChild).toBe(screen.getByText('Piano').closest('button'));
	});

	it('stacks chips in a column, never a wrapping row', () => {
		renderCell([row('e1', 'Piano'), row('e2', 'Dentist')]);
		expect(chips().className).toMatch(/\bflex-col\b/);
		expect(chips().className).not.toMatch(/\bflex-wrap\b/);
	});

	it('gives every event chip the full cell width and truncates its title', () => {
		renderCell([row('e1', 'Piano'), row('e2', LONG)]);
		for (const title of ['Piano', LONG]) {
			const label = screen.getByText(title);
			expect(label.className).toMatch(/\btruncate\b/);
			const chip = label.closest('button')!;
			expect(chip.className).toMatch(/(^|\s)w-full\b/);
			expect(chip.className).toMatch(/\boverflow-hidden\b/);
		}
	});

	it('gives a task chip the full cell width and truncates its title too', () => {
		renderCell([], [task]);
		const label = screen.getByText('Water plants');
		expect(label.className).toMatch(/\btruncate\b/);
		expect(label.closest('button')!.className).toMatch(/(^|\s)w-full\b/);
	});
});

describe('MonthCell on a phone: busy days become one mark per item (#349)', () => {
	it('keeps chips while two fit', () => {
		renderCell(rows(1), tasks(1), { narrow: true });
		expect(icons()).toBeNull();
		expect(screen.getByText('Event 1')).toBeTruthy();
		expect(screen.getByText('Task 1')).toBeTruthy();
	});

	it('turns every item of a busy day into a mark: kind shape, calendar colour, task uncoloured', () => {
		renderCell(rows(4, 1), tasks(2), { narrow: true });
		expect(document.querySelector('[data-testid="month-chips"]')).toBeNull();
		expect(icons()!.getAttribute('aria-hidden')).toBe('true');
		expect(marks().map((m) => m.dataset.monthIcon)).toEqual([
			'allDay',
			'timed',
			'timed',
			'timed',
			'task',
			'task'
		]);
		expect(marks()[0]!.style.getPropertyValue('--chip-color').trim()).toBe('#0ea5e9');
		expect(marks()[4]!.style.getPropertyValue('--chip-color')).toBe('');
		expect(screen.queryByText('Event 1')).toBeNull();
	});

	it('says the count and the split in the cell name', () => {
		renderCell(rows(4), tasks(2), { narrow: true });
		expect(
			screen.getByRole('button', { name: 'Open 03-10-2026 — Mar 10, 6 items: 4 events, 2 tasks' })
		).toBeTruthy();
	});

	it('names the count on a chip day too, since phone chips are inert', () => {
		renderCell(rows(2), [], { narrow: true });
		expect(screen.getByRole('button', { name: 'Open 03-10-2026 — Mar 10, 2 events' })).toBeTruthy();
	});

	it('shows eight marks and a +N token once even marks overflow', () => {
		renderCell(rows(10), tasks(2), { narrow: true });
		expect(marks()).toHaveLength(8);
		expect(icons()!.textContent).toContain('+4');
		expect(screen.queryByText(/more/)).toBeNull();
	});

	it('still opens the day sheet on a tap', async () => {
		const opened = renderCell(rows(6), [], { narrow: true });
		screen.getByRole('button', { name: /^Open 03-10-2026/ }).click();
		expect(opened).toEqual(['sheet:2026-03-10']);
	});

	it('keeps chips in Selection mode so each event stays selectable', () => {
		renderCell(rows(6), [], { narrow: true, selectionMode: true });
		expect(icons()).toBeNull();
		expect(screen.getByText('Event 1')).toBeTruthy();
	});

	it('keeps the plain name on a wide cell (its chips and marks name themselves)', () => {
		renderCell(rows(6), [], { narrow: false });
		expect(screen.getByRole('button', { name: 'Open 03-10-2026' })).toBeTruthy();
	});
});

describe('MonthCell on desktop: a busy day keeps titles, then a row of marks (#354)', () => {
	const markRow = () => document.querySelector('[data-testid="month-mark-row"]');

	it('stacks every item as a chip while they fit (three at lg)', () => {
		renderCell(rows(2), tasks(1));
		expect(markRow()).toBeNull();
		for (const title of ['Event 1', 'Event 2', 'Task 1'])
			expect(screen.getByText(title)).toBeTruthy();
		expect(screen.queryByText(/more/)).toBeNull();
	});

	it('turns the last chip row into marks once they do not', () => {
		renderCell(rows(4, 1), tasks(2));
		expect(screen.getByText('Event 1')).toBeTruthy();
		expect(screen.getByText('Event 2')).toBeTruthy();
		expect(screen.queryByText('Event 3')).toBeNull();
		// jsdom measures 0px, so the row falls back to four slots.
		expect(marks().map((m) => m.dataset.monthIcon)).toEqual(['timed', 'timed', 'task', 'task']);
		expect(marks()[0]!.style.getPropertyValue('--chip-color').trim()).toBe('#0ea5e9');
		expect(marks()[2]!.style.getPropertyValue('--chip-color')).toBe('');
		expect(screen.queryByText(/^\+/)).toBeNull();
	});

	it('gives the last mark slot to +N when even marks overflow', () => {
		renderCell(rows(5), tasks(2));
		expect(marks()).toHaveLength(3);
		expect(screen.getByRole('button', { name: 'Mar 10: 2 more' }).textContent?.trim()).toBe('+2');
	});

	it('keeps one chip and the mark row at md, where only two chip rows fit', () => {
		renderCell(rows(3), [], { roomy: false });
		expect(screen.getByText('Event 1')).toBeTruthy();
		expect(screen.queryByText('Event 2')).toBeNull();
		expect(marks()).toHaveLength(2);
	});

	it('names each mark and opens its own item, not the day', () => {
		const opened = renderCell(rows(3), tasks(1));
		const event = screen.getByRole('button', { name: /Event 3/ });
		expect(event.getAttribute('title')).toBe('Event 3');
		event.click();
		screen.getByRole('button', { name: 'Due task: Task 1' }).click();
		expect(opened).toEqual(['edit:e3', 'task:t1']);
	});

	it('opens the day list from the +N token', () => {
		const opened = renderCell(rows(12));
		screen.getByRole('button', { name: 'Mar 10: 7 more' }).click();
		expect(opened).toEqual(['list:2026-03-10']);
	});

	it('never squashes a chip: chips keep their height and the cell clips', () => {
		renderCell(rows(3));
		expect(screen.getByText('Event 1').closest('button')!.className).toMatch(/\bshrink-0\b/);
	});

	it('keeps chips and +N more in Selection mode so each event stays selectable', () => {
		renderCell(rows(6), [], { selectionMode: true });
		expect(markRow()).toBeNull();
		expect(screen.getByText('+3 more')).toBeTruthy();
	});
});
