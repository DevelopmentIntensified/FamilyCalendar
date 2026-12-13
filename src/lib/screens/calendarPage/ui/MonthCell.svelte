<!--
	One month cell (legacy `MonthDayCell`), E's cell transcribed (#128 gaps 2/6):
	a FIXED height that clips rather than grows — a busy Tuesday is not allowed
	to push the bottom of the month off the screen — a weekend wash, a today ring
	with a filled disc, 3 Event chips and 2 due-Task chips, then `+N more`.

	The per-cell `+` and Day-dashboard links reveal on hover or focus at every
	width and are inert while invisible (an un-hovered 20px target under a thumb
	is not a control). A cell tap forks exactly once: Selection mode and wide
	screens open Day View; a narrow screen opens the day action sheet (#205).

	Chips fork the same way: a narrow cell keeps them inert so the whole cell
	stays one tap that opens the sheet, while a wide cell lets a chip open its
	own event (the legacy pre-#145 desktop answer — a pointer can aim).

	#349: a phone cell (below md, outside Selection mode) holds two chips. A
	busier day draws EVERY item as one mark instead — calendar's own kind glyph
	in the row's calendar colour (a due task stays uncoloured) — in a 3×3 grid,
	the ninth slot a `+N` token when even marks overflow. The marks are
	decoration (aria-hidden); the cell's name says the count and the split.

	#354: a desktop cell (md and up, outside Selection mode) follows the same idea
	with a pointer's room. It stacks chips while they fit (two at md, three at
	lg); a busier day keeps the first items as chips and turns the last chip row
	into a row of marks, each its own button (title on hover, opens its item),
	the last slot a `+N` button to the day's list when even marks overflow.
	Nothing squashes: chips keep their height and the cell clips.
-->
<script lang="ts">
	import { DateTime } from 'luxon';
	import type { CalendarPageDisplayRow, CalendarPageState } from '../calendarPage.state.svelte';
	import type { ChipKind } from '$lib/domains/calendar/index';
	import type { CalendarPageTaskRow } from '../calendarPage.contract';
	import {
		MONTH_CELL_NARROW_CAPACITY,
		MONTH_CELL_WIDE_CHIP_ROWS,
		calendarChipRowOf,
		monthCellMarkSlots,
		monthCellWideLayout,
		monthCellDensity,
		monthCellOverflow,
		monthCellSummary
	} from '../calendarPage.grid.rules';
	import CalendarChip from './CalendarChip.svelte';
	import CalendarMark from './CalendarMark.svelte';
	import TaskChip from './TaskChip.svelte';

	interface Props {
		state: CalendarPageState;
		day: DateTime;
		inMonth: boolean;
		/** Below the app's one breakpoint (`MonthView` reads it once per grid). */
		narrow: boolean;
		/** At or above Tailwind's `lg`, where the taller cell stacks a third chip (#354). */
		roomy?: boolean;
	}

	// Aliased off the prop name: a local `state` turns `$state(…)` into store
	// sugar (MonthView's note), and the measured width below needs the rune.
	let { state: page, day, inMonth, narrow, roomy = true }: Props = $props();

	// The cell IS a local midnight in the grid's zone (grid rules build it), so
	// its own ISO day is the day key: no formatter runs 35–42 times a render.
	const key = $derived(day.toISODate() ?? '');
	const bucket = $derived(page.days.get(key) ?? { rows: [], tasks: [] });
	const overflow = $derived(monthCellOverflow(bucket.rows.length, bucket.tasks.length));
	const isToday = $derived(key === page.todayKey);
	const isWeekend = $derived(day.weekday >= 6 && inMonth);
	type Item = { row: CalendarPageDisplayRow } | { task: CalendarPageTaskRow };
	const items = $derived<Item[]>([
		...bucket.rows.map((row) => ({ row })),
		...bucket.tasks.map((task) => ({ task }))
	]);

	// #354: the desktop plan. The chip area's width is measured, so a row holds
	// as many marks as the cell is wide (unmeasured — SSR, jsdom — reads as 4).
	let area = $state<HTMLElement>();
	let areaWidth = $state(0);
	$effect(() => {
		if (!area || narrow || typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(([entry]) => {
			if (entry) areaWidth = entry.contentRect.width;
		});
		observer.observe(area);
		return () => observer.disconnect();
	});
	const wide = $derived(
		!narrow && !page.selectionMode
			? monthCellWideLayout(items, {
					chipRows: roomy ? MONTH_CELL_WIDE_CHIP_ROWS.lg : MONTH_CELL_WIDE_CHIP_ROWS.md,
					markSlots: monthCellMarkSlots(areaWidth)
				})
			: null
	);
	const shownRows = $derived(
		wide
			? wide.chips.flatMap((item) => ('row' in item ? [item.row] : []))
			: bucket.rows.slice(0, overflow.events)
	);
	const shownTasks = $derived(
		wide
			? wide.chips.flatMap((item) => ('task' in item ? [item.task] : []))
			: bucket.tasks.slice(0, overflow.tasks)
	);
	const wideMarks = $derived(
		(wide?.marks ?? []).map((item) => {
			if ('task' in item)
				return {
					id: `t:${item.task.id}`,
					kind: 'task' as ChipKind,
					style: '',
					label: `Due task: ${item.task.title}`,
					title: item.task.title,
					open: () => page.openTaskDetail(item.task.id)
				};
			const { shell } = calendarChipRowOf(item.row, page.shell.calendars, 'glyph');
			return {
				id: `e:${item.row.id}`,
				kind: shell.kind,
				style: shell.style,
				label: shell.tooltip || item.row.title || '',
				title: item.row.title ?? '',
				open: () => page.openEdit(item.row.id)
			};
		})
	);

	// #349: only a phone cell outside Selection mode trades chips for marks
	// (Selection needs a chip per event to toggle).
	const dense = $derived(
		narrow && !page.selectionMode ? monthCellDensity(items, MONTH_CELL_NARROW_CAPACITY) : null
	);
	const marks = $derived(
		dense?.mode === 'icons'
			? dense.visible.map((item): { id: string; kind: ChipKind; style: string } => {
					if ('task' in item) return { id: `t:${item.task.id}`, kind: 'task', style: '' };
					const { shell } = calendarChipRowOf(item.row, page.shell.calendars, 'glyph');
					return { id: `e:${item.row.id}`, kind: shell.kind, style: shell.style };
				})
			: []
	);
	const summary = $derived(
		narrow ? monthCellSummary(day.toFormat('LLL d'), bucket.rows.length, bucket.tasks.length) : ''
	);

	function tap() {
		if (!page.selectionMode && narrow) page.openDaySheet(day);
		else page.openDay(day);
	}
</script>

<div
	data-testid="month-day-cell"
	class="group relative h-[72px] min-h-0 overflow-hidden rounded-[14px] border px-2 pb-1 pt-1 transition-colors md:h-[92px] md:pb-2.5 md:pt-2 lg:h-[104px] {isToday
		? 'border-primary-300 bg-primary-50/40 ring-1 ring-inset ring-primary-200'
		: !inMonth
			? 'border-slate-100 bg-slate-50/50'
			: isWeekend
				? 'border-slate-200 bg-gradient-to-b from-[#f8f6f3] to-white hover:from-white'
				: 'border-slate-200 bg-white hover:bg-slate-50'}"
>
	<button
		type="button"
		class="absolute inset-0 z-0 rounded-[14px] focus:outline-none focus:ring-2 focus:ring-primary-400"
		aria-label="Open {day.toFormat('MM-dd-yyyy')}{summary ? ` — ${summary}` : ''}"
		onclick={tap}
	></button>

	<div class="pointer-events-none relative z-10 flex h-full min-h-0 flex-col" bind:this={area}>
		<div
			class="absolute right-1 top-1 z-10 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100"
		>
			{#if inMonth}
				<button
					type="button"
					class="pointer-events-none flex h-5 w-5 items-center justify-center rounded p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-primary-600 focus-visible:pointer-events-auto focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-400 group-hover:pointer-events-auto"
					aria-label="Add on {day.toFormat('EEEE, MMMM d')}"
					title="Add on {day.toFormat('EEEE, MMMM d')}"
					onclick={(event) => {
						event.stopPropagation();
						page.openCreate(day);
					}}
				>
					<svg
						class="h-3 w-3"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="2.5"
					>
						<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
					</svg>
				</button>
				<a
					href="/calendar/dashboard?date={key}"
					class="pointer-events-none flex h-5 w-5 items-center justify-center rounded p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-primary-600 focus-visible:pointer-events-auto focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-400 group-hover:pointer-events-auto {page.selectionMode
						? 'hidden'
						: ''}"
					aria-label="Day dashboard for {day.toFormat('EEEE, MMMM d')}"
					title="Day dashboard"
				>
					<svg
						class="h-3 w-3"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="2"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"
						/>
					</svg>
				</a>
			{/if}
			{#if isToday}
				<span
					class="hidden whitespace-nowrap pr-0.5 text-[10px] font-medium uppercase tracking-wide text-primary-500 sm:inline"
					>today</span
				>
			{/if}
		</div>

		<!-- #329: the day number owns the first row; no chip shares it, so every
		     chip below starts at one left edge and spans the cell. -->
		<span
			data-testid="day-disc"
			class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold md:h-7 md:w-7 {isToday
				? 'bg-primary-600 text-white'
				: !inMonth
					? 'text-slate-500'
					: 'text-slate-600'}"
		>
			{day.day}
		</span>
		{#if dense?.mode === 'icons'}
			<div
				data-testid="month-icons"
				aria-hidden="true"
				class="grid min-h-0 flex-1 grid-cols-[repeat(3,10px)] content-start gap-[2px] overflow-hidden pt-0.5"
			>
				{#each marks as mark (mark.id)}
					<span
						data-month-icon={mark.kind}
						class="inline-flex h-[10px] w-[10px] items-center justify-center"
						style={mark.style || undefined}
					>
						<CalendarMark kind={mark.kind} density="glyph" />
					</span>
				{/each}
				{#if dense.overflow > 0}
					<span
						class="h-[10px] whitespace-nowrap text-[9px] font-semibold leading-[10px] text-slate-600"
						>+{dense.overflow}</span
					>
				{/if}
			</div>
		{:else}
			<div
				data-testid="month-chips"
				class="flex min-h-0 flex-1 flex-col items-stretch gap-y-[2px] overflow-hidden {page.selectionMode
					? 'pointer-events-auto'
					: narrow
						? 'pointer-events-none'
						: '[&>button]:pointer-events-auto'}"
				inert={!page.selectionMode && narrow ? true : undefined}
			>
				{#each shownRows as row (row.id)}
					<CalendarChip
						{row}
						calendars={page.shell.calendars}
						density="glyph"
						class="w-full shrink-0"
						selectionMode={page.selectionMode}
						selected={page.selectedSet.has(row.id)}
						onopen={(target) => page.openEdit(target.id)}
						onselect={(target) => page.toggleSelect(target.id)}
					/>
				{/each}
				{#each shownTasks as task (task.id)}
					<TaskChip
						{task}
						now={page.now}
						onopen={(row) => page.openTaskDetail(row.id)}
						density="glyph"
						class="w-full shrink-0"
					/>
				{/each}
				{#if wideMarks.length > 0 || (wide?.overflow ?? 0) > 0}
					<div data-testid="month-mark-row" class="flex h-4 shrink-0 items-center gap-[2px]">
						{#each wideMarks as mark (mark.id)}
							<button
								type="button"
								data-month-icon={mark.kind}
								class="pointer-events-auto inline-flex h-4 w-4 shrink-0 items-center justify-center rounded transition-[filter] hover:brightness-90 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-400"
								style="{mark.style} background:color-mix(in srgb, var(--chip-color, #94a3b8) 16%, white)"
								title={mark.title}
								aria-label={mark.label}
								onclick={(event) => {
									event.stopPropagation();
									mark.open();
								}}
							>
								<CalendarMark kind={mark.kind} density="glyph" />
							</button>
						{/each}
						{#if wide && wide.overflow > 0}
							<button
								type="button"
								data-chip-kind="overflow"
								class="pointer-events-auto inline-flex h-4 shrink-0 items-center rounded px-0.5 text-[11px] font-semibold leading-none text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-400"
								title="Show all {items.length} on {day.toFormat('MMMM d')}"
								aria-label="{day.toFormat('LLL d')}: {wide.overflow} more"
								onclick={(event) => {
									event.stopPropagation();
									page.openDayList(day);
								}}
							>
								+{wide.overflow}
							</button>
						{/if}
					</div>
				{/if}
			</div>
		{/if}

		{#if !wide && dense?.mode !== 'icons' && overflow.showOverflow && overflow.overflow > 0}
			<div class="relative z-10 mt-px shrink-0">
				<button
					type="button"
					data-chip-kind="overflow"
					onclick={(event) => {
						event.stopPropagation();
						page.openDayList(day);
					}}
					class="pointer-events-auto inline-flex min-h-[32px] min-w-[44px] items-center justify-center rounded px-2 text-[18px] font-medium leading-[18px] text-slate-600 transition-colors hover:text-primary-600 sm:h-auto sm:min-h-0 sm:min-w-0 sm:px-0.5 sm:text-[11px] sm:leading-tight sm:text-slate-500"
				>
					+{overflow.overflow} more
				</button>
			</div>
		{/if}
	</div>
</div>
