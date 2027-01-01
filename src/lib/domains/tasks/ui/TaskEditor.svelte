<!--
	The Task edit sheet: title, notes, tags, category, due date, priority,
	recurrence, the owner-only visibility field and the assignee picker. The
	draft lives here; the payload rules and the save live with the page state
	(`buildTaskEditPayload` + `TasksPageState.saveEdit`). The sheet closes only
	on success, which the page decides.

	Legacy reference: `components/tasks/EditTaskDialog.svelte`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Sheet from '$lib/kernel/ui/Sheet.svelte';
	import type { TaskPageRow, TaskRosterMember } from '../tasks.contract';
	import type { TaskEditDraft } from '../tasks.editor.rules';
	import { taskIsoToInput } from '../tasks.editor.rules';
	import { taskFreqNoun } from '../tasks.display.rules';
	import TaskCategoryField from './TaskCategoryField.svelte';

	interface Props {
		task: TaskPageRow;
		currentUserId: string | undefined;
		roster: readonly TaskRosterMember[];
		saving: boolean;
		categories: readonly string[];
		onsave: (draft: TaskEditDraft) => void;
		onclose: () => void;
		/** Extra block for an existing Task (the route supplies the Linked block). */
		extras?: Snippet<[string]>;
	}

	let { task, currentUserId, roster, saving, categories, onsave, onclose, extras }: Props = $props();

	const FREQ_OPTIONS = [
		{ value: '', label: "Doesn't repeat" },
		{ value: 'daily', label: 'Daily' },
		{ value: 'weekly', label: 'Weekly' },
		{ value: 'monthly', label: 'Monthly' },
		{ value: 'yearly', label: 'Yearly' }
	];

	const PRIORITY_OPTIONS = [
		{ value: 'low', label: 'Low' },
		{ value: 'normal', label: 'Normal' },
		{ value: 'high', label: 'High' }
	];

	let draft = $state<TaskEditDraft>({
		title: task.title,
		notes: task.notes ?? '',
		tags: (task.tags ?? []).join(', '),
		due: taskIsoToInput(task.dueDate),
		freq: task.recurrenceFrequency ?? '',
		interval: task.recurrenceInterval ?? 1,
		assignedTo: task.assignedTo ?? '',
		priority: task.priority ?? 'normal',
		visibility: task.visibility === 'private' ? 'private' : 'public',
		category: task.category ?? ''
	});

	const isOwner = $derived(task.userId === currentUserId);
</script>

<Sheet open title="Edit task" variant="bottom" {onclose} testid="task-editor">
	<form
		id="task-editor-form"
		class="space-y-4 px-5 py-4"
		onsubmit={(event) => {
			event.preventDefault();
			onsave(draft);
		}}
	>
		<div>
			<label for="edit-title" class="mb-1 block text-sm font-medium text-slate-700">Title *</label>
			<input
				id="edit-title"
				type="text"
				bind:value={draft.title}
				required
				class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
			/>
		</div>

		<div>
			<label for="edit-notes" class="mb-1 block text-sm font-medium text-slate-700">Notes</label>
			<textarea
				id="edit-notes"
				bind:value={draft.notes}
				rows="2"
				class="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
			></textarea>
		</div>

		<div>
			<label for="edit-tags" class="mb-1 block text-sm font-medium text-slate-700">Tags</label>
			<input
				id="edit-tags"
				type="text"
				bind:value={draft.tags}
				placeholder="e.g. groceries, home (comma separated)"
				class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
			/>
			<p class="mt-1 text-xs text-slate-500">Separate tags with commas.</p>
		</div>

		<TaskCategoryField
			id="edit-category"
			value={draft.category}
			{categories}
			onchange={(value) => (draft.category = value)}
		/>

		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
			<div>
				<label for="edit-due" class="mb-1 block text-sm font-medium text-slate-700">Due date</label>
				<input
					id="edit-due"
					type="date"
					bind:value={draft.due}
					class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
				/>
			</div>
			<div>
				<span id="edit-priority-label" class="mb-1 block text-sm font-medium text-slate-700"
					>Priority</span
				>
				<div
					role="radiogroup"
					aria-labelledby="edit-priority-label"
					class="grid grid-cols-3 gap-1 rounded-lg border border-slate-300 bg-slate-50 p-1"
				>
					{#each PRIORITY_OPTIONS as option (option.value)}
						<button
							type="button"
							role="radio"
							aria-checked={draft.priority === option.value}
							onclick={() => (draft.priority = option.value)}
							class="min-h-8 rounded-md px-2 text-sm font-medium {draft.priority === option.value
								? 'bg-white text-primary-700 shadow-sm ring-1 ring-primary-200'
								: 'text-slate-600 hover:bg-white/60'}">{option.label}</button
						>
					{/each}
				</div>
			</div>
			<div>
				<label for="edit-freq" class="mb-1 block text-sm font-medium text-slate-700">Repeats</label>
				<select
					id="edit-freq"
					bind:value={draft.freq}
					class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
				>
					{#each FREQ_OPTIONS as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</select>
				{#if draft.freq}
				<div class="flex items-center gap-2 self-end rounded-lg bg-purple-50 px-3 py-2">
					<span class="text-sm text-purple-800">Every</span>
					<input
						type="number"
						min="1"
						max="365"
						bind:value={draft.interval}
						aria-label="Repeat interval"
						class="w-16 rounded-lg border border-purple-200 px-2 py-1 text-sm focus:border-purple-400 focus:outline-none"
					/>
					<span class="text-sm text-purple-800"
						>{taskFreqNoun(draft.freq) ?? draft.freq}{draft.interval > 1 ? 's' : ''}</span
					>
				</div>
			{/if}
		</div>
		</div>


		{#if isOwner}
			<div>
				<label for="edit-visibility" class="mb-1 block text-sm font-medium text-slate-700"
					>Who can see this</label
				>
				<select
					id="edit-visibility"
					bind:value={draft.visibility}
					class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
				>
					<option value="public">Public — family can see it (read-only)</option>
					<option value="private">Private — only you and the assignee</option>
				</select>
			</div>
		{/if}

		{#if roster.length > 0}
			<div>
				<label for="edit-assignee" class="mb-1 block text-sm font-medium text-slate-700"
					>Assign to</label
				>
				<select
					id="edit-assignee"
					bind:value={draft.assignedTo}
					class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
				>
					<option value="">Unassigned</option>
					<option value={currentUserId}>Me</option>
					{#each roster.filter((member) => member.userId !== currentUserId) as member (member.userId)}
						<option value={member.userId}>{member.firstName} {member.lastName}</option>
					{/each}
				</select>
				{#if draft.assignedTo && draft.assignedTo !== currentUserId}
					<p class="mt-1 text-xs text-slate-500">They'll see it as pending until they accept.</p>
				{/if}
			</div>
		{/if}

		{#if extras}
			{@render extras(task.id)}
		{/if}

		{#if draft.freq}
			<p class="text-xs text-slate-500">Completing it rolls the due date forward automatically.</p>
		{/if}
	</form>

	{#snippet footer()}
		<div
			class="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3"
			data-testid="task-editor-footer"
		>
			<button
				type="button"
				onclick={onclose}
				class="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
			>
				Cancel
			</button>
			<button
				type="submit"
				form="task-editor-form"
				disabled={saving || !draft.title.trim()}
				class="min-h-10 rounded-lg bg-primary-600 px-5 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
			>
				{saving ? 'Saving…' : 'Save'}
			</button>
		</div>
	{/snippet}
</Sheet>
