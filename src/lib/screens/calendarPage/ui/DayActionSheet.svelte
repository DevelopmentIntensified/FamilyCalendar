<!--
	The narrow-width day sheet (legacy `DayActionSheet`): the day heading, its
	Events with times and RSVP, then the four actions — Add event, Open Day
	Dashboard (`?date=`), View this day's events, Open Day View. A swipe down
	past 100px dismisses; kernel `Sheet` owns that gesture and the focus trap.

	Rows are the legacy ones (restored from d1173f1^:
	src/lib/components/calendar/DayActionSheet.svelte, owner "make it look like
	it used to"): one full-width button per Event in its calendar's chip shell
	(colour rail / outline), the kind mark, the title with its RSVP and
	attendance pills, then the time range and a single "by" line. No chip button
	inside the row, and no inner scroller: the sheet body scrolls everything.
-->
<script lang="ts">
	import type { DateTime } from 'luxon';
	import { formatClockTime } from '$lib/kernel/time/dates';
	import Sheet from '$lib/kernel/ui/Sheet.svelte';
	import { calendarChipRowOf } from '../calendarPage.grid.rules';
	import type { CalendarPageDisplayRow, CalendarPageState } from '../calendarPage.state.svelte';
	import CalendarAttendance from './CalendarAttendance.svelte';
	import CalendarMark from './CalendarMark.svelte';

	interface Props {
		state: CalendarPageState;
		open: boolean;
		day: DateTime;
		onclose: () => void;
		onviewevents: (day: DateTime) => void;
	}

	let { state, open, day, onclose, onviewevents }: Props = $props();

	/** Closing the sheet clears the day the parent feeds `day` from, so the day is
	 *  read first and handed to the action: it never sees `null`. */
	function act(run: (target: DateTime) => void) {
		const target = day;
		onclose();
		run(target);
	}

	const bucket = $derived(state.days.get(day.toISODate() ?? '') ?? { rows: [], tasks: [] });

	function chipOf(row: CalendarPageDisplayRow) {
		return calendarChipRowOf(
			{
				title: row.title,
				calendarId: row.calendarId,
				allDay: row.allDay,
				isAd: row.isAd,
				rsvpStatus: row.rsvpStatus
			},
			state.shell.calendars,
			'word'
		);
	}

	/** `9:00 AM – 10:30 AM`; all-day rows say so through their mark instead. */
	function timeRange(row: CalendarPageDisplayRow): string {
		if (row.allDay || !row.start) return '';
		const start = formatClockTime(row.start, state.zone);
		const end = row.end ? formatClockTime(row.end, state.zone) : '';
		return end ? `${start} – ${end}` : start;
	}

	const actionClass =
		'flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-left text-base font-medium text-slate-700 transition-colors hover:bg-slate-50 active:bg-slate-100';
</script>

<Sheet
	{open}
	{onclose}
	title="Day actions"
	variant="bottom"
	testid="day-action-sheet"
	closeLabel="Close"
>
	<div class="border-b border-slate-100 px-4 py-3 sm:px-6">
		<h2 class="text-lg font-bold text-slate-900 sm:text-xl">{day.toFormat('EEEE, MMMM d')}</h2>
	</div>

	{#if bucket.rows.length > 0}
		<div class="divide-y divide-slate-100 border-b border-slate-100" data-testid="day-sheet-events">
			{#each bucket.rows as row (row.id)}
				{@const chip = chipOf(row)}
				{@const time = timeRange(row)}
				<button
					type="button"
					data-chip-kind={chip.shell.kind}
					onclick={() => {
						const id = row.id;
						onclose();
						state.openEdit(id);
					}}
					class="flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 active:bg-slate-100 sm:px-6 {chip
						.shell.containerClass}"
					style={chip.shell.style}
				>
					<CalendarMark kind={chip.shell.kind} density={chip.shell.markDensity} />
					<div class="min-w-0 flex-1">
						<div class="flex items-center gap-2">
							<span class="truncate text-base font-semibold text-slate-800">{row.title}</span>
							{#if chip.rsvp}
								<span
									class="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold {chip.rsvp
										.badgeClass}">{chip.rsvp.icon} {chip.rsvp.label}</span
								>
							{/if}
							{#if row.attendance && row.attendance.invited > 1}
								<CalendarAttendance attendance={row.attendance} variant="row" />
							{/if}
						</div>
						{#if time || row.creatorName}
							<p class="mt-0.5 truncate text-sm text-slate-500">
								{time}{#if time && row.creatorName}{' · '}{/if}{#if row.creatorName}by {row.creatorName}{/if}
							</p>
						{/if}
					</div>
					<svg
						class="h-5 w-5 shrink-0 text-slate-300"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="2"
						aria-hidden="true"
					>
						<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
					</svg>
				</button>
			{/each}
		</div>
	{/if}

	<div class="space-y-2 p-4 sm:p-6">
		<button
			type="button"
			onclick={() => act((target) => state.openCreate(target))}
			class={actionClass}
		>
			<span
				class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary-700"
			>
				<svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
				</svg>
			</span>
			Add event
		</button>

		<a href="/calendar/dashboard?date={day.toISODate()}" class={actionClass}>
			<span
				class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600"
			>
				<svg
					class="h-5 w-5"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					stroke-width="1.5"
				>
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"
					/>
				</svg>
			</span>
			Open Day Dashboard
		</a>

		<button type="button" onclick={() => act(onviewevents)} class={actionClass}>
			<span
				class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600"
			>
				<svg
					class="h-5 w-5"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					stroke-width="1.5"
				>
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
					/>
				</svg>
			</span>
			View this day's events
		</button>

		<button
			type="button"
			onclick={() => act((target) => state.openDay(target))}
			class={actionClass}
		>
			<span
				class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600"
			>
				<svg
					class="h-5 w-5"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					stroke-width="1.5"
				>
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
					/>
				</svg>
			</span>
			Open Day View
		</button>
	</div>
</Sheet>
