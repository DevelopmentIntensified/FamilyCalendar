<!--
	Lists · N — the task lists (029): a named batch of Tasks with one due date.
	Each list is ONE row (check, title, done/total, date) that expands to show its
	Tasks; the check completes every Task in it, Archive completes and archives
	them, and a new date is written over the Tasks' own (they get theirs back when
	they leave). A disclosure, open when the viewer has lists.

	Behaviour is `TaskListsState`'s; this file is layout. No fetch, no `$app/*`.
-->
<script lang="ts">
	import ConfirmAction from '$lib/kernel/ui/ConfirmAction.svelte';
	import type { TaskBatchWire, TaskPageRow } from '../tasks.contract';
	import type { TaskListsState } from '../tasks.lists.state.svelte';

	interface Props {
		state: TaskListsState;
		/** The page's open Tasks: titles for the members and the loose ones a list can take. */
		tasks: readonly TaskPageRow[];
	}

	let { state: lists, tasks }: Props = $props();

	let open = $state<boolean | null>(null);
	// Open by default: a viewer with no lists still needs the New list form to find it.
	const isOpen = $derived(open ?? true);
	let newTitle = $state('');
	let newDue = $state('');
	let expandedIds = $state<string[]>([]);
	let pick = $state<Record<string, string>>({});

	const titleOf = (id: string) => tasks.find((task) => task.id === id)?.title ?? 'Task';
	const loose = $derived(
		tasks.filter((task) => !lists.memberIds.has(task.id) && !task.recurrenceFrequency)
	);
	const isExpanded = (list: TaskBatchWire) => expandedIds.includes(list.id);
	const inMainList = (list: TaskBatchWire) => list.displayMode === 'expanded';

	function toggleExpanded(list: TaskBatchWire) {
		expandedIds = isExpanded(list)
			? expandedIds.filter((id) => id !== list.id)
			: [...expandedIds, list.id];
	}

	const categories = $derived(
		[...new Set(tasks.map((task) => task.category).filter((name): name is string => !!name))].sort()
	);
	let fromCategory = $state('');

	const dayOf = (iso: string | null) => (iso ? iso.slice(0, 10) : '');
	const dueText = (iso: string | null) =>
		iso
			? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
			: 'No date';

	async function create() {
		const due = newDue ? new Date(`${newDue}T12:00:00`).toISOString() : null;
		const taskIds = fromCategory
			? loose.filter((task) => task.category === fromCategory).map((task) => task.id)
			: [];
		if (await lists.create({ title: newTitle || fromCategory, dueDate: due, taskIds })) {
			newTitle = '';
			newDue = '';
			fromCategory = '';
		}
	}

	async function changeDue(list: TaskBatchWire, value: string) {
		await lists.setDue(list, value ? new Date(`${value}T12:00:00`).toISOString() : null);
	}

	async function addPicked(list: TaskBatchWire) {
		const id = pick[list.id];
		if (!id) return;
		pick = { ...pick, [list.id]: '' };
		await lists.addTasks(list, [id]);
	}
</script>

<section
	class="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm"
	data-testid="task-lists"
