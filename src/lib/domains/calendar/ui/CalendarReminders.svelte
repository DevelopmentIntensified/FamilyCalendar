<!--
	Web Event reminders while a Family Planz tab is open: mounts the
	`CalendarReminderClock` (timers, no markup) and, the first time there is a
	reminder to give and the browser has not been asked, a small card that asks
	to turn notifications on. "Not now" is remembered on this browser.

	The group layouts mount it beside the bell, so it runs on every app page
	with a session and nowhere else. Seams come in as props for tests.

	Doc: ../README.md#invariants
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { createApiClient } from '$lib/kernel/client/apiClient';
	import { systemClock } from '$lib/kernel/time/clock';
	import { systemScheduler } from '$lib/kernel/time/scheduler';
	import { createCalendarApi, type CalendarApi } from '../calendar.api';
	import {
		browserReminderEnvironment,
		CalendarReminderClock,
		type ReminderEnvironment
	} from '../calendar.reminders.state.svelte.js';

	interface Props {
		api?: Pick<CalendarApi, 'listEvents'>;
		env?: ReminderEnvironment;
		zone?: string;
	}

	let {
		api = createCalendarApi(createApiClient()),
		env = browserReminderEnvironment(),
		zone = browserZone()
	}: Props = $props();

	function browserZone(): string {
		try {
			return Intl.DateTimeFormat().resolvedOptions().timeZone;
		} catch {
			return 'UTC';
		}
	}

	const clock = new CalendarReminderClock(api, env, {
		now: () => systemClock.now(),
		zone,
		schedule: systemScheduler
	});

	onMount(() => {
		clock.start();
		// Back from the background: timers may have been throttled; re-read and re-arm.
		const onVisible = () => {
			if (document.visibilityState === 'visible') void clock.refresh();
		};
		document.addEventListener('visibilitychange', onVisible);
		// An Event was created or edited on another device: the service worker
		// relays the silent push, and the timers are re-armed from the new data.
		const onWorkerMessage = (message: MessageEvent<{ type?: string } | null>) => {
			if (message.data?.type === 'events-changed') void clock.refresh();
		};
		const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
		worker?.addEventListener('message', onWorkerMessage);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			worker?.removeEventListener('message', onWorkerMessage);
			clock.stop();
		};
	});
</script>

{#if clock.promptVisible}
	<div
		role="dialog"
		aria-label="Turn on event reminders"
		class="fixed inset-x-4 bottom-24 z-[65] mx-auto max-w-sm rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800 shadow-lg md:bottom-6 md:left-6 md:right-auto md:mx-0 print:hidden"
		data-testid="reminder-prompt"
	>
		<p class="font-semibold">Get event reminders?</p>
		<p class="mt-1 text-slate-600">
			Family Planz can alert you before your events while a Family Planz tab is open.
		</p>
		<div class="mt-3 flex justify-end gap-2">
			<button
				type="button"
				onclick={() => clock.dismiss()}
				class="rounded-lg px-3 py-1.5 text-slate-600 transition-colors hover:bg-slate-100"
			>
				Not now
			</button>
			<button
				type="button"
				onclick={() => void clock.enable()}
				class="rounded-lg bg-primary-600 px-3 py-1.5 font-semibold text-white transition-colors hover:bg-primary-700"
			>
				Turn on
			</button>
		</div>
	</div>
{/if}
