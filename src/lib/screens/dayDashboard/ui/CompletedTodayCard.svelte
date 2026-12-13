<!--
	Completed Today / Completed this day: the win count and one line per win
	with its completion time. The empty copy differs for today and a past day.

	Legacy reference: `components/dashboard/CompletedTodayCard.svelte`.
-->
<script lang="ts">
	import DashboardEmptyState from './DashboardEmptyState.svelte';
	import type { DashboardCompletedRow } from '../dayDashboard.contract';

	interface Props {
		tasks: readonly DashboardCompletedRow[];
		isToday: boolean;
	}

	let { tasks, isToday }: Props = $props();

	function timeLabel(iso: string | null): string {
		if (!iso) return '';
		const at = new Date(iso);
		if (Number.isNaN(at.getTime())) return '';
		return at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
	}
</script>

<section
	class="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-3 sm:p-4"
	aria-label={isToday ? 'Completed today' : 'Completed this day'}
>
	<h2 class="mb-3 text-sm font-semibold text-slate-900">
		{isToday ? 'Completed today' : 'Completed this day'}
	</h2>
	{#if tasks.length === 0}
		<DashboardEmptyState
			icon="check"
			title={isToday
				? 'Nothing checked off yet — your wins will land here.'
				: 'Nothing was completed this day.'}
			hint={isToday ? 'Tick off a priority or a board task to start the count.' : null}
		/>
	{:else}
		<p class="-mt-2 text-2xl font-bold text-emerald-600">
			{tasks.length}
			<span class="text-sm font-medium text-slate-500">{tasks.length === 1 ? 'win' : 'wins'}</span>
		</p>
		<ul class="mt-2 divide-y divide-slate-100">
			{#each tasks as task (task.id)}
				<li class="flex items-center gap-2 py-1.5 text-sm text-slate-700">
					<span
						class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"
						aria-hidden="true"
					>
						<svg class="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="4">
							<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
						</svg>
					</span>
					<span class="min-w-0 flex-1 truncate">{task.title}</span>
					{#if timeLabel(task.completedAt)}
						<span class="shrink-0 text-xs text-slate-500">{timeLabel(task.completedAt)}</span>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>
