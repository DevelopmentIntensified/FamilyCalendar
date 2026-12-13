import { describe, expect, it } from 'vitest';
import type { ApiResult } from '$lib/kernel/client/apiClient';
import { manualScheduler } from '$lib/kernel/testing/manualScheduler';
import type { CalendarEventsResponse } from './calendar.contract';
import type { DueReminder } from './calendar.reminders.rules';
import {
	CalendarReminderClock,
	REMINDER_REFRESH_MS,
	reminderKey,
	type ReminderEnvironment
} from './calendar.reminders.state.svelte';

const NOW = new Date('2026-12-15T15:00:00.000Z');

type WireEvent = CalendarEventsResponse['events'][number];

function wire(overrides: Partial<WireEvent>): WireEvent {
	const start = overrides.start ?? '2026-12-15T16:00:00.000Z';
	return {
		id: `e~${start}`,
		masterId: 'e',
		calendarId: 'cal',
		ownerId: 'u1',
		title: 'Dentist',
		start,
		end: null,
		description: null,
		location: null,
		allDay: false,
		recurrenceFrequency: null,
		recurrenceInterval: null,
		recurrenceByDay: null,
		recurrenceCount: null,
		recurrenceUntil: null,
		reminderMinutes: 30,
		mirrorOf: null,
		created_at: '2026-12-01T00:00:00.000Z',
		occurrenceDate: start,
		date: start,
		...overrides
	};
}

function fakeApi(events: WireEvent[], ok = true) {
	const calls: [string, string][] = [];
	return {
		calls,
		listEvents: async (from: string, to: string): Promise<ApiResult<CalendarEventsResponse>> => {
			calls.push([from, to]);
			return ok
				? { ok: true, data: { window: { from, to }, events } }
				: { ok: false, status: 500, error: 'down' };
		}
	};
}

function fakeEnv(permission: NotificationPermission | 'unsupported' = 'granted') {
	const shown: DueReminder[] = [];
	const keys = new Set<string>();
	const state = {
		permission,
		dismissed: false,
		asked: 0,
		answer: 'granted' as NotificationPermission
	};
	const env: ReminderEnvironment = {
		permission: () => state.permission,
		requestPermission: async () => {
			state.asked += 1;
			state.permission = state.answer;
			return state.answer;
		},
		show: async (reminder) => {
			shown.push(reminder);
		},
		wasShown: (key) => keys.has(key),
		markShown: (key) => {
			keys.add(key);
		},
		promptDismissed: () => state.dismissed,
		dismissPrompt: () => {
			state.dismissed = true;
		}
	};
	return { env, shown, keys, state };
}

function clockWith(events: WireEvent[], permission?: NotificationPermission | 'unsupported') {
	const api = fakeApi(events);
	const browser = fakeEnv(permission);
	const scheduler = manualScheduler();
	const clock = new CalendarReminderClock(api, browser.env, {
		now: () => NOW,
		zone: 'America/Chicago',
		schedule: scheduler.schedule
	});
	return { api, clock, scheduler, ...browser };
}

describe('CalendarReminderClock', () => {
	it('reads yesterday through 30 days out in the viewer zone', async () => {
		const { api, clock } = clockWith([]);
		await clock.refresh();
		expect(api.calls).toEqual([['2026-12-14', '2027-01-14']]);
	});

	it('arms one timer per upcoming reminder at its fire time, and shows it once', async () => {
		const { clock, scheduler, shown, keys } = clockWith([
			wire({}),
			wire({ id: 'x', masterId: 'x', reminderMinutes: null })
		]);
		await clock.refresh();
		const reminderTimer = scheduler.tasks.find((task) => task.ms !== REMINDER_REFRESH_MS);
		expect(reminderTimer?.ms).toBe(30 * 60_000);
		expect(scheduler.tasks).toHaveLength(2);

		reminderTimer?.fn();
		await Promise.resolve();
		expect(shown.map((reminder) => [reminder.title, reminder.body])).toEqual([
			['Dentist', '10:00 AM · Tue, Dec 15']
		]);
		expect(keys.has(reminderKey(shown[0]!))).toBe(true);

		reminderTimer?.fn();
		await Promise.resolve();
		expect(shown).toHaveLength(1);
	});

	it('shows a just-missed reminder at once, skips one shown before, and drops a stale one', async () => {
		const { clock, scheduler, keys } = clockWith([
			wire({ id: 'late', masterId: 'late', start: '2026-12-15T15:28:00.000Z' }),
			wire({ id: 'seen', masterId: 'seen', start: '2026-12-15T16:10:00.000Z' }),
			wire({ id: 'stale', masterId: 'stale', start: '2026-12-15T15:20:00.000Z' })
		]);
		keys.add('seen@2026-12-15T15:40:00.000Z');
		await clock.refresh();
		expect(scheduler.tasks.map((task) => task.ms).sort((a, b) => a - b)).toEqual([
			0,
			REMINDER_REFRESH_MS
		]);
	});

	it('skips declined Events and a mirror of a visible original', async () => {
		const { clock, scheduler } = clockWith([
			wire({ id: 'd', masterId: 'd', rsvpStatus: 'declined' }),
			wire({ id: 'o', masterId: 'o' }),
			wire({ id: 'm', masterId: 'm', mirrorOf: 'o' })
		]);
		await clock.refresh();
		expect(scheduler.tasks).toHaveLength(2);
	});

	it('asks first: prompt when permission is default and a reminder exists, no timers until allowed', async () => {
		const { clock, scheduler, state } = clockWith([wire({})], 'default');
		await clock.refresh();
		expect(clock.promptVisible).toBe(true);
		expect(scheduler.tasks).toHaveLength(1);

		await clock.enable();
		expect(state.asked).toBe(1);
		expect(clock.promptVisible).toBe(false);
		expect(scheduler.tasks.filter((task) => !task.cancelled)).toHaveLength(2);
	});

	it('remembers "Not now" and a refused ask, and stays quiet when blocked', async () => {
		const first = clockWith([wire({})], 'default');
		first.clock.dismiss();
		await first.clock.refresh();
		expect(first.clock.promptVisible).toBe(false);
		expect(first.api.calls).toEqual([]);

		const refused = clockWith([wire({})], 'default');
		refused.state.answer = 'denied';
		await refused.clock.enable();
		expect(refused.state.dismissed).toBe(true);
		expect(refused.clock.promptVisible).toBe(false);

		const blocked = clockWith([wire({})], 'denied');
		await blocked.clock.refresh();
		expect(blocked.api.calls).toEqual([]);
	});

	it('stop cancels every timer', async () => {
		const { clock, scheduler } = clockWith([wire({})]);
		await clock.refresh();
		clock.stop();
		expect(scheduler.tasks.every((task) => task.cancelled)).toBe(true);
	});
});
