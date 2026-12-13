/**
 * The recurrence card speaks to families: the rule, the count and the scope
 * buttons — no table or column names (QA found an `eventExceptions` /
 * `is_cancelled` note rendered to users).
 *
 * Doc: ../../README.md#public-interface
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { DateTime } from 'luxon';
import type { CalendarEventView } from '../calendar.eventView.rules';
import CalendarEventSeriesCard from './CalendarEventSeriesCard.svelte';

afterEach(cleanup);

const event: CalendarEventView = {
	id: 'master~2026-02-03T10:00:00.000Z',
	masterId: 'master',
	occurrenceDate: '2026-02-03T10:00:00.000Z',
	title: 'Dentist',
	start: '2026-02-03T10:00:00.000Z',
	end: '2026-02-03T11:00:00.000Z',
	location: null,
	description: null,
	allDay: false,
	calendarId: 'cal-1',
	color: '#fa8072',
	recurrenceFrequency: 'weekly',
	recurrenceInterval: 1,
	reminderMinutes: null
};

describe('CalendarEventSeriesCard', () => {
	it('shows the rule and the scopes without developer notes', () => {
		render(CalendarEventSeriesCard, {
			props: { event, now: DateTime.fromISO('2026-03-17T10:00:00'), onscope: () => {} }
		});
		const card = screen.getByTestId('recurrence-card');
		expect(card.textContent).toContain('Every week on Tuesdays');
		expect(screen.getByRole('button', { name: 'This occurrence' })).toBeTruthy();
		expect(card.querySelector('code')).toBeNull();
		expect(card.textContent).not.toMatch(/eventExceptions|is_cancelled|row\b/);
	});
});
