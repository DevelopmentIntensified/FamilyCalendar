/**
 * `CalendarReminderClock`: Event reminders on the web, run locally in the open
 * tab (owner decision 2026-12-13: no server scheduler for web reminders).
 *
 * It reads the next 30 days of Events through the ranged read (a reminder can
 * be up to four weeks before its Event), works out fire times with the same
 * rules the Android alarms use (`calendar.reminders.rules.ts`), and sets one
 * timer per reminder. Each one is shown through the service worker (so the
 * tap uses its `notificationclick`) with a per-occurrence tag, and remembered
 * in `localStorage` so a reload or a second tab does not show it twice.
 *
 * Limits, by design: nothing fires while no Family Planz tab is open (a
 * browser cannot wake a page or a service worker at a set time), and a
 * hidden tab's timers can be throttled to about a minute. A reminder missed
 * by more than `LATE_GRACE_MS` is dropped, like the Android planner's grace.
 *
 * Seams (api, env, clock, scheduler, zone) are injected so the test drives it
 * with fakes and no DOM.
 *
 * Doc: ./README.md#invariants
 */
import { DateTime } from 'luxon';
import type { Scheduler } from '$lib/kernel/time/scheduler';
import type { CalendarApi } from './calendar.api';
import { dueReminders, mirroredMasterIds, type DueReminder } from './calendar.reminders.rules';

/** What the browser offers: permission, a place to show, and memory of what was shown. */
export interface ReminderEnvironment {
	permission(): NotificationPermission | 'unsupported';
	requestPermission(): Promise<NotificationPermission | 'unsupported'>;
	show(reminder: DueReminder): Promise<void>;
	wasShown(key: string): boolean;
	markShown(key: string): void;
	/** The person said "Not now" to the prompt. */
	promptDismissed(): boolean;
	dismissPrompt(): void;
}

export interface ReminderClockDeps {
	readonly now: () => Date;
	readonly zone: string;
	readonly schedule: Scheduler;
}

/** How far ahead the clock reads: the longest reminder is four weeks. */
export const REMINDER_LOOKAHEAD_DAYS = 30;
/** Re-read the calendar this often, so edits made elsewhere get their timers. */
export const REMINDER_REFRESH_MS = 10 * 60_000;
/** A reminder this late (a throttled or sleeping tab) still shows; later ones are dropped. */
export const LATE_GRACE_MS = 5 * 60_000;

export function reminderKey(reminder: Pick<DueReminder, 'occurrenceId' | 'fireAt'>): string {
	return `${reminder.occurrenceId}@${reminder.fireAt.toISOString()}`;
}

export class CalendarReminderClock {
	/** Show the "turn on reminders" prompt: permission not asked yet, not dismissed, and something to remind. */
	promptVisible = $state(false);

	readonly #api: Pick<CalendarApi, 'listEvents'>;
	readonly #env: ReminderEnvironment;
	readonly #deps: ReminderClockDeps;
	#timers: (() => void)[] = [];
	#refreshTimer: (() => void) | null = null;
	#stopped = false;

	constructor(
		api: Pick<CalendarApi, 'listEvents'>,
		env: ReminderEnvironment,
		deps: ReminderClockDeps
	) {
		this.#api = api;
		this.#env = env;
		this.#deps = deps;
	}

	/** First read plus the periodic re-read. */
	start(): void {
		this.#stopped = false;
		void this.refresh();
	}

	/** Cancel every timer (the chrome unmounted). */
	stop(): void {
		this.#stopped = true;
		this.#clearTimers();
		this.#refreshTimer?.();
		this.#refreshTimer = null;
	}

