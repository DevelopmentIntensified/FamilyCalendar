<!--
	The fridge sheet: `/calendar/print`. Ported from the legacy page's markup;
	the month, its grid, the week labels, prev/next and `isCurrentMonth` all
	arrive from `getPrintMonth` (the same read `/api/print` serves), so this
	component only draws the page and the two print behaviours.

	`?auto=1` prints once on mount (legacy's `onMount` + 300 ms), so a phone can
	open the sheet straight into the print dialog.

	Doc: ../../README.md#invariants
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { DateTime } from 'luxon';
	import type { CalendarPrintMonth } from '../calendar.calendars.service.server';

	interface Props {
		data: CalendarPrintMonth;
		/** The current URL search, so `?auto=1` survives SSR. */
		search?: string;
	}

	let { data, search = '' }: Props = $props();

	const WEEKDAY_LABELS = {
		sunday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
		monday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
	} as const;

	const labels = $derived(WEEKDAY_LABELS[data.weekStart] ?? WEEKDAY_LABELS.sunday);

	const prevLabel = $derived(
		DateTime.fromObject({ year: data.prev.year, month: data.prev.month }).toFormat('LLL')
	);
	const nextLabel = $derived(
		DateTime.fromObject({ year: data.next.year, month: data.next.month }).toFormat('LLL')
	);

	let autoPrinted = false;
	onMount(() => {
		if (autoPrinted || new URLSearchParams(search).get('auto') !== '1') return;
		autoPrinted = true;
		setTimeout(() => window.print(), 300);
	});
</script>

<svelte:head>
	<title>Print {data.monthName} {data.year} - Family Planz</title>
</svelte:head>

<div class="mx-auto max-w-6xl p-4 print:p-0">
	<!-- Controls (never printed) -->
	<div class="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
		<a
			href="/calendar"
			class="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"
		>
			<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
			</svg>
			Calendar
		</a>
		<div class="flex items-center gap-2">
			<a
				href="?year={data.prev.year}&month={data.prev.month}"
				class="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
				>← {prevLabel}</a
			>
			{#if !data.isCurrentMonth}
				<!-- No `year`/`month`: the loader falls back to the viewer's today. -->
				<a
					href="/calendar/print"
					class="rounded-lg border border-primary-200 bg-primary-50 px-3 py-1.5 text-sm font-medium text-primary-600 hover:bg-primary-100"
				>
					Jump to now ↓
				</a>
			{/if}
			<a
				href="?year={data.next.year}&month={data.next.month}"
				class="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
				>{nextLabel} →</a
			>
			<button
				type="button"
				onclick={() => window.print()}
				class="rounded-lg bg-primary-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-primary-700"
			>
				🖨️ Print
			</button>
		</div>
	</div>

	<!-- Fridge sheet -->
	<div class="fridge-sheet rounded-xl bg-white p-4 shadow-sm print:rounded-none print:shadow-none">
		<header class="mb-3 text-center">
			<h1 class="text-3xl font-black tracking-tight text-slate-900 print:text-4xl">
				{data.monthName}
				{data.year}
			</h1>
			<p class="text-xs uppercase tracking-[0.25em] text-slate-400">
				{data.familyName ? `${data.familyName} · Personal` : 'Personal Calendar'}
			</p>
		</header>

		<div
			class="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-300 bg-slate-300 print:border-slate-400"
		>
			{#each labels as label}
				<div
					class="bg-slate-100 py-1.5 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500 print:bg-slate-200"
				>
					{label}
				</div>
			{/each}

			{#each data.grid as cell (cell.iso)}
				<div
					class="cell bg-white p-1 {cell.inMonth ? '' : 'bg-slate-50/70'} {cell.isToday
						? 'ring-2 ring-inset ring-primary-400'
						: ''}"
				>
					<div class="mb-0.5 flex items-center justify-between px-0.5">
						<span
							class="flex h-5 w-5 items-center justify-center text-[11px] font-bold {cell.isToday
								? 'rounded-full bg-primary-600 text-white'
								: cell.inMonth
									? 'text-slate-700'
									: 'text-slate-300'}"
						>
							{cell.day}
						</span>
						{#if cell.items.length > 3}
							<span class="pr-0.5 text-[9px] font-semibold text-slate-400"
								>+{cell.items.length - 3}</span
							>
						{/if}
					</div>
					<ul class="space-y-[2px]">
						{#each cell.items.slice(0, 3) as item}
							<li class="flex items-start gap-1 leading-tight">
								<span
									class="mt-[3px] h-2 w-2 shrink-0 rounded-full"
									style="background-color: {item.color}; -webkit-print-color-adjust: exact; print-color-adjust: exact;"
								></span>
								<span
									class="line-clamp-2 text-[10px] font-semibold text-slate-800 print:text-[11px]"
									style="-webkit-print-color-adjust: exact;"
									>{#if !item.allDay && item.time}<span class="font-normal text-slate-500"
											>{item.time}{' '}</span
										>{/if}{item.title}</span
								>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</div>

		<p class="mt-2 text-center text-[10px] text-slate-300">familyplanz.com</p>
	</div>
</div>

<style>
	.cell {
		min-height: 96px;
	}
	@media screen and (min-width: 640px) {
		.cell {
			min-height: 112px;
		}
	}
	@media print {
		@page {
			size: A4 landscape;
			margin: 8mm;
		}
		:global(body) {
			background: white !important;
		}
		.fridge-sheet header {
			margin-bottom: 1.5mm;
		}
		.cell {
			min-height: 0 !important;
			height: 22mm;
		}
	}
</style>
