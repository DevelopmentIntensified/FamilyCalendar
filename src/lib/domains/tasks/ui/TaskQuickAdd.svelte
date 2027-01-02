<!--
	Prototype C's quick-add card (#344): a dashed "+" and one borderless line
	that parses what you type (Enter adds — #332), a round Add button, and C's
	chip row — Today / Tomorrow / Weekend, who it is for (You, each member,
	Family), the priority cycle and ↻ Weekly. A chip is a fallback: the typed
	phrase (`@maya`, `!high`, "every day", "friday") always wins.

	The real card's extras stay, in C's chip language: the live parse preview,
	the paste-a-list bulk branch (arm, then confirm), the date picker, "More"
	(category, visibility), the "?" tips and the smart-task templates (the
	tips, the extras and the templates are lazy chunks that load on open).

	Parsing owns the grammar; `TaskQuickAddState` owns the behaviour.
-->
<script lang="ts">
	import MentionInput from '$lib/kernel/ui/MentionInput.svelte';
	import Pill from '$lib/kernel/ui/Pill.svelte';
	import { TASK_DUE_CHIPS, type TaskQuickAddState } from '../tasks.quickadd.state.svelte';
	import { formatTaskDue, taskCadenceLabel } from '../tasks.display.rules';
	import { TASK_FAMILY_PERSON, type TaskPerson } from '../tasks.overview.rules';

	interface Props {
		state: TaskQuickAddState;
		/** The viewer's category names for the picker. */
		categories: readonly string[];
		/** The viewer's task lists, for the "List" choice under More. */
		lists?: readonly { id: string; title: string }[];
		/** The C avatars: the viewer first, then the family. */
		people: readonly TaskPerson[];
		/** The Family avatar needs a family. */
		hasFamily: boolean;
	}

	let { state: quickAdd, categories, lists = [], people, hasFamily }: Props = $props();

	let helpOpen = $state(false);

	const previewDue = $derived(
		quickAdd.quick?.dueDate
			? formatTaskDue(quickAdd.quick.dueDate)
			: quickAdd.dueDate
				? formatTaskDue(`${quickAdd.dueDate}T23:59:00`)
				: null
	);
	// The smart-task templates mount the first time their disclosure opens.
	let smartOpened = $state(false);

	const whoChips = $derived(
		hasFamily ? [...people, TASK_FAMILY_PERSON] : people.filter((person) => person.me)
	);
	const priorityLook = $derived(
		{
			normal: { label: 'Normal', dot: 'bg-slate-300', text: 'text-slate-500' },
			high: { label: 'High', dot: 'bg-amber-500', text: 'text-amber-700' },
			low: { label: 'Low', dot: 'bg-sky-300', text: 'text-sky-700' }
		}[quickAdd.priorityChip]
	);
	const chip = (on: boolean) =>
		`min-h-8 rounded-full border px-2.5 text-xs font-medium ${
			on
				? 'border-primary-300 bg-primary-50 text-primary-700'
				: 'border-slate-200 text-slate-500 hover:bg-slate-50'
		}`;

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void quickAdd.add();
	}
</script>

<section
	class="mt-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"
	aria-label="Quick add"