	/** Read the calendar, then (re)set one timer per upcoming reminder. Never rejects. */
	async refresh(): Promise<void> {
		this.#refreshTimer?.();
		this.#refreshTimer = null;
		const permission = this.#env.permission();
		const quiet = permission === 'default' && this.#env.promptDismissed();
		if (permission === 'unsupported' || permission === 'denied' || quiet) {
			this.promptVisible = false;
			return;
		}
		const now = this.#deps.now();
		const upcoming = await this.#upcoming(now);
		if (this.#stopped) return;
		if (upcoming) {
			this.promptVisible =
				permission === 'default' && !this.#env.promptDismissed() && upcoming.length > 0;
			if (permission === 'granted') this.#arm(upcoming, now);
		}
		this.#refreshTimer = this.#deps.schedule(() => void this.refresh(), REMINDER_REFRESH_MS);
	}

	/** The prompt's "Turn on": ask, then arm the timers if allowed. */
	async enable(): Promise<void> {
		this.promptVisible = false;
		const answer = await this.#env.requestPermission();
		if (answer !== 'granted') this.#env.dismissPrompt();
		await this.refresh();
	}

	/** The prompt's "Not now". */
	dismiss(): void {
		this.promptVisible = false;
		this.#env.dismissPrompt();
	}

	async #upcoming(now: Date): Promise<DueReminder[] | null> {
		const today = DateTime.fromJSDate(now, { zone: this.#deps.zone });
		const from = today.minus({ days: 1 }).toISODate();
		const to = today.plus({ days: REMINDER_LOOKAHEAD_DAYS }).toISODate();
		if (!from || !to) return null;
		const result = await this.#api.listEvents(from, to);
		if (!result.ok) return null;
		const events = result.data.events;
		const skip = mirroredMasterIds(
			events.map((event) => ({ id: event.masterId, mirrorOf: event.mirrorOf }))
		);
		for (const event of events) if (event.rsvpStatus === 'declined') skip.add(event.masterId);
		return dueReminders(
			events,
			{
				from: new Date(now.getTime() - LATE_GRACE_MS),
				to: new Date(now.getTime() + REMINDER_LOOKAHEAD_DAYS * 86_400_000)
			},
			this.#deps.zone,
			skip
		);
	}

	#arm(reminders: readonly DueReminder[], now: Date): void {
		this.#clearTimers();
		for (const reminder of reminders) {
			if (this.#env.wasShown(reminderKey(reminder))) continue;
			const delay = Math.max(0, reminder.fireAt.getTime() - now.getTime());
			this.#timers.push(this.#deps.schedule(() => void this.#fire(reminder), delay));
		}
	}

	async #fire(reminder: DueReminder): Promise<void> {
		const key = reminderKey(reminder);
		// Another tab may have shown it while this one waited.
		if (this.#stopped || this.#env.wasShown(key)) return;
		if (this.#env.permission() !== 'granted') return;
		this.#env.markShown(key);
		try {
			await this.#env.show(reminder);
		} catch {
			// Best effort: a refused notification is not worth an error toast.
		}
	}

	#clearTimers(): void {
		for (const cancel of this.#timers) cancel();
		this.#timers = [];
	}
}

const SHOWN_KEY = 'fp-reminders-shown';
const DISMISSED_KEY = 'fp-reminders-prompt-dismissed';
const SHOWN_LIMIT = 300;

/** The real browser: Notification permission, the service worker, and localStorage. */
export function browserReminderEnvironment(): ReminderEnvironment {
	const hasNotifications = () => typeof window !== 'undefined' && 'Notification' in window;
	const readShown = (): string[] => {
		try {
			const raw = window.localStorage.getItem(SHOWN_KEY);
			const parsed: unknown = raw ? JSON.parse(raw) : [];
			return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
		} catch {
			return [];
		}
	};
	return {
		permission: () => (hasNotifications() ? Notification.permission : 'unsupported'),
		requestPermission: async () =>
			hasNotifications() ? await Notification.requestPermission() : 'unsupported',
		show: async (reminder) => {
			const options = {
				body: reminder.body,
				tag: `reminder:${reminder.occurrenceId}`,
				icon: '/icon-192.png',
				badge: '/icon-192.png',
				data: { link: reminder.link }
			};
			const registration =
				'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
			if (registration) {
				await registration.showNotification(reminder.title, options);
				return;
			}
			const notification = new Notification(reminder.title, options);
			notification.onclick = () => {
				window.focus();
				window.location.assign(reminder.link);
			};
		},
		wasShown: (key) => readShown().includes(key),
		markShown: (key) => {
			try {
				const next = [...readShown().filter((item) => item !== key), key].slice(-SHOWN_LIMIT);
				window.localStorage.setItem(SHOWN_KEY, JSON.stringify(next));
			} catch {
				// Storage full or blocked: the tag still stops a stacked repeat.
			}
		},
		promptDismissed: () => {
			try {
				return window.localStorage.getItem(DISMISSED_KEY) === '1';
			} catch {
				return false;
			}
		},
		dismissPrompt: () => {
			try {
				window.localStorage.setItem(DISMISSED_KEY, '1');
			} catch {
				// Nothing to keep it in; the prompt comes back next visit.
			}
		}
	};
}
