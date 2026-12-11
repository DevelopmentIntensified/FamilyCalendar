<!--
	The select mode's bulk bar (#346): docked above the bottom nav, it names how
	many Tasks are picked and acts on all of them — done, due, who, priority,
	category, inactive/active, delete — through `TasksPageState`'s bulk methods
	(one per-task request each; the toast names what landed and what failed).
-->
<script lang="ts">
	import ConfirmAction from '$lib/kernel/ui/ConfirmAction.svelte';
	import type { TasksPageState } from '../tasks.page.state.svelte';
	import type { TaskPerson } from '../tasks.overview.rules';

	interface Props {
		state: TasksPageState;
		people: readonly TaskPerson[];
		categories: readonly string[];
	}

	let { state: page, people, categories }: Props = $props();

	const n = $derived(page.selectedIds.length);
	const none = $derived(n === 0 || page.bulkBusy);
	const select =
		'h-9 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 disabled:opacity-40';
	const chip =
		'min-h-9 shrink-0 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40';

	function pick(event: Event & { currentTarget: HTMLSelectElement }, run: (value: string) => void) {
		const value = event.currentTarget.value;
		event.currentTarget.value = '';
		if (value !== '') run(value);
	}
</script>

<div
	role="region"
	aria-label="Bulk actions"
	class="fixed inset-x-2 bottom-20 z-40 mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-lg backdrop-blur md:bottom-4"
>
	<div class="flex flex-wrap items-center gap-1.5">
		<span class="mr-1 text-sm font-semibold text-slate-900" aria-live="polite">
			{page.bulkBusy ? 'Updating…' : `${n} selected`}
		</span>
		<button
			type="button"
			class={chip}
			onclick={() => page.selectAllShown()}
			disabled={page.bulkBusy}>Select all</button
		>
		<button
			type="button"
			class="{chip} border-primary bg-primary text-white hover:bg-primary-700"
			onclick={() => page.bulkComplete()}
			disabled={none}>✓ Done</button
		>
		<button
			type="button"
			class={chip}
			onclick={() => page.bulkPatch({ inactive: true }, 'Set inactive')}
			disabled={none}>Inactive</button
		>
		<button
			type="button"
			class={chip}
			onclick={() => page.bulkPatch({ inactive: false }, 'Set active')}
			disabled={none}>Active</button
		>
		<ConfirmAction
			variant="text"
			label="Delete"
			ask="Delete {n}?"
			confirmLabel="Yes, delete"
			cancelLabel="No"
			pendingLabel="Deleting…"
			disabled={none}
			testid="bulk-delete"
			onconfirm={() => page.bulkDelete()}
		/>
		<button
			type="button"
			onclick={() => page.exitSelect()}
			class="ml-auto rounded-full p-2 text-slate-500 hover:bg-slate-100"
			aria-label="Cancel selection">✕</button
		>
	</div>
	<div class="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
		<label class="flex min-w-0 flex-col text-[11px] text-slate-500">
			Due
			<input
				type="date"
				class={select}
				disabled={none}
				aria-label="Set due date for selected"
				onchange={(event) => {
					const value = event.currentTarget.value;
					event.currentTarget.value = '';
					if (value) void page.bulkPatch({ dueDate: `${value}T23:59:00` }, `Due ${value}`);
				}}
			/>
		</label>
		<label class="flex min-w-0 flex-col text-[11px] text-slate-500">
			Who
			<select
				class={select}
				disabled={none}
				aria-label="Assign selected"
				onchange={(event) =>
					pick(event, (value) => {
						const person = people.find((p) => p.id === value);
						void page.bulkPatch(
							{ assignedTo: value === 'nobody' ? null : value },
							value === 'nobody' ? 'Unassigned' : `Assigned to ${person?.name ?? 'member'}`
						);
					})}
			>
				<option value="">Assign…</option>
				{#each people as person (person.id)}<option value={person.id}>{person.name}</option>{/each}
				<option value="nobody">Nobody</option>
			</select>
		</label>
		<label class="flex min-w-0 flex-col text-[11px] text-slate-500">
			Priority
			<select
				class={select}
				disabled={none}
				aria-label="Set priority for selected"
				onchange={(event) =>
					pick(event, (value) =>
						page.bulkPatch(
							{ priority: value },
							`Set priority to ${value[0].toUpperCase()}${value.slice(1)}`
						)
					)}
			>
				<option value="">Priority…</option>
				<option value="high">High</option>
				<option value="normal">Normal</option>
				<option value="low">Low</option>
			</select>
		</label>
		<label class="flex min-w-0 flex-col text-[11px] text-slate-500">
			Category
			<select
				class={select}
				disabled={none}
				aria-label="Set category for selected"
				onchange={(event) =>
					pick(event, (value) =>
						page.bulkPatch(
							{ category: value === '__none' ? null : value },
							value === '__none' ? 'Cleared category' : `Moved to ${value}`
						)
					)}
			>
				<option value="">Category…</option>
				{#each categories as name (name)}<option value={name}>{name}</option>{/each}
				<option value="__none">No category</option>
			</select>
		</label>
	</div>
</div>
