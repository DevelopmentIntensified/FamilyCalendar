<!--
	The Key, as a key icon in the toolbar (owner QA, 2026-12): it used to be a
	folded strip welded under the grid. Hover or focus shows it, a click pins it
	open, and Escape or a click outside closes it. It renders from the SAME
	vocabulary every chip comes from (`describeEventChip` / calendar's
	treatments), so it cannot describe a chip the grid cannot draw.

	The samples wear a real calendar colour, so "colour = which calendar" has
	something true to point at.
-->
<script lang="ts">
	import { chipSurfaceStyle, type ChipKind } from '$lib/domains/calendar/index';
	import CalendarMark from './CalendarMark.svelte';

	interface Props {
		/** The first calendar's colour, so the samples are the page's own. */
		sampleColor?: string;
	}

	let { sampleColor = '#dd5822' }: Props = $props();

	let pinned = $state(false);
	let hovering = $state(false);
	let root = $state<HTMLDivElement | null>(null);
	let hoverTimer: ReturnType<typeof setTimeout> | undefined;
	const open = $derived(pinned || hovering);

	function enter() {
		clearTimeout(hoverTimer);
		hovering = true;
	}

	// A short grace so the pointer can travel from the icon into the popover.
	function leave() {
		clearTimeout(hoverTimer);
		hoverTimer = setTimeout(() => (hovering = false), 150);
	}

	function close() {
		clearTimeout(hoverTimer);
		pinned = false;
		hovering = false;
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') close();
	}

	function onpointerdown(event: PointerEvent) {
		if (open && root && !root.contains(event.target as Node)) close();
	}

	const CLAIM =
		'Shape says what an event is. Colour says whose it is. A due task wears no calendar colour at all — it is due, not owned.';

	const ROWS: { kind: ChipKind; word: string; title: string; say: string }[] = [
		{
			kind: 'timed',
			word: 'Timed',
			title: 'Piano',
			say: 'a filled dot and no word on purpose — the row already carries the time.'
		},
		{
			kind: 'allDay',
			word: 'All-day',
			title: 'In-service day',
			say: 'a wide bar, not a fill. No background tint means anything anywhere in this app.'
		},
		{
			kind: 'task',
			word: 'Task',
			title: "Sign Mia's slip",
			say: 'a dashed outline. A task belongs to no calendar, so it wears no calendar colour — and it sits on the day it is due, red when it is late.'
		},
		{
			kind: 'sponsored',
			word: 'Sponsored',
			title: 'Toy drive',
			say: 'a bag glyph over a neutral hatch. An ad still sits on somebody’s calendar, so its colour still means calendar.'
		}
	];

	const SAME_CALENDARS = ['Family', 'School', 'Work'];
	const SAME_COLORS = ['#dd5822', '#0ea5e9', '#16a34a'];

	const surface = (kind: ChipKind, color: string, isAd = false) =>
		chipSurfaceStyle({ color, allDay: false, isAd });
</script>

<svelte:window {onkeydown} {onpointerdown} />

<div
	bind:this={root}
	data-testid="calendar-key"
	class="shrink-0"
	role="group"
	aria-label="Key"
	onmouseenter={enter}
	onmouseleave={leave}
>
	<button
		type="button"
		data-testid="calendar-key-toggle"
		onclick={() => {
			if (pinned) close();
			else pinned = true;
		}}
		onfocus={enter}
		onblur={leave}
		aria-expanded={open}
		aria-controls="calendar-key-body"
		aria-label="Key"
		title="What the shapes and colours mean"
		class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border shadow-sm transition-colors {open
			? 'border-primary-300 bg-primary-50 text-primary-700'
			: 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}"
	>
		<svg
			class="h-4 w-4"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			stroke-width="2"
			aria-hidden="true"
		>
			<circle cx="8" cy="15" r="4" />
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				d="M10.85 12.15 19 4M18 5l2 2M15 8l2 2"
			/>
		</svg>
	</button>

	{#if open}
		<div
			id="calendar-key-body"
			role="dialog"
			aria-label="Key"
			class="absolute right-2 top-full z-[50] mt-1 max-h-[70vh] w-[min(30rem,calc(100%-1rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
		>
			<p class="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Key</p>
			<p class="pt-1 text-[13px] leading-6 text-slate-700">{CLAIM}</p>
			<div data-testid="calendar-key-body" class="grid gap-2.5 pt-3">
				{#each ROWS as row (row.kind)}
					<div class="flex flex-wrap items-start gap-3">
						<span
							class="flex w-40 max-w-full shrink-0 items-center gap-1.5 overflow-hidden rounded-md border-l-[3px] border-l-[var(--chip-color)] bg-white px-1.5 py-1 text-left text-[11px] font-medium leading-tight text-slate-700"
							style={surface(row.kind, sampleColor, row.kind === 'sponsored')}
						>
							<CalendarMark kind={row.kind} density="glyph" />
							<span class="min-w-0 truncate">{row.title}</span>
						</span>
						<p class="min-w-[12rem] flex-1 text-[13px] leading-6 text-slate-700">
							<b>{row.word}</b> — {row.say}
						</p>
					</div>
				{/each}
				<p class="text-[13px] leading-6 text-slate-700">
					<b>Busy days show one mark per item</b> on a phone — the same shapes and colours, with
					<b>+N</b> for any that do not fit. Tap the day to see them all. On a computer the first
					items keep their titles and the rest become marks you can click; hover one for its title.
				</p>
				<p class="border-t border-slate-200 pt-2.5 text-[13px] leading-6 text-slate-700">
					<b>Colour = which calendar, and nothing else.</b> Same shape, three calendars:
					{#each SAME_CALENDARS as name, i (name)}
						<span
							class="mx-0.5 inline-flex max-w-[8rem] items-center gap-1.5 overflow-hidden rounded-md border-l-[3px] border-l-[var(--chip-color)] bg-white px-1.5 py-1 align-middle text-[11px] font-medium leading-tight text-slate-700"
							style={surface('timed', SAME_COLORS[i] ?? sampleColor)}
						>
							<CalendarMark kind="timed" density="glyph" />
							<span class="min-w-0 truncate">{name}</span>
						</span>
					{/each}
					— and a task wears none. Which calendars you can actually see is decided in
					<b>Filters</b>, not here.
				</p>
			</div>
		</div>
	{/if}
</div>
