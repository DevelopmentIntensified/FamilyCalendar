<!--
	The week's header and all-day band (legacy `WeekHeader` + `WeekAllDayRow`):
	seven columns behind one hour gutter, the day buttons open Day View, the band
	shows all-day chips glyph-only (the band header already reads "All day") plus
	that day's due Tasks.

	Both rows are flex rows with the hour grid's own gutter (`w-14 sm:w-16`),
	never `grid-cols-8` (that made the gutter 1/8 of the width and slid every
	column off the hour grid's). `px-px` stands in for the hour grid's 1px box
	border, and the stable scrollbar gutter for the week box's scrollbar, so
	the seven columns line up with the timed grid underneath.
-->
<script lang="ts">
	import type { DateTime } from 'luxon';
	import type { CalendarPageState } from '../calendarPage.state.svelte';
	import CalendarChip from './CalendarChip.svelte';
	import TaskChip from './TaskChip.svelte';

	interface Props {
		state: CalendarPageState;
		weekDays: readonly DateTime[];
	}

	let { state, weekDays }: Props = $props();

	const gutter = 'w-14 shrink-0 border-r border-slate-200 sm:w-16';
	const row = 'flex overflow-y-hidden px-px [scrollbar-gutter:stable]';
</script>

<div class="sticky top-0 z-10 {row} border-b border-slate-200 bg-slate-50">
	<div class={gutter} data-testid="hour-gutter"></div>
	{#each weekDays as day (day.toISODate() ?? day.toMillis())}
		<div class="min-w-0 flex-1 border-r border-slate-100 last:border-r-0">
			<button
				type="button"
				class="w-full py-2 text-center transition-colors hover:bg-slate-100 active:bg-slate-200"
				onclick={() => state.openDay(day)}
				aria-label="Open {day.toFormat('EEEE, MMMM d')}"
			>
				<div
					class="text-xs font-medium uppercase {day.toISODate() === state.todayKey
						? 'text-primary-600'
						: 'text-slate-500'}"
				>
					{day.toFormat('EEE')}
				</div>
				<div
					class="text-lg font-semibold {day.toISODate() === state.todayKey
						? 'text-primary-600'
						: 'text-slate-900'}"
				>
					{day.day}
				</div>
			</button>
		</div>
	{/each}
</div>

<div class="{row} border-b border-slate-200 bg-slate-50/50">
	<div
		data-testid="hour-gutter"
		class="{gutter} flex items-center justify-end px-1 py-1 pr-2 text-xs text-slate-500"
	>
		All day
	</div>
	{#each weekDays as day (day.toISODate() ?? day.toMillis())}
		{@const bucket = state.days.get(day.toISODate() ?? '') ?? { rows: [], tasks: [] }}
		{@const allDay = bucket.rows.filter((row) => row.allDay)}
		<div class="min-h-[40px] min-w-0 flex-1 space-y-0.5 border-r border-slate-100 p-0.5 last:border-r-0">
			{#each allDay as row (row.id)}
				<CalendarChip
					{row}
					calendars={state.shell.calendars}
					density="glyph"
					selectionMode={state.selectionMode}
					selected={state.selectedSet.has(row.id)}
					onopen={(target) => state.openEdit(target.id)}
					onselect={(target) => state.toggleSelect(target.id)}
					class="w-full px-1 py-0.5 text-xs"
				/>
			{/each}
			{#each bucket.tasks as task (task.id)}
				<TaskChip {task} now={state.now} onopen={(row) => state.openTaskDetail(row.id)} density="glyph" />
			{/each}
		</div>
	{/each}
</div>
