import { describe, expect, it } from 'vitest';
import {
	dueReminders,
	mirroredMasterIds,
	reminderFireAt,
	reminderWhenText,
	type ReminderSource
} from './calendar.reminders.rules';

function occurrence(overrides: Partial<ReminderSource> = {}): ReminderSource {
	return {
		id: 'e1',
		masterId: 'e1',
		title: 'Dentist',
		start: '2026-12-15T16:00:00.000Z',
		allDay: false,
		reminderMinutes: 30,
		...overrides
	};
}

const span = (from: string, to: string) => ({ from: new Date(from), to: new Date(to) });

describe('reminderFireAt', () => {
	it.each([
		[null, null],
		[-5, null],
		[0, '2026-12-15T16:00:00.000Z'],
		[30, '2026-12-15T15:30:00.000Z'],
		[1440, '2026-12-14T16:00:00.000Z']
	])('timed, %s minutes → %s', (minutes, expected) => {
		const fire = reminderFireAt(occurrence({ reminderMinutes: minutes }), 'utc');
		expect(fire?.toISOString() ?? null).toBe(expected);
	});

	it('all-day fires from the start of the day in the viewer zone', () => {
		const allDay = occurrence({
			allDay: true,
			start: '2026-12-15T00:00:00.000Z',
			reminderMinutes: 0
		});
		expect(reminderFireAt(allDay, 'America/Chicago')?.toISOString()).toBe(
			'2026-12-15T06:00:00.000Z'
		);
		expect(
			reminderFireAt({ ...allDay, reminderMinutes: 1440 }, 'America/Chicago')?.toISOString()
		).toBe('2026-12-14T06:00:00.000Z');
	});
});

describe('reminderWhenText', () => {
	it('names the local time and day, or All day', () => {
		const start = new Date('2026-12-15T22:00:00.000Z');
		expect(reminderWhenText(start, false, 'America/Chicago')).toBe('4:00 PM · Tue, Dec 15');
		expect(reminderWhenText(start, true, 'utc')).toBe('All day · Tue, Dec 15');
	});
});

describe('dueReminders', () => {
	it('keeps only fire times in (from, to], earliest first', () => {
		const due = dueReminders(
			[
				occurrence({ id: 'late', masterId: 'late', start: '2026-12-15T16:20:00.000Z' }),
				occurrence({ id: 'edge', masterId: 'edge', start: '2026-12-15T16:00:00.000Z' }),
				occurrence({ id: 'gone', masterId: 'gone', start: '2026-12-15T15:00:00.000Z' }),
				occurrence({ id: 'future', masterId: 'future', start: '2026-12-15T17:00:00.000Z' })
			],
			span('2026-12-15T15:00:00.000Z', '2026-12-15T15:50:00.000Z'),
			'utc'
		);
		expect(due.map((reminder) => reminder.occurrenceId)).toEqual(['edge', 'late']);
	});

	it('words the push and links to the day', () => {
		const [reminder] = dueReminders(
			[occurrence()],
			span('2026-12-15T15:00:00.000Z', '2026-12-15T15:30:00.000Z'),
			'America/Chicago'
		);
		expect(reminder).toEqual({
			occurrenceId: 'e1',
			fireAt: new Date('2026-12-15T15:30:00.000Z'),
			title: 'Dentist',
			body: '10:00 AM · Tue, Dec 15',
			link: '/calendar?date=2026-12-15'
		});
	});

	it('skips the given masters and repeats of one occurrence (multi-day splits)', () => {
		const due = dueReminders(
			[occurrence(), occurrence(), occurrence({ id: 'm', masterId: 'm' })],
			span('2026-12-15T15:00:00.000Z', '2026-12-15T15:30:00.000Z'),
			'utc',
			new Set(['m'])
		);
		expect(due).toHaveLength(1);
	});

	it('falls back to a title for an untitled Event', () => {
		const [reminder] = dueReminders(
			[occurrence({ title: '  ' })],
			span('2026-12-15T15:00:00.000Z', '2026-12-15T15:30:00.000Z'),
			'utc'
		);
		expect(reminder?.title).toBe('Upcoming event');
	});
});

describe('mirroredMasterIds', () => {
	it('names a mirror only when its original is in the same read', () => {
		expect(
			mirroredMasterIds([
				{ id: 'a', mirrorOf: null },
				{ id: 'a-copy', mirrorOf: 'a' },
				{ id: 'b-copy', mirrorOf: 'b' }
			])
		).toEqual(new Set(['a-copy']));
	});
});
