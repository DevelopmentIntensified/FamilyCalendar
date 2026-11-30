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
	{ get: () => async () => ({ ok: true, data: [], body: {} }) }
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
