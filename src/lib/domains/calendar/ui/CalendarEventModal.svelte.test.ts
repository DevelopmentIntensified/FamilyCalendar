/**
 * The event sheet's form footer stays put: Cancel and Save sit in the sheet's
 * footer, outside the scrolling body, for an edit as well as a create (QA: on a
 * 900px desktop the edit sheet's buttons were below the fold of the scroll).
 *
 * Doc: ../../README.md#public-interface
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import type { CalendarApi } from '../calendar.api';
import type { CalendarEventView } from '../calendar.eventView.rules';
import CalendarEventModal from './CalendarEventModal.svelte';

afterEach(cleanup);

/** Every api call resolves empty: the sheet's layout is under test, not I/O. */
const api = new Proxy(
	{},
	{
		get: (_target, name) => async () =>
			name === 'listDocumentLinks'
				? { ok: true, data: { links: [] } }
				: { ok: true, data: [], body: {} }
	}
) as unknown as CalendarApi;

const toasts = { success() {}, error() {}, info() {} };

const event: CalendarEventView = {
	id: 'evt-1',
	masterId: null,
	occurrenceDate: null,
	title: 'Dentist',
	start: '2026-03-10T14:30:00.000Z',
	end: '2026-03-10T16:00:00.000Z',
	location: null,
	description: null,
	allDay: false,
	calendarId: 'cal-1',
	color: '#fa8072',
	recurrenceFrequency: null,
	recurrenceInterval: null,
	reminderMinutes: null
};

function base() {
	return {
		open: true,
		api,
		toasts,
		calendars: [{ id: 'cal-1', name: 'Personal Calendar', color: '#fa8072' }],
		now: new Date('2026-03-10T12:00:00.000Z'),
		onclose: () => {}
	};
}

function expectPinned(name: string | RegExp) {
	const button = screen.getByRole('button', { name });
	expect(button.closest('[data-testid="event-form"]'), 'not inside the form').toBeNull();
	expect(button.closest('.overflow-y-auto'), 'not inside a scroll body').toBeNull();
}

describe('CalendarEventModal footer', () => {
	it('pins Cancel and Save Changes in the edit sheet', async () => {
		render(CalendarEventModal, { props: { ...base(), event } });
		await fireEvent.click(screen.getByRole('button', { name: 'Edit event' }));
		await screen.findByTestId('event-form');
		expectPinned('Cancel');
		expectPinned(/Save Changes/);
	});

	it('pins Cancel in the create sheet', async () => {
		render(CalendarEventModal, { props: { ...base(), event: null } });
		await screen.findByTestId('event-form');
		expectPinned('Cancel');
	});
});

describe('CalendarEventModal startInEdit (QA: "Edit Event" link opened the read-only sheet)', () => {
	it('opens straight into the edit form', async () => {
		render(CalendarEventModal, { props: { ...base(), event, startInEdit: true } });
		await screen.findByTestId('event-form');
		expect(screen.queryByRole('button', { name: 'Edit event' })).toBeNull();
	});

	it('opens the detail view without it', async () => {
		render(CalendarEventModal, { props: { ...base(), event } });
		await screen.findByRole('button', { name: 'Edit event' });
		expect(screen.queryByTestId('event-form')).toBeNull();
	});
});

/**
 * Owner, Android Chrome: "I can't scroll down to see the time" in Create New
 * Event. The form was a second `overflow-y-auto overscroll-contain` box inside
 * the sheet's scrolling body. Its height was never bounded (the body is not a
 * flex column), so it could not scroll itself, and `overscroll-behavior:
 * contain` stopped a touch swipe from chaining up to the body that could.
 * The sheet body is the only scroller: the form must not be one.
 */
describe('CalendarEventModal scrolling (touch could not reach the time fields)', () => {
	function expectSingleScroller(formEl: HTMLElement) {
		for (const name of ['overflow-y-auto', 'overflow-auto', 'overscroll-contain']) {
			expect(formEl.classList.contains(name), `form must not carry ${name}`).toBe(false);
		}
		const body = formEl.closest('.overflow-y-auto');
		expect(body, 'the form sits in the sheet body scroller').not.toBeNull();
		expect(body!.classList.contains('min-h-0')).toBe(true);
		expect(body!.classList.contains('flex-1')).toBe(true);
		expect(body!.parentElement!.closest('.overflow-y-auto'), 'one scroller, not nested').toBeNull();
	}

	it('the create form scrolls with the sheet body, not on its own', async () => {
		render(CalendarEventModal, { props: { ...base(), event: null } });
		expectSingleScroller(await screen.findByTestId('event-form'));
	});

	it('the edit form scrolls with the sheet body, not on its own', async () => {
		render(CalendarEventModal, { props: { ...base(), event, startInEdit: true } });
		expectSingleScroller(await screen.findByTestId('event-form'));
	});
});
