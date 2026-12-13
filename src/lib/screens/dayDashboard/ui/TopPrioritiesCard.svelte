<!--
	Top-3 Priorities: the ranked rows in two labelled groups (One-off, then
	Recurring) with continuous numbering, the complete circle, the assignee and
	scope pills, the category, the due pill and the three priority buttons.

	Writes go through the screen's state class; this file is layout and copy.
	Legacy reference: `components/dashboard/TopPrioritiesCard.svelte` (203).
-->
<script lang="ts">
	import DashboardEmptyState from './DashboardEmptyState.svelte';
	import { splitTasksByRecurrence, taskPriorityLabel } from '$lib/domains/tasks';
	import type { DashboardUserTaskRow } from '../dayDashboard.contract';
	import {
		DASHBOARD_PRIORITY_ORDER,
		dashboardDueTone,
		dashboardPriorityTone
	} from '../dayDashboard.cards.rules';
	import type { DayDashboardState } from '../dayDashboard.state.svelte';

	interface Props {
		tasks: readonly DashboardUserTaskRow[];
		meId: string;
		state: DayDashboardState;
		now: Date;
	}

	let { tasks, meId, state, now }: Props = $props();

	const split = $derived(splitTasksByRecurrence(tasks));
	const groups = $derived([
		{ id: 'one-off', label: 'One-off', list: split.oneOff, start: 0 },
		{
			id: 'recurring',
			label: 'Recurring',
			list: split.recurring,
			start: split.oneOff.length
		}
	]);

	function memberName(task: DashboardUserTaskRow): string {
		if (task.assignedTo === meId) return 'You';
		const name = `${task.assigneeFirstName ?? ''} ${task.assigneeLastName ?? ''}`.trim();
		return name || 'Unassigned';
	}

	function assigneeBadge(task: DashboardUserTaskRow): string {
		if (!task.assignedTo || task.assignedTo === meId) return '';
		return `${task.assigneeFirstName ?? ''} ${task.assigneeLastName ?? ''}`.trim();
	}

	function dueLabel(due: string | null): string {
		if (!due) return '';
		const at = new Date(due);
		return Number.isNaN(at.getTime())
			? ''
			: at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	}
</script>

<div class="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
	<h2 class="mb-3 flex items-center justify-between text-sm font-semibold text-slate-900">
		Top-3 Priorities
		{#if tasks.length === 0}
			<span class="text-xs font-normal text-slate-500">All clear</span>
		{/if}
	</h2>

	{#if tasks.length === 0}
		<DashboardEmptyState
			icon="star"
			title="All clear — nothing needs you right now."
			hint="Your most pressing open tasks will show up here."
			href="/calendar/tasks"
			linkLabel="View all tasks →"
		/>
	{:else}
		{#snippet ranked(task: DashboardUserTaskRow, displayNumber: number)}
			<li class="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/50 px-2.5 py-2 sm:flex-wrap sm:gap-3 sm:px-3 sm:py-3">
				<span class="hidden w-4 shrink-0 select-none text-center text-xs font-bold text-slate-300 sm:inline">
					{displayNumber}
				</span>
				<button
					type="button"
					onclick={() => void state.toggleTask(task)}
					disabled={state.busyTaskId === task.id}
					class="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-slate-300 transition-colors enabled:hover:border-primary-500 disabled:opacity-40"
					title="Mark done"
					aria-label="Mark done: {task.title}"
					><span class="absolute -inset-2" aria-hidden="true"></span></button
				>
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-medium text-slate-900">{task.title}</p>
					{#if assigneeBadge(task)}
						<span
							class="mt-0.5 inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700"
							title="Assigned to {assigneeBadge(task)}"
						>
							→ {assigneeBadge(task)}
						</span>
					{/if}
					<div class="mt-0.5 flex flex-wrap items-center gap-1">
						{#if !assigneeBadge(task)}
							<span class="mr-0.5 text-[11px] text-slate-500">{memberName(task)}</span>
						{/if}
						{#if task.familyId}
							<span
								class="inline-flex items-center rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700"
								title="Family task"
							>
								Family
							</span>
						{:else}
							<span
								class="inline-flex items-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500"
								title={task.visibility === 'private'
									? 'Private — only you and the assignee'
									: 'Public — family can see it (read-only)'}
							>
								{task.visibility === 'private' ? 'Private' : 'Public'}
							</span>
						{/if}
						{#if task.category?.trim()}
							<span
								data-testid="category-chip"
								title="Category: {task.category.trim()}"
								class="inline-flex max-w-[10rem] shrink-0 items-center truncate rounded-full bg-teal-100 px-1.5 py-0.5 text-[10px] font-medium text-teal-800"
								>{task.category.trim()}</span
							>
						{/if}
					</div>
				</div>
				{#if task.dueDate}
					<span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium {dashboardDueTone(task.dueDate, now)}">
						{dueLabel(task.dueDate)}
					</span>
				{/if}
				<!-- Phones: the three-way control is hidden (set priority in Tasks); the
				     row stays one line. -->
				<div class="hidden shrink-0 flex-wrap items-center gap-0.5 sm:flex" title="Priority">
					{#each DASHBOARD_PRIORITY_ORDER as priority (priority)}
						<button
							type="button"
							onclick={() => void state.setPriority(task, priority)}
							disabled={state.busyTaskId === task.id || task.priority === priority}
							class="min-h-11 rounded-md px-2.5 text-[11px] font-semibold transition-colors {task.priority ===
							priority
								? dashboardPriorityTone(priority)
								: 'text-slate-300 hover:bg-slate-100 hover:text-slate-500'}"
							aria-label="Set priority {taskPriorityLabel(priority)}"
							title="{taskPriorityLabel(priority)} priority"
						>
							{taskPriorityLabel(priority)}
						</button>
					{/each}
				</div>
			</li>
		{/snippet}

		{#each groups as group (group.id)}
			{#if group.list.length > 0}
				<div class="mb-3 last:mb-0" data-testid="top3-{group.id}">
					<h3
						class="mb-1.5 flex items-baseline gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"
					>
						{group.label}
						<span data-testid="top3-count" class="tabular-nums">({group.list.length})</span>
					</h3>
					<ol class="space-y-2" start={group.start + 1}>
						{#each group.list as task, index (task.id)}
							{@render ranked(task, group.start + index + 1)}
						{/each}
					</ol>
				</div>
			{/if}
		{/each}
		<div class="mt-3 text-right">
			<a
				href="/calendar/tasks"
				class="text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline"
			>
				View all tasks →
			</a>
		</div>
	{/if}
</div>
