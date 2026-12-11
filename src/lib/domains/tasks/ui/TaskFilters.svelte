<!--
	Prototype C's filter section (#344): the people chips (👪 Anyone, You · Mine,
	Created by me, then each family member), the status chips with their counts
	(Done lives here only — #332), the category chips (#348) and the due chips
	(#348). The real list's other axes — search, #tag, sort and scope — sit
	behind C's "Filters" chip, with a count of what is on; the summary line
	under the chips replaces C's swipe tip and carries "Reset filters".

	Behaviour is `TasksPageState`'s; this file is layout and copy.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { TasksPageState } from '../tasks.page.state.svelte';
	import {
		TASK_CHIPS,
		TASK_SORT_KEYS,
		TASK_TIME_FILTERS,
		type TaskSortKey
	} from '../tasks.list.rules';
	import { TASK_DUE_FILTERS, type TaskPerson } from '../tasks.overview.rules';

	interface Props {
		state: TasksPageState;
		people: readonly TaskPerson[];
		categories: readonly string[];
	}

	let { state: page, people, categories }: Props = $props();

	const moreCount = $derived(
		(page.queryActive ? 1 : 0) +
			(page.tagFilterActive ? 1 : 0) +
			(page.chipActive ? 1 : 0) +
			(page.sortBy !== 'urgency' ? 1 : 0)
	);
	// A persisted #tag filter opens the panel, so a narrowed list is never a mystery.
	let moreOpen = $state(untrack(() => page.tagFilterActive));

	const pill = (on: boolean) =>
		`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors ${
			on
				? 'border-primary bg-primary text-white'
				: 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-100'
		}`;
	const tab = (on: boolean) =>
		`min-h-8 rounded-md px-2.5 text-xs font-medium ${
			on ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
		}`;
	const others = $derived(people.filter((person) => !person.me));
	const me = $derived(people.find((person) => person.me));
</script>

<section class="mt-3 space-y-2" aria-label="Filters">
	<div
		class="flex flex-wrap items-center gap-1.5"
		role="group"
		aria-label="Filter by family member"
	>
		<button
			type="button"
			onclick={() => page.setView('any')}
			aria-pressed={page.view === 'any' && page.member === null}
			class={pill(page.view === 'any' && page.member === null)}
		>
			<span aria-hidden="true">👪</span>Anyone
		</button>
		<button
			type="button"
			onclick={() => page.setView('mine')}
			aria-pressed={page.view === 'mine'}
			class={pill(page.view === 'mine')}
			title="Assigned to me"
		>
			{#if me}<span
					class="inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold {me.tone}"
					aria-hidden="true">{me.initial}</span
				>{/if}Mine
		</button>
		<button
			type="button"
			onclick={() => page.setView('created')}
			aria-pressed={page.view === 'created'}
			class={pill(page.view === 'created')}
		>
			Created by me
		</button>
		{#each others as person (person.id)}
			<button
				type="button"
				onclick={() => page.setMember(page.member === person.id ? null : person.id)}
				aria-pressed={page.member === person.id}
				class={pill(page.member === person.id)}
				title="Assigned to {person.name}"
			>
				<span
					class="inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold {person.tone}"
					aria-hidden="true">{person.initial}</span
				>{person.name}
			</button>
		{/each}
		<button
			type="button"
			onclick={() => (moreOpen = !moreOpen)}
			aria-expanded={moreOpen}
			aria-controls="task-more-filters"
			class="ml-auto {pill(moreOpen)}"
		>
			<svg
				class="h-3.5 w-3.5"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				aria-hidden="true"
			>
				<path stroke-linecap="round" stroke-linejoin="round" d="M3 5h18M6 12h12M10 19h4" />
			</svg>
			Filters{#if moreCount > 0}<span
					class="rounded-full bg-primary-100 px-1.5 text-[10px] font-bold text-primary-700"
					>{moreCount}</span
				>{/if}
		</button>
	</div>

	{#if moreOpen}
		<div
			id="task-more-filters"
			class="grid gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-2"
		>
			<label class="relative block min-w-0">
				<span class="sr-only">Search tasks</span>
				<svg
					class="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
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
					class="h-10 w-full rounded-full border border-slate-200 bg-white pl-8 pr-3 text-sm text-slate-700 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none"
				/>
			</label>
			<label class="relative block min-w-0">
				<span
					class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-500"
					aria-hidden="true">#</span
				>
				<input
					type="text"
					value={page.tagFilter}
					oninput={(event) => page.setTagFilter(event.currentTarget.value)}
					placeholder="Filter by #tag…"
					aria-label="Filter tasks by tag"
					title="Prefix match: typing “gro” matches #groceries"
					class="h-10 w-full rounded-full border border-slate-200 bg-white pl-7 pr-8 text-sm text-slate-700 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none"
				/>
				{#if page.tagFilter}
					<button
						type="button"
						onclick={() => page.setTagFilter('')}
						class="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-500 hover:bg-slate-100"
						aria-label="Clear tag filter">✕</button
					>
				{/if}
			</label>
			<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter tasks by scope">
				{#each TASK_CHIPS as chip (chip.value)}
					<button
						type="button"
						onclick={() => page.setChip(chip.value)}
						aria-pressed={page.chip === chip.value}
						class={pill(page.chip === chip.value)}>{chip.label}</button
					>
				{/each}
			</div>
			<label class="flex items-center gap-2 text-xs text-slate-500">
				Sort
				<select
					value={page.sortBy}
					onchange={(event) => page.setSortBy(event.currentTarget.value as TaskSortKey)}
					aria-label="Sort tasks"
					class="h-9 rounded-full border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-primary-500 focus:outline-none"
				>
					{#each TASK_SORT_KEYS as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</select>
			</label>
		</div>
	{/if}

	<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter tasks by time">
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
						? 'inline-flex min-h-8 items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 text-xs font-medium text-red-700 hover:bg-red-100'
						: pill(false)}
			>
				{filter.label} <span class="font-bold tabular-nums">{n}</span>
			</button>
		{/each}
	</div>

	{#if categories.length > 0}
		<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
			<button
				type="button"
				onclick={() => page.setCategoryFilter('all')}
				aria-pressed={page.categoryFilter === 'all'}
				class={tab(page.categoryFilter === 'all')}>All</button
			>
			{#each categories as name (name)}
				<button
					type="button"
					onclick={() => page.setCategoryFilter(page.categoryFilter === name ? 'all' : name)}
					aria-pressed={page.categoryFilter === name}
					class={tab(page.categoryFilter === name)}>{name}</button
				>
			{/each}
			<button
				type="button"
				onclick={() => page.setCategoryFilter(page.categoryFilter === '' ? 'all' : '')}
				aria-pressed={page.categoryFilter === ''}
				class={tab(page.categoryFilter === '')}>Uncategorized</button
			>
		</div>
	{/if}

	<div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by due date">
		{#each TASK_DUE_FILTERS as filter (filter.value)}
			<button
				type="button"
				onclick={() =>
					page.setDueFilter(
						page.dueFilter === filter.value && filter.value !== 'any' ? 'any' : filter.value
					)}
				aria-pressed={page.dueFilter === filter.value}
				class={tab(page.dueFilter === filter.value)}>{filter.label}</button
			>
		{/each}
	</div>

	{#if page.anyFilterActive}
		<p
			class="flex flex-wrap items-center gap-x-2 text-xs text-slate-500"
			data-testid="active-filters"
		>
			<span>Filtered view.</span>
			<button
				type="button"
				onclick={() => page.resetFilters()}
				class="font-semibold text-primary-700 hover:underline">Reset filters</button
			>
		</p>
	{/if}
</section>
