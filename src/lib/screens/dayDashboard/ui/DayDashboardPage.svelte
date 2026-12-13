<!--
	The Day Dashboard page body: the header (date, DayNav URLs, Open Day View,
	Back to Calendar), the streamed band (skeleton in the band's own grid, then
	the cards, or the retry card) and the calendar event sheet the glance rows
	open.

	Nothing heavy waits on this file: no luxon (the labels come from `Intl` over
	the load's `dayISO` + `zone`), no zod, and the event sheet is imported on the
	first click (`{#await import(…)}`), so the band's first paint is cards only.

	Behaviour lives in the load and `dayDashboard.state.svelte.ts`; this file is
	layout, copy and the two client objects. Legacy reference:
	`routes/(calendar)/calendar/dashboard/+page.svelte` + `DayDashboard.svelte`.
-->
<script lang="ts">
	import DayNav from '$lib/kernel/ui/DayNav.svelte';
	import Toaster from '$lib/kernel/ui/Toaster.svelte';
	import { createToasts } from '$lib/kernel/client/toasts.svelte';
	import { systemClock } from '$lib/kernel/time/clock';
	import { createTasksApi, type TasksApi } from '$lib/domains/tasks';
	import type {
		DashboardDayEventRow,
		DashboardRosterRow,
		DayDashboardPageData
	} from '../dayDashboard.contract';
	import { DayDashboardState } from '../dayDashboard.state.svelte';
	import DashboardBand from './DashboardBand.svelte';

	interface Props {
		data: DayDashboardPageData;
		/** SvelteKit `invalidateAll`, passed in by the route (wiring only). */
		refresh: () => Promise<void>;
		/** A fake in tests; the real client in the browser. */
		tasksApi?: TasksApi;
	}

	let { data, refresh, tasksApi = createTasksApi() }: Props = $props();

	const toasts = createToasts();
	const now = systemClock.now();
	const pageState = new DayDashboardState({
		api: tasksApi,
		toasts,
		refresh,
		roster: [],
		familyId: data.familyId ?? '',
		meId: data.meId,
		zone: data.zone
	});

	/** The viewed day's local date key; `dayISO` is midnight in the viewer's zone. */
	const dayKey = $derived(data.dayISO.slice(0, 10));
	const dateLabel = $derived(
		new Intl.DateTimeFormat('en-US', {
			weekday: 'long',
			month: 'long',
			day: 'numeric',
			timeZone: data.zone
		}).format(new Date(data.dayISO))
	);

	/** Phones: "Tue, Mar 4", so the date pill never truncates the heading. */
	const shortDateLabel = $derived(
		new Intl.DateTimeFormat('en-US', {
			weekday: 'short',
			month: 'short',
			day: 'numeric',
			timeZone: data.zone
		}).format(new Date(data.dayISO))
	);

	/** `YYYY-MM-DD` shifted by whole calendar days (UTC arithmetic on the key). */
	function shiftDay(key: string, days: number): string {
		const at = new Date(`${key}T00:00:00.000Z`);
		at.setUTCDate(at.getUTCDate() + days);
		return at.toISOString().slice(0, 10);
	}

	const previousHref = $derived(`/calendar/dashboard?date=${shiftDay(dayKey, -1)}`);
	const nextHref = $derived(`/calendar/dashboard?date=${shiftDay(dayKey, 1)}`);
	const dayViewHref = $derived(`/calendar?date=${dayKey}&view=day`);
	const backHref = $derived(data.defaultView === 'dashboard' ? '/calendar?dashboardView=1' : '/calendar');

	let selectedEvent = $state<DashboardDayEventRow | null>(null);
	let roster = $state<DashboardRosterRow[]>([]);

	// The streamed legs settle after first paint; the quick-add's `@member`
	// grammar and the event sheet's invite list fill in when they do.
	$effect(() => {
		let live = true;
		void data.data
			.then((loaded) => {
				if (!live) return;
				roster = [...loaded.familyMembers];
				pageState.setRoster(roster);
			})
			.catch(() => {});
		return () => {
			live = false;
		};
	});
</script>

<svelte:head>
	<title>Day Dashboard - {dateLabel} - Family Planz</title>
</svelte:head>

<!-- #330 + calendar parity: the dashboard wears the calendar page's frame. The
     same outer padding, ONE max-w-[80rem] rounded-3xl card, and a toolbar welded
     to its top edge with the calendar toolbar's padding (PR 15: pt-4 sm:pt-5,
     pb-3, a border under it). The date pill sits centred with the date as the
     page heading inside it, exactly as the calendar names its period; Back to
     Calendar sits where the calendar's view toggle does, and Open Day View where
     its actions do. The cards then sit inside the card body. -->
