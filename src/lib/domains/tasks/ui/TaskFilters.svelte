<!--
	The tasks toolbar after the owner's tidy-up (was prototype C's four chip
	strips, #344/#348):

	1. ONE control row: the people menu ("👪 Anyone ▾") on the left, then
	   "Select" (#346) and "Filters · N" on the right.
	2. ONE status row: All / Overdue / Today / Up next / Done with counts (the
	   primary filter; Done lives here only — #332). Scrolls sideways on a phone.
	3. The Filters panel (a bottom sheet on a phone, a dialog from `sm`) holds
	   search, #tag, category, due (minus Overdue/Today — the status row has
	   them), scope and sort. Focus is trapped inside and returns to "Filters".
	4. While a panel filter is on, one line of removable summary chips
	   ("School ×", "This week ×", "Reset") sits under the status row.

	Behaviour is `TasksPageState`'s; this file is layout and copy.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import Sheet from '$lib/kernel/ui/Sheet.svelte';
	import type { TasksPageState } from '../tasks.page.state.svelte';
	import {
		TASK_CHIPS,
		TASK_SORT_KEYS,
		TASK_TIME_FILTERS,
		type TaskSortKey
	} from '../tasks.list.rules';
	import { TASK_PANEL_DUE_FILTERS, type TaskPerson } from '../tasks.overview.rules';
	import TaskPeopleMenu from './TaskPeopleMenu.svelte';

	interface Props {
		state: TasksPageState;
		people: readonly TaskPerson[];
		categories: readonly string[];
	}

	let { state: page, people, categories }: Props = $props();

	let panelOpen = $state(false);
	let filtersButton: HTMLButtonElement | undefined = $state();

	// Every close path hands focus back to "Filters" (Safari never focused it on tap).
	async function closePanel() {
		panelOpen = false;
		await tick();
		filtersButton?.focus();
	}
	const activeCount = $derived(page.filterSummary.length);

	// 44 px hit area on 36 px chips: the ::after box extends the target.
	const hit = "relative after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']";
	const pill = (on: boolean) =>
		`${hit} inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
			on
				? 'border-primary bg-primary text-white'
				: 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-100'
		}`;
	const option = (on: boolean) =>
		`min-h-11 rounded-xl px-3 text-sm font-medium transition-colors ${
			on ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
		}`;
	const control =
		'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors';
</script>

<section class="mt-3 space-y-2" aria-label="Task filters">
	<div class="flex items-center gap-2" data-testid="task-control-row">
		<TaskPeopleMenu
			view={page.view}
			member={page.member}
			{people}
			onView={(view) => page.setView(view)}
			onMember={(member) => page.setMember(member)}
		/>
		<span class="flex-1"></span>
		{#if page.matched.length > 0 || page.selecting}
			<button
				type="button"
				onclick={() => (page.selecting ? page.exitSelect() : page.enterSelect())}
				aria-pressed={page.selecting}
				class="{control} {page.selecting
					? 'border-primary bg-primary text-white'
					: 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'}"
			>
				{page.selecting ? 'Done selecting' : 'Select'}
			</button>
		{/if}
		<button
			bind:this={filtersButton}
			type="button"
			onclick={() => (panelOpen = true)}
			aria-haspopup="dialog"
			aria-expanded={panelOpen}
			class="{control} {activeCount > 0
				? 'border-primary-300 bg-primary-50 text-primary-700'
				: 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'}"
		>
			<svg
				class="h-4 w-4"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				aria-hidden="true"
			>
				<path stroke-linecap="round" stroke-linejoin="round" d="M3 5h18M6 12h12M10 19h4" />
			</svg>
			<span>Filters</span>{#if activeCount > 0}<span aria-hidden="true">·</span><span
					class="rounded-full bg-primary px-1.5 text-xs font-bold text-white"
					>{activeCount}<span class="sr-only"> active</span></span
				>{/if}
		</button>
	</div>

	<div
		class="-mx-3 flex gap-1.5 overflow-x-auto px-3 py-1 sm:mx-0 sm:flex-wrap sm:px-0"
		role="group"
		aria-label="Filter tasks by time"
	>
		{#each TASK_TIME_FILTERS as filter (filter.value)}
			{@const n = page.counts[filter.value]}
			{@const on = page.timeFilter === filter.value}
			<button
				type="button"
				onclick={() => page.setTimeFilter(filter.value)}
				aria-pressed={on}
				class={on
					? pill(true)
					: filter.value === 'overdue' && n > 0
						? `${hit} inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 text-xs font-medium text-red-700 hover:bg-red-100`
						: pill(false)}
			>
				{filter.label} <span class="font-bold tabular-nums">{n}</span>
			</button>
		{/each}
	</div>

	{#if page.filterSummary.length > 0}
		<div
			class="-mx-3 flex items-center gap-1.5 overflow-x-auto px-3 py-1 sm:mx-0 sm:px-0"
			data-testid="filter-summary"
			role="group"
			aria-label="Active filters"
		>
			{#each page.filterSummary as chip (chip.key)}
				<button
					type="button"
					onclick={() => page.clearFilter(chip.key)}
					aria-label="Remove filter: {chip.label}"
					class="{hit} inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-primary-50 px-2.5 text-xs font-medium text-primary-700 ring-1 ring-primary-200 hover:bg-primary-100"
				>
					<span class="max-w-40 truncate">{chip.label}</span><span aria-hidden="true">×</span>
				</button>
			{/each}
			<button
				type="button"
				onclick={() => page.resetFilters()}
				aria-label="Reset filters"
				class="{hit} min-h-8 shrink-0 px-1.5 text-xs font-semibold text-primary-700 hover:underline"
				>Reset</button
			>
		</div>
	{/if}
</section>

<Sheet
	open={panelOpen}
	onclose={closePanel}
	title="Filters"
	variant="bottom"
	testid="task-filters-sheet"
	closeLabel="Close filters"
>
	<div class="space-y-4 px-4 py-4 sm:px-6">
		<label class="relative block min-w-0">
			<span class="sr-only">Search tasks</span>
			<svg
				class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
				fill="none"
				viewBox="0 0 24 24"
				stroke="currentColor"
				stroke-width="2"
				aria-hidden="true"
			>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"
				/>
			</svg>
			<input
				type="search"
				value={page.searchQuery}
				oninput={(event) => page.setSearchQuery(event.currentTarget.value)}
				placeholder="Search…"
				aria-label="Search tasks"
				class="h-11 w-full rounded-full border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none"
			/>
		</label>
		<label class="relative block min-w-0">
			<span
				class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500"
				aria-hidden="true">#</span
			>
			<input
				type="text"
				value={page.tagFilter}
				oninput={(event) => page.setTagFilter(event.currentTarget.value)}
				placeholder="Filter by #tag…"
				aria-label="Filter tasks by tag"
				title="Prefix match: typing “gro” matches #groceries"
				class="h-11 w-full rounded-full border border-slate-200 bg-white pl-8 pr-11 text-sm text-slate-700 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none"
			/>
			{#if page.tagFilter}
				<button
					type="button"
					onclick={() => page.setTagFilter('')}
					class="absolute right-0.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
					aria-label="Clear tag filter">✕</button
				>
			{/if}
		</label>

		{#if categories.length > 0}
			<fieldset>
				<legend class="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
					Category
				</legend>
				<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
					<button
						type="button"
						onclick={() => page.setCategoryFilter('all')}
						aria-pressed={page.categoryFilter === 'all'}
						class={option(page.categoryFilter === 'all')}>All</button
					>
					{#each categories as name (name)}
						<button
							type="button"
							onclick={() => page.setCategoryFilter(page.categoryFilter === name ? 'all' : name)}
							aria-pressed={page.categoryFilter === name}
							class={option(page.categoryFilter === name)}>{name}</button
						>
					{/each}
					<button
						type="button"
						onclick={() => page.setCategoryFilter(page.categoryFilter === '' ? 'all' : '')}
						aria-pressed={page.categoryFilter === ''}
						class={option(page.categoryFilter === '')}>Uncategorized</button
					>
				</div>
			</fieldset>
		{/if}

		<fieldset>
			<legend class="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">Due</legend>
			<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by due date">
				{#each TASK_PANEL_DUE_FILTERS as filter (filter.value)}
					<button
						type="button"
						onclick={() =>
							page.setDueFilter(
								page.dueFilter === filter.value && filter.value !== 'any' ? 'any' : filter.value
							)}
						aria-pressed={page.dueFilter === filter.value}
						class={option(page.dueFilter === filter.value)}>{filter.label}</button
					>
				{/each}
			</div>
		</fieldset>

		<fieldset>
			<legend class="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">Scope</legend>
			<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter tasks by scope">
				{#each TASK_CHIPS as chip (chip.value)}
					<button
						type="button"
						onclick={() => page.setChip(chip.value)}
						aria-pressed={page.chip === chip.value}
						class={option(page.chip === chip.value)}>{chip.label}</button
					>
				{/each}
			</div>
		</fieldset>

		<label class="flex items-center gap-2 text-sm text-slate-600">
			Sort
			<select
				value={page.sortBy}
				onchange={(event) => page.setSortBy(event.currentTarget.value as TaskSortKey)}
				aria-label="Sort tasks"
				class="h-11 flex-1 rounded-full border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-primary-500 focus:outline-none"
			>
				{#each TASK_SORT_KEYS as key (key.value)}
					<option value={key.value}>{key.label}</option>
				{/each}
			</select>
		</label>
	</div>

	{#snippet footer()}
		<div class="flex items-center gap-2 border-t border-slate-200 px-4 py-3 sm:px-6">
			{#if activeCount > 0}
				<button
					type="button"
					onclick={() => page.resetFilters()}
					class="min-h-11 rounded-full px-3 text-sm font-semibold text-primary-700 hover:bg-primary-50"
					>Reset filters</button
				>
			{/if}
			<button
				type="button"
				onclick={closePanel}
				class="ml-auto min-h-11 rounded-full bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-600"
			>
				Show {page.matched.length}
				{page.matched.length === 1 ? 'task' : 'tasks'}
			</button>
		</div>
	{/snippet}
</Sheet>
