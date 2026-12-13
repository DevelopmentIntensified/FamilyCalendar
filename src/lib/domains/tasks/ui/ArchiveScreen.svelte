<!--
	The `/calendar/archive` page body: the retention gate stated as a gate and
	drawn as a three-band track, the month-grouped Event rows, and the approved
	prototype's three argument cards down a side rail.

	Presentation only: the month grouping and the retention scale are
	`tasks.archive.rules.ts`, and the load already composed the plan gate, the
	family count and the rows. Legacy reference:
	`(calendar)/calendar/archive/+page.svelte` (094).

	Doc: ../README.md#public-interface
-->
<script lang="ts">
	import Breadcrumbs from '$lib/kernel/ui/Breadcrumbs.svelte';
	import type { TaskArchivePage } from '../tasks.contract';
	import {
		ARCHIVE_CARD_PADDING,
		taskArchiveDayLabel,
		taskArchiveMonths,
		taskRetentionScale,
		taskRetentionSummary
	} from '../tasks.archive.rules';

	interface Props {
		data: TaskArchivePage;
	}

	let { data }: Props = $props();

	const months = $derived(taskArchiveMonths(data.events ?? []));
	const retention = $derived(
		taskRetentionSummary({
			retentionViewDays: data.retentionDays,
			archivedRetentionDays: data.archivedRetentionDays
		})
	);
	const scale = $derived(taskRetentionScale(retention));
</script>

<svelte:head>
	<title>Archive - Family Planz</title>
</svelte:head>

<div class="min-h-screen bg-slate-50 px-4 py-8 pt-20">
	<div class="mx-auto max-w-6xl">
		<Breadcrumbs crumbs={[{ label: 'Calendar', href: '/calendar' }, { label: 'Archive' }]} />
		<h1 class="mt-2 text-2xl font-bold text-slate-900">Archive</h1>

		<!-- 094 rerun: the approved page is two columns at desktop width — the
		     gate and the list on the left, the three argument cards down a 19rem
		     side rail. `minmax(0,1fr)` on the list track, not a bare 1fr: a bare
		     track lets a grid item keep its min-content width. -->
		<div
			data-testid="archive-layout"
			class="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]"
		>
			<div class="min-w-0 space-y-4">
				<!-- ── the gate, shown as a gate ───────────────────────────────── -->
				<section
					data-testid="retention-gate"
					class="rounded-xl border border-dashed border-slate-300 bg-white p-6 shadow-sm"
				>
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div>
							<p class="text-[10px] font-bold uppercase tracking-widest text-slate-500">
								On the {data.planName ?? 'Free'} plan
							</p>
							<p class="mt-1 text-xl font-extrabold text-slate-900">
								You can look back {scale.viewable} days
							</p>
							<p class="mt-1 text-sm text-slate-500">
								and events stay in the archive for {scale.deletedAfter} days
							</p>
						</div>
						<span
							data-testid="retention-family-pill"
							class="bg-mint-100 text-mint-800 shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold"
						>
							{data.familyCount ?? 0}
							{data.familyCount === 1 ? 'family' : 'families'}
						</span>
					</div>

					{#if scale.total > 0}
						<div class="mt-4 flex h-2 overflow-hidden rounded-full bg-slate-200">
							<i
								class="block bg-primary-500"
								style="width:{scale.viewablePct}%"
								data-testid="retention-track-fill"
							></i>
							<i class="block bg-slate-300" style="width:{100 - scale.viewablePct}%"></i>
						</div>
						<div class="mt-2 flex flex-col gap-1.5" data-testid="retention-scale">
							<div class="flex items-center gap-2 text-xs text-slate-600">
								<span class="h-2.5 w-2.5 shrink-0 rounded-full bg-primary-500"></span>
								Viewable now
								<b class="ml-auto tabular-nums text-slate-800">{scale.viewable} days</b>
							</div>
							<div class="flex items-center gap-2 text-xs text-slate-600">
								<span class="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-300"></span>
								Kept, not viewable
								<b class="ml-auto tabular-nums text-slate-800">
									{scale.kept > 0 ? `next ${scale.kept}` : 'none'}
								</b>
							</div>
							<div class="flex items-center gap-2 text-xs text-slate-600">
								<span class="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-100"></span>
								Deleted
								<b class="ml-auto tabular-nums text-slate-800">
									after {scale.deletedAfter} days
								</b>
							</div>
						</div>
					{/if}

					<p class="mt-3.5 text-xs leading-relaxed text-slate-500">
						How far back you can look depends on your plan. Upgrade any time to see older events.
					</p>
				</section>

				{#if !data.archiveAllowed}
					<div class="rounded-lg border border-amber-200 bg-amber-50 p-4">
						<p class="text-sm text-amber-800">
							{data.reason || 'Archive view not available on your plan.'}
						</p>
						<a
							href="/pricing"
							class="mt-3 inline-flex rounded-full bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700"
						>
							Upgrade to View Archive
						</a>
					</div>
				{:else if months.length === 0}
					<p
						class="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm"
					>
						No archived events found.
					</p>
				{:else}
					<!-- 094: one card per month, the events as flat rows inside it. The
					     month card owns the padding and the rows sit in its own content
					     box, so a row is never a second card hanging off the first.
					     e2e/calendar/ArchivePage.test.ts measures the padding. -->
					{#each months as month (month.key)}
						<section
							data-testid="archive-month"
							class="rounded-xl border border-slate-200 bg-white shadow-sm {ARCHIVE_CARD_PADDING}"
						>
							<h2
								class="flex items-baseline justify-between gap-3 text-sm font-semibold text-slate-900"
							>
								{month.label}
								<span class="text-xs font-normal text-slate-500">
									{month.events.length}
									{month.events.length === 1 ? 'event' : 'events'}
								</span>
							</h2>
							<ul>
								{#each month.events as event (event.id)}
									<li class="border-b border-slate-100 last:border-b-0">
										<a
											data-testid="archive-event"
											href="/calendar/event/{event.id}"
											class="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 no-underline"
										>
											<span
												data-testid="archive-event-part"
												class="w-[5.5rem] shrink-0 text-xs font-bold tabular-nums text-slate-500"
											>
												{taskArchiveDayLabel(event.start)}
											</span>
											<span
												data-testid="archive-event-part"
												class="min-w-0 flex-1 text-[0.9375rem] font-semibold text-slate-800"
											>
												{event.title}
											</span>
											{#if event.calendar}
												<span
													data-testid="archive-calendar"
													class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600"
												>
													{event.calendar}
												</span>
											{/if}
											{#if event.location}
												<span
													data-testid="archive-event-part"
													class="min-w-0 truncate text-xs text-slate-500 max-[419px]:w-full"
												>
													{event.location}
												</span>
											{/if}
										</a>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				{/if}
			</div>

			<!-- ── the side card beside the list ──── -->
			<aside data-testid="archive-side" class="min-w-0 space-y-4">
				<section
					class="rounded-xl border border-transparent bg-gradient-to-br from-sky-50 to-white p-5 shadow-sm"
				>
					<h2 class="text-sm font-semibold text-slate-900">About the archive</h2>
					<p class="mt-2 text-xs leading-relaxed text-slate-500">
						Events whose time has passed, newest first — a look back at what your family has been up
						to.
					</p>
					<p class="mt-2 text-xs leading-relaxed text-slate-500">
						Repeating events show at their usual time here, even if one date was moved or cancelled.
					</p>
					<div class="mt-3">
						<a
							href="/calendar"
							class="inline-flex rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
						>
							Back to calendar
						</a>
					</div>
				</section>
			</aside>
		</div>
	</div>
</div>