<div data-testid="dashboard-page" class="w-full px-3 pb-6 pt-2 sm:px-6 sm:pt-3">
	<div
		data-testid="dashboard-card"
		class="mx-auto w-full max-w-[80rem] rounded-3xl border border-slate-200 bg-white shadow-sm"
	>
		<header
			class="mx-auto grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-t-3xl border-b border-slate-200 px-4 pb-3 pt-4 sm:pt-5 min-[1150px]:grid-cols-[1fr_auto_1fr]"
		>
			<div class="col-start-1 row-start-2 flex min-w-0 items-center min-[1150px]:row-start-1">
				<a
					href={backHref}
					class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-700 transition-all hover:bg-slate-50 active:scale-[0.97] sm:px-3"
				>
					<svg
						class="h-4 w-4 shrink-0"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M15 18l-6-6 6-6" />
					</svg>
					Back to Calendar
				</a>
			</div>

			<div
				data-testid="dashboard-date-nav"
				class="col-span-2 col-start-1 row-start-1 flex items-center justify-center min-[1150px]:col-span-1 min-[1150px]:col-start-2"
			>
				<DayNav
					period="day"
					isToday={data.isToday}
					todayHref="/calendar/dashboard"
					previousHref={previousHref}
					{nextHref}
				>
					{#snippet leading()}
						<h1
							class="flex h-10 min-w-0 items-center px-3 text-lg font-bold tracking-tight text-slate-900 sm:px-4 sm:text-2xl"
						>
							<span class="sr-only">Day Dashboard: </span>
							<span class="truncate sm:hidden">{shortDateLabel}</span>
							<span class="hidden truncate sm:inline">{dateLabel}</span>
						</h1>
						<span class="h-6 w-px shrink-0 bg-slate-200" aria-hidden="true"></span>
					{/snippet}
				</DayNav>
			</div>

			<div
				class="col-start-2 row-start-2 flex min-w-0 items-center justify-end gap-2 min-[1150px]:col-start-3 min-[1150px]:row-start-1"
			>
				<span
					class="hidden text-xs font-semibold uppercase tracking-wide text-slate-400 sm:inline"
					aria-hidden="true">Day Dashboard</span
				>
				<a
					href={dayViewHref}
					class="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-700 transition-all hover:bg-slate-50 active:scale-[0.97] sm:px-3"
					aria-label="Open day view for {dateLabel}"
				>
					Open Day View
				</a>
			</div>
		</header>

		<div class="p-3 sm:p-4">
			{#await data.data}
				<div class="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-stretch" aria-hidden="true">
					<div class="grid grid-cols-1 items-start gap-4 md:grid-cols-2 lg:contents">
						{#each Array(3) as _, index (index)}
							<div class="h-44 animate-pulse rounded-2xl bg-slate-100"></div>
						{/each}
					</div>
					<div class="grid grid-cols-1 items-start gap-4 lg:contents">
						{#each Array(3) as _, index (index)}
							<div class="h-56 animate-pulse rounded-2xl bg-slate-100"></div>
						{/each}
					</div>
				</div>
			{:then loaded}
				<DashboardBand
					data={loaded}
					warnings={[...data.loadWarnings, ...loaded.warnings]}
					modules={data.modules}
					{dateLabel}
					dayDate={dayKey}
					isToday={data.isToday}
					meId={data.meId}
					familyId={data.familyId}
					taskCategories={data.taskCategories}
					state={pageState}
					{now}
					onEventClick={(event) => (selectedEvent = event)}
				/>
			{:catch}
				<div
					class="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
					role="alert"
				>
					Couldn't load the dashboard.
					<button type="button" onclick={() => void refresh()} class="font-semibold underline">
						Retry
					</button>
				</div>
			{/await}
		</div>
	</div>
</div>

{#if selectedEvent}
	{#key selectedEvent.id}
		{#await import('./DashboardEventSheet.svelte')}
			<!-- The sheet is fixed-position: nothing to reserve, so the band cannot shift. -->
		{:then { default: Sheet }}
			<Sheet
				event={selectedEvent}
				{roster}
				meId={data.meId}
				{now}
				{toasts}
				{refresh}
				onclose={() => (selectedEvent = null)}
			/>
		{/await}
	{/key}
{/if}

<Toaster items={toasts.items} ondismiss={toasts.dismiss} />
