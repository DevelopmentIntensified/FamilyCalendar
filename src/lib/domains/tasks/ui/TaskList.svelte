<!--
	The task list in prototype A's layout (#344): the Top 3 strip ("what matters
	most right now"), then Today / Upcoming / Later columns (one stack on a
	phone, three side by side from `lg`), each with its "N open" count and its
	own empty state. Inactive Tasks (#345) sink into their own group below; the
	select mode's bulk bar (#346) docks at the bottom; "completed this week" and
	"Clear completed" close the list.

	Behaviour is the state class's (`TasksPageState`); this file is layout.
-->
<script lang="ts">
	import ConfirmAction from '$lib/kernel/ui/ConfirmAction.svelte';
	import type { TasksPageState } from '../tasks.page.state.svelte';
	import type { TaskPageRow } from '../tasks.contract';
	import { taskWhoOf, type TaskPerson } from '../tasks.overview.rules';
	import TaskBulkBar from './TaskBulkBar.svelte';
	import TaskRow from './TaskRow.svelte';

	interface Props {
		state: TasksPageState;
		currentUserId: string | undefined;
		people: readonly TaskPerson[];
		categories: readonly string[];
	}

	let { state: page, currentUserId, people, categories }: Props = $props();

	let inactiveOpen = $state(false);
	const timeLabel = $derived(page.timeFilterLabel(page.timeFilter).toLowerCase());
	const showTop = $derived(page.timeFilter !== 'done' && page.matched.length > 0);
</script>

{#snippet emptyState(title: string, hint: string, reset: boolean)}
	<div
		class="flex flex-col items-center gap-1 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center"
	>
		<span class="text-2xl" aria-hidden="true">👪</span>
		<p class="text-sm font-semibold text-slate-700">{title}</p>
		<p class="text-xs text-slate-500">{hint}</p>
		{#if reset}
			<button
				type="button"
				onclick={() => page.resetFilters()}
				class="mt-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-primary-700 shadow-sm ring-1 ring-slate-200 hover:bg-primary-50"
			>
				Reset filters
			</button>
		{/if}
	</div>
{/snippet}

{#snippet row(task: TaskPageRow)}
	{@const checkOff = !!task.completedAt && !!task.recurrenceFrequency}
	<TaskRow
		{task}
		who={taskWhoOf(task, people, currentUserId)}
		{currentUserId}
		{checkOff}
		busy={page.busyId === task.id}
		focusBusy={page.focusBusyId === task.id}
		celebrating={page.celebratingId === task.id}
		selecting={page.selecting}
		selected={page.selectedIds.includes(task.id)}
		onToggle={() => page.toggle(task.id)}
		onFocus={() => page.toggleFocus(task)}
		onFocusDesktop={() => page.focusOnDesktop(task)}
		onEdit={checkOff ? undefined : () => page.openEditor(task)}
		onAccept={() => page.respond(task, true)}
		onDecline={() => page.respond(task, false)}
		onSkip={() => page.skip(task.id)}
		onInactive={(inactive) => page.setInactive(task.id, inactive)}
		onDelete={checkOff ? undefined : () => page.remove(task.id)}
		onSelect={checkOff ? undefined : () => page.toggleSelected(task.id)}
	/>
{/snippet}

<div class="mt-4 flex items-center justify-between gap-2">
	<p data-testid="task-filter-count" aria-live="polite" class="text-xs tabular-nums text-slate-500">
		{page.queryActive
			? `${page.matched.length} of ${page.openTasks.length + page.completedTasks.length} match “${page.searchQuery.trim()}”`
			: `${page.matched.length} ${page.matched.length === 1 ? 'task' : 'tasks'}`}
	</p>
	{#if page.matched.length > 0}
		<button
			type="button"
			onclick={() => (page.selecting ? page.exitSelect() : page.enterSelect())}
			aria-pressed={page.selecting}
			class="min-h-8 rounded-full border px-3 text-xs font-semibold transition-colors {page.selecting
				? 'border-primary bg-primary text-white'
				: 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'}"
		>
			{page.selecting ? 'Done selecting' : 'Select'}
		</button>
	{/if}
</div>

{#if page.matched.length === 0}
	<div class="mt-3">
		{#if page.anyFilterActive}
			{@render emptyState(
				'Nothing to do',
				'No tasks match these filters. Add one above or reset.',
				true
			)}
		{:else}
			{@render emptyState('No tasks yet', 'Add your first task above.', false)}
		{/if}
	</div>
{:else}
	{#if showTop}
		<section class="mt-3" aria-labelledby="top3-h">
			<h2 id="top3-h" class="mb-2 text-sm font-bold text-slate-900">
				Top 3 <span class="font-normal text-slate-500">· what matters most right now</span>
			</h2>
			{#if page.topThree.length === 0}
				{@render emptyState('All clear', 'Nothing urgent. Enjoy the calm.', page.anyFilterActive)}
			{:else}
				<ol class="grid gap-2 sm:grid-cols-3" data-testid="top-three">
					{#each page.topThree as task, i (task.id)}
						<li class="min-w-0">
							<TaskRow
								{task}
								look="card"
								who={taskWhoOf(task, people, currentUserId)}
								{currentUserId}
								busy={page.busyId === task.id}
								onToggle={() => page.toggle(task.id)}
								onEdit={() => page.openEditor(task)}
							>
								<span
									class="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-white"
									aria-hidden="true">{i + 1}</span
								>
							</TaskRow>
						</li>
					{/each}
				</ol>
			{/if}
		</section>
	{/if}

	{#if page.rows.length === 0}
		<p
			class="mt-4 rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500"
		>
			Nothing {timeLabel} right now.
			<button
				type="button"
				onclick={() => page.setTimeFilter('all')}
				class="font-semibold text-primary-600 hover:underline"
				>Show all {page.matched.length}</button
			>
		</p>
	{:else}
		<div class="mt-4 grid items-start gap-4 lg:grid-cols-3" data-testid="task-columns">
			{#each page.columns as column (column.key)}
				<section
					class="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
					aria-labelledby="col-{column.key}"
					data-testid="column-{column.key}"
				>
					<div class="mb-2 flex items-baseline justify-between gap-2">
						<h2 id="col-{column.key}" class="text-sm font-bold text-slate-900">{column.title}</h2>
						<span class="text-xs text-slate-500">{column.open} open</span>
					</div>
					<p class="-mt-1.5 mb-2 text-xs text-slate-500">{column.hint}</p>
					{#if column.items.length === 0}
						{@render emptyState('Nothing here', 'No tasks match this view.', page.anyFilterActive)}
					{:else}
						<ul class="space-y-1.5">
							{#each column.items as task (task.id + (task.completedAt ?? ''))}
								<li>{@render row(task)}</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/each}
		</div>

		{#if page.inactiveRows.length > 0}
			<section class="mt-4" aria-labelledby="inactive-h" data-testid="inactive-group">
				<h2 id="inactive-h" class="mb-1 px-1">
					<button
						type="button"
						onclick={() => (inactiveOpen = !inactiveOpen)}
						aria-expanded={inactiveOpen}
						class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500"
					>
						<span aria-hidden="true">{inactiveOpen ? '▾' : '▸'}</span> Inactive
						<span class="font-medium text-slate-400">{page.inactiveRows.length}</span>
					</button>
				</h2>
				{#if inactiveOpen}
					<ul class="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
						{#each page.inactiveRows as task (task.id)}
							<li>{@render row(task)}</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}
	{/if}
{/if}

{#if page.openTasks.length === 0 && page.completedTasks.length > 0 && !page.anyFilterActive}
	<div class="mt-4 rounded-xl border border-dashed border-slate-200 py-6 text-center">
		<p class="text-sm font-medium text-emerald-600">All caught up 🎉</p>
		<p class="text-sm text-slate-500">Nothing open right now</p>
	</div>
{/if}

{#if page.filteredDone.length > 0 || page.completedThisWeek > 0}
	<div class="mt-4 flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
		{#if page.completedThisWeek > 0}
			<button
				type="button"
				onclick={() => page.setTimeFilter('done')}
				class="mr-auto text-xs text-emerald-600 hover:underline"
				>· {page.completedThisWeek} completed this week</button
			>
		{/if}
		{#if page.filteredDone.length > 0}
			<ConfirmAction
				label="Clear completed"
				ask="Delete all completed?"
				confirmLabel="Yes, delete"
				cancelLabel="No"
				pendingLabel="Deleting…"
				variant="text"
				testid="clear-completed"
				onconfirm={() => page.clearCompleted()}
			/>
		{/if}
	</div>
{/if}

{#if page.selecting}
	<TaskBulkBar state={page} {people} {categories} />
{/if}