>
	<button
		type="button"
		onclick={() => (open = !isOpen)}
		aria-expanded={isOpen}
		aria-controls="task-lists-body"
		class="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-900"
	>
		<span>Lists · {lists.lists.length}</span>
		<span class="text-xs font-normal text-slate-500">{isOpen ? 'Hide' : 'Show'}</span>
	</button>

	{#if isOpen}
		<div id="task-lists-body" class="border-t border-slate-100 px-4 py-3">
			{#if lists.error}
				<div
					role="alert"
					class="mb-3 flex items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600"
				>
					<span>{lists.error}</span>
					<button
						type="button"
						onclick={() => lists.dismissError()}
						class="shrink-0 rounded-full p-0.5 text-red-400 hover:bg-red-100"
						aria-label="Dismiss error">✕</button
					>
				</div>
			{/if}

			<form
				class="mb-3 flex flex-wrap items-end gap-2"
				onsubmit={(event) => {
					event.preventDefault();
					void create();
				}}
			>
				<label class="min-w-0 flex-1 text-xs font-medium text-slate-600">
					New list
					<input
						type="text"
						bind:value={newTitle}
						maxlength="120"
						placeholder="e.g. Party prep"
						class="mt-0.5 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
					/>
				</label>
				{#if categories.length > 0}
					<label class="text-xs font-medium text-slate-600">
						From category
						<select
							bind:value={fromCategory}
							class="mt-0.5 block rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
						>
							<option value="">None</option>
							{#each categories as name (name)}
								<option value={name}>{name}</option>
							{/each}
						</select>
					</label>
				{/if}
				<label class="text-xs font-medium text-slate-600">
					Due (optional)
					<input
						type="date"
						bind:value={newDue}
						class="mt-0.5 block rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
					/>
				</label>
				<button
					type="submit"
					disabled={lists.creating}
					class="rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
				>
					{lists.creating ? 'Adding…' : 'Add list'}
				</button>
			</form>

			{#if lists.loading}
				<div class="h-12 animate-pulse rounded-xl bg-slate-100" aria-hidden="true"></div>
			{:else if lists.lists.length === 0}
				<p class="text-xs text-slate-500">
					No lists yet. A list groups tasks under one due date, and you can check or archive them
					all at once.
				</p>
			{:else}
				<ul class="flex flex-col gap-2">
					{#each lists.lists as list (list.id)}
						{@const done = list.total > 0 && list.done === list.total}
						<li
							class="rounded-xl border border-slate-200 bg-slate-50/60"
							data-testid="task-list-row"
						>
							<div class="flex flex-wrap items-center gap-2 px-3 py-2">
								<input
									type="checkbox"
									checked={done}
									disabled={lists.busyId === list.id || list.total === 0}
									onchange={() => lists.setDone(list, !done)}
									aria-label={done
										? `Reopen all of ${list.title}`
										: `Check off all of ${list.title}`}
									class="h-5 w-5 rounded border-slate-300"
								/>
								<button
									type="button"
									onclick={() => toggleExpanded(list)}
									aria-expanded={isExpanded(list)}
									class="min-w-0 flex-1 text-left"
								>
									<span class="text-sm font-semibold text-slate-900 {done ? 'line-through' : ''}"
										>{list.title}</span
									>
									<span class="ml-1 text-xs text-slate-500"
										>{list.done}/{list.total} · {dueText(list.dueDate)}</span
									>
								</button>
								<label class="sr-only" for="list-due-{list.id}">Due date for {list.title}</label>
								<input
									id="list-due-{list.id}"
									type="date"
									value={dayOf(list.dueDate)}
									onchange={(event) => changeDue(list, event.currentTarget.value)}
									class="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700"
								/>
								<button
									type="button"
									onclick={() => lists.setMode(list, inMainList(list) ? 'single' : 'expanded')}
									class="rounded-lg px-2 py-1 text-xs font-medium text-primary-700 hover:bg-primary-50"
									aria-pressed={inMainList(list)}
								>
									{inMainList(list) ? 'Tasks shown in list' : 'One row'}
								</button>
								<ConfirmAction
									label="Archive"
									ask={`Archive "${list.title}" and its ${list.total} tasks?`}
									variant="text"
									onconfirm={() => lists.archive(list)}
								/>
								<ConfirmAction
									label="Delete list"
									ask="Delete the list? Its tasks stay."
									variant="text"
									onconfirm={() => lists.remove(list)}
								/>
							</div>

							{#if isExpanded(list)}
								<div class="border-t border-slate-200 px-3 py-2">
									{#if list.taskIds.length === 0}
										<p class="text-xs text-slate-500">No tasks in this list yet.</p>
									{:else}
										<ul class="flex flex-col gap-1">
											{#each list.taskIds as taskId (taskId)}
												<li class="flex items-center justify-between gap-2 text-sm text-slate-800">
													<span class="min-w-0 truncate">{titleOf(taskId)}</span>
													<button
														type="button"
														onclick={() => lists.removeTask(list, taskId)}
														class="shrink-0 rounded-full px-2 py-0.5 text-xs text-slate-500 hover:bg-slate-200"
														aria-label={`Remove ${titleOf(taskId)} from ${list.title}`}
													>
														Remove
													</button>
												</li>
											{/each}
										</ul>
									{/if}
									{#if loose.length > 0}
										<div class="mt-2 flex items-center gap-2">
											<label class="sr-only" for="list-add-{list.id}"
												>Add a task to {list.title}</label
											>
											<select
												id="list-add-{list.id}"
												bind:value={pick[list.id]}
												class="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1 text-sm"
											>
												<option value="">Add a task…</option>
												{#each loose as task (task.id)}
													<option value={task.id}>{task.title}</option>
												{/each}
											</select>
											<button
												type="button"
												onclick={() => addPicked(list)}
												class="rounded-lg bg-white px-3 py-1 text-sm font-semibold text-primary-700 ring-1 ring-slate-200 hover:bg-primary-50"
											>
												Add
											</button>
										</div>
									{/if}
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</section>