>
	<h2 class="sr-only">New task</h2>
	<form onsubmit={submit} class="space-y-2">
		<div class="flex items-center gap-2">
			<span
				class="grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-dashed border-primary-300 text-primary"
				aria-hidden="true">+</span
			>
			<div class="min-w-0 flex-1">
				<MentionInput
					value={quickAdd.title}
					people={quickAdd.roster.map((member) => ({
						id: member.userId,
						firstName: member.firstName,
						lastName: member.lastName
					}))}
					everyone={{
						header: 'Family',
						insert: '@family',
						label: 'Everyone',
						handle: '@family · the whole family',
						glyph: '👪'
					}}
					onchange={(value) => quickAdd.setTitle(value)}
					onsubmit={() => void quickAdd.add()}
					placeholder="Buy milk tomorrow @maya…"
					aria-label="New task"
					class="block max-h-40 min-h-11 w-full bg-transparent py-2.5 text-base leading-6 text-slate-900 [field-sizing:content] placeholder:text-slate-400 focus:outline-none"
				/>
			</div>
			<span class="relative inline-flex shrink-0 items-center">
				<button
					type="button"
					onclick={() => (helpOpen = !helpOpen)}
					aria-expanded={helpOpen}
					aria-label="Quick-add shortcuts help"
					title="Quick-add shortcuts"
					class="grid h-9 w-9 place-items-center rounded-full text-sm font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-600"
				>
					?
				</button>
				{#if helpOpen}
					{#await import('./TaskQuickAddTips.svelte') then { default: TaskQuickAddTips }}
						<TaskQuickAddTips />
					{/await}
				{/if}
			</span>
			{#if quickAdd.bulkConfirming && quickAdd.isBulk}
				<button
					type="button"
					onclick={() => quickAdd.cancelBulkConfirm()}
					class="min-h-9 shrink-0 rounded-full px-3 text-xs font-medium text-slate-600 hover:bg-slate-100"
				>
					Back
				</button>
			{/if}
			<button
				type="submit"
				disabled={quickAdd.adding ||
					quickAdd.bulkAdding ||
					!quickAdd.title.trim() ||
					(quickAdd.isBulk && !!quickAdd.bulkBlocked)}
				class="min-h-9 shrink-0 rounded-full bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-30"
			>
				{quickAdd.bulkAdding
					? `Adding… ${quickAdd.bulkDone}/${quickAdd.activeRows.length}`
					: quickAdd.adding
						? 'Adding…'
						: quickAdd.isBulk
							? quickAdd.bulkConfirming
								? `Confirm ${quickAdd.activeRows.length}`
								: `Add ${quickAdd.activeRows.length}`
							: 'Add'}
			</button>
		</div>

		{#if !quickAdd.isBulk && quickAdd.quick}
			<p class="text-xs text-slate-500" aria-live="polite">
				<span class="font-medium text-slate-700">{quickAdd.quick.title}</span>
				{#if previewDue}<span> · due {previewDue}</span>{/if}
				{#if quickAdd.category.trim()}<span> · {quickAdd.category.trim()}</span>{/if}
			</p>
			{#if quickAdd.quick.hasInfo}
				<div class="flex flex-wrap items-center gap-1">
					{#if quickAdd.quick.dueDate}<Pill tone="neutral" size="compact"
							>due {formatTaskDue(quickAdd.quick.dueDate)}</Pill
						>{/if}
					{#if quickAdd.quick.priority !== 'normal'}
						<Pill tone="warning" size="compact">{quickAdd.quick.priority}</Pill>
					{/if}
					{#if quickAdd.quick.assignedTo}
						<Pill tone="accent" size="compact"
							>for {quickAdd.memberName(quickAdd.quick.assignedTo)}</Pill
						>
					{/if}
					{#each quickAdd.quick.tags as tag (tag)}
						<Pill tone="accent" size="compact">#{tag}</Pill>
					{/each}
					{#if quickAdd.quick.recurrenceFrequency}
						<Pill tone="neutral" size="compact"
							>{taskCadenceLabel(
								quickAdd.quick.recurrenceFrequency,
								quickAdd.quick.recurrenceInterval
							)}</Pill
						>
					{/if}
					{#if quickAdd.quick.visibilityExplicit}
						<Pill tone="neutral" size="compact">{quickAdd.quick.visibility}</Pill>
					{/if}
					{#if quickAdd.quick.familyTask}<Pill tone="family" size="compact">Family</Pill>{/if}
				</div>
			{/if}
		{/if}

		{#if quickAdd.isBulk}
			<p class="text-xs text-slate-500" aria-live="polite">
				{quickAdd.activeRows.length}
				{quickAdd.activeRows.length === 1 ? 'task' : 'tasks'} parsed{quickAdd.bulkConfirming
					? ' — press Confirm to add'
					: ''}
			</p>
			<ul
				class="max-h-48 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/80 p-1.5"
				aria-live="polite"
			>
				{#each quickAdd.bulkRows as { record, parsed } (record.text)}
					{@const skipped = quickAdd.skippedKeys.includes(record.text)}
					<li class="flex items-start gap-2 rounded-lg px-1.5 py-1 {skipped ? 'opacity-40' : ''}">
						<input
							type="checkbox"
							checked={!skipped}
							onchange={() => quickAdd.toggleSkip(record.text)}
							aria-label={skipped ? `Include ${parsed.title}` : `Skip ${parsed.title}`}
							class="mt-1 h-4 w-4 shrink-0 accent-primary-600"
						/>
						<div class="min-w-0 flex-1">
							<p class="text-sm font-medium text-slate-800">{parsed.title}</p>
							{#if record.tag}
								<span class="mr-1 rounded-full bg-white px-1.5 py-0.5 text-[10px] text-slate-500"
									>{record.tag}</span
								>
							{/if}
							{#if parsed.dueDate}
								<span class="text-xs text-slate-500">due {formatTaskDue(parsed.dueDate)}</span>
							{/if}
							{#if parsed.unknownMember}
								<p class="mt-0.5 text-[11px] font-medium text-red-600">
									Unknown member {parsed.unknownMember}
								</p>
							{/if}
						</div>
						<div class="flex shrink-0 items-center gap-1">
							<button
								type="button"
								onclick={() => quickAdd.createRow(record.text, record.text)}
								disabled={quickAdd.rowBusyKey === record.text || !!parsed.unknownMember}
								aria-label={`Create task ${parsed.title}`}
								title="Create this task"
								class="rounded-md px-2 py-1 text-xs font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-40"
							>
								{quickAdd.rowBusyKey === record.text ? '…' : 'Create'}
							</button>
							<button
								type="button"
								onclick={() => quickAdd.removeRowLines(record.text)}
								aria-label={`Remove ${parsed.title} from the list`}
								title="Remove from the list"
								class="rounded-md px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-600"
							>
								✕
							</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}

		<div
			class="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2"
			role="group"
			aria-label="Task details"
		>
			{#each TASK_DUE_CHIPS as dueChip (dueChip.value)}
				<button
					type="button"
					onclick={() => quickAdd.toggleDueChip(dueChip.value)}
					aria-pressed={quickAdd.dueChip === dueChip.value}
					class={chip(quickAdd.dueChip === dueChip.value)}>{dueChip.label}</button
				>
			{/each}
			<span class="mx-0.5 h-4 w-px bg-slate-200" aria-hidden="true"></span>
			{#each whoChips as person (person.id)}
				{@const value = person.me ? 'me' : person.id}
				<button
					type="button"
					onclick={() => quickAdd.setWho(value)}
					aria-pressed={quickAdd.who === value}
					aria-label="For {person.name}"
					title={person.name}
					class="rounded-full p-0.5 {quickAdd.who === value
						? 'ring-2 ring-primary ring-offset-1'
						: 'opacity-60 hover:opacity-100'}"
				>
					<span
						class="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold {person.tone}"
						aria-hidden="true">{person.initial}</span
					>
				</button>
			{/each}
			<span class="mx-0.5 h-4 w-px bg-slate-200" aria-hidden="true"></span>
			<button
				type="button"
				onclick={() => quickAdd.cyclePriority()}
				aria-label="Priority: {priorityLook.label} (tap to change)"
				class="min-h-8 rounded-full border border-slate-200 px-2.5 text-xs font-medium hover:bg-slate-50 {priorityLook.text}"
			>
				<span class="mr-1 inline-block h-2 w-2 rounded-full {priorityLook.dot}" aria-hidden="true"
				></span>{priorityLook.label}
			</button>
			<button
				type="button"
				onclick={() => quickAdd.toggleWeekly()}
				aria-pressed={quickAdd.weekly}
				class="min-h-8 rounded-full border px-2.5 text-xs font-medium {quickAdd.weekly
					? 'border-purple-300 bg-purple-50 text-purple-700'
					: 'border-slate-200 text-slate-500 hover:bg-slate-50'}">↻ Weekly</button
			>
			<input
				type="date"
				value={quickAdd.dueDate}
				oninput={(event) => quickAdd.setDueDate(event.currentTarget.value)}
				aria-label="Due date"
				class="min-h-8 w-[8.5rem] rounded-full border px-2.5 text-xs focus:border-primary-500 focus:outline-none {quickAdd.dueDate &&
				!quickAdd.dueChip
					? 'border-primary-300 bg-primary-50 text-primary-700'
					: 'border-slate-200 text-slate-500'}"
			/>
			<button
				type="button"
				onclick={() => quickAdd.toggleShowMore()}
				aria-expanded={quickAdd.showMore}
				class={chip(quickAdd.showMore)}
			>
				{quickAdd.showMore ? 'Less' : 'More'}
			</button>
		</div>

		{#if quickAdd.showMore}
			{#await import('./TaskQuickAddMore.svelte') then { default: TaskQuickAddMore }}
				<TaskQuickAddMore state={quickAdd} {categories} {lists} />
			{/await}
		{/if}

		{#if quickAdd.bulkBlocked && quickAdd.isBulk}
			<p class="mt-2 text-xs font-medium text-red-600" role="alert">
				Unknown member {quickAdd.bulkBlocked} — fix the spelling before adding.
			</p>
		{/if}
		{#if quickAdd.quickUnknownMember && !quickAdd.isBulk}
			<p class="mt-2 text-xs font-medium text-red-600" role="alert">
				Unknown member {quickAdd.quickUnknownMember} — check the spelling or pick someone from your family.
			</p>
		{/if}
	</form>

	<!-- Smart task templates -->
	<details
		class="group mt-2"
		ontoggle={(event) => {
			if (event.currentTarget.open) smartOpened = true;
		}}
	>
		<summary
			class="flex min-h-8 w-fit cursor-pointer select-none items-center gap-1 rounded-full border border-slate-200 px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-600"
		>
			<span>✨ Smart tasks</span>
			<svg
				class="h-3 w-3 transition-transform group-open:rotate-180"
				fill="none"
				viewBox="0 0 24 24"
				stroke="currentColor"
				stroke-width="2"
			>
				<path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
			</svg>
		</summary>
		{#if smartOpened}
			{#await import('./TaskQuickAddSmart.svelte') then { default: TaskQuickAddSmart }}
				<TaskQuickAddSmart state={quickAdd} />
			{/await}
		{/if}
	</details>
</section>
