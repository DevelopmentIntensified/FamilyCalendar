<!--
	One Task in prototype A's look (#344): the round check, the title (the edit
	trigger), and A's markers — priority · due · recurring · who — then the
	facts the real app also carries (focus, event, category, tags, family,
	pending handoff, inactive). Late rows tint red; done rows strike through.

	`checkOff`: a recurring Task's check-off this week (the Done chip's
	recurring half) — a record: a static check, no toggle, no delete.

	Actions stay on the row (a control is not a fact): accept/decline a handoff,
	focus (#347 — times focus here), the ⋯ menu (edit, skip, inactive, focus on
	desktop) and delete. In select mode (#346) a checkbox leads and a tap on
	the row selects it; a long press on a row enters select mode.

	No fetch, no `$app/*`: data and callbacks in, events out.
-->
<script lang="ts">
	import ConfirmAction from '$lib/kernel/ui/ConfirmAction.svelte';
	import { systemClock } from '$lib/kernel/time/clock';
	import { Ticker } from '$lib/kernel/time/ticker.svelte';
	import type { TaskPageRow } from '../tasks.contract';
	import { taskCadenceLabel, taskFocusText, taskPriorityLabel } from '../tasks.display.rules';
	import { taskDayOffset, taskDueLabel, type TaskPerson } from '../tasks.overview.rules';

	interface Props {
		task: TaskPageRow;
		/** Who the row is for (A's assignee marker); null prints none. */
		who: TaskPerson | null;
		currentUserId: string | undefined;
		/** Top 3 cards are tinted and numbered by the list. */
		look?: 'row' | 'card';
		busy?: boolean;
		/** 037: "2/5" on a task list's own row; null on an ordinary Task. */
		listBadge?: string | null;
		focusBusy?: boolean;
		celebrating?: boolean;
		checkOff?: boolean;
		selecting?: boolean;
		selected?: boolean;
		onToggle?: () => void;
		onFocus?: () => void;
		onFocusDesktop?: () => void;
		onEdit?: () => void;
		onAccept?: () => void;
		onDecline?: () => void;
		onSkip?: () => void;
		onInactive?: (inactive: boolean) => void;
		onDelete?: () => Promise<void>;
		onSelect?: () => void;
		children?: import('svelte').Snippet;
	}

	let {
		task,
		who,
		currentUserId,
		look = 'row',
		busy = false,
		listBadge = null,
		focusBusy = false,
		celebrating = false,
		checkOff = false,
		selecting = false,
		selected = false,
		onToggle,
		onFocus,
		onFocusDesktop,
		onEdit,
		onAccept,
		onDecline,
		onSkip,
		onInactive,
		onDelete,
		onSelect,
		children
	}: Props = $props();

	const ticker = new Ticker(systemClock, 30_000);
	const done = $derived(!!task.completedAt);
	const focusStart = $derived(task.phoneFocusStartedAt ?? task.focusStartedAt ?? null);
	const focusing = $derived(!!focusStart);
	$effect(() => {
		if (focusing) ticker.start();
		else ticker.stop();
		return () => ticker.stop();
	});

	const offset = $derived(taskDayOffset(task.dueDate, ticker.now));
	const dueText = $derived(taskDueLabel(task.dueDate, ticker.now));
	const late = $derived(!done && !task.inactive && offset !== null && offset < 0);
	const cadence = $derived(
		taskCadenceLabel(task.recurrenceFrequency, task.recurrenceInterval)?.replace('↻ ', '') ?? null
	);
	const focusText = $derived(
		taskFocusText((task.focusMinutes ?? 0) + (task.phoneFocusMinutes ?? 0), focusStart, ticker.now)
	);
	const pending = $derived(task.assignmentStatus === 'pending');
	const mineToAnswer = $derived(pending && task.assignedTo === currentUserId);
	const priorityTone: Record<string, { dot: string; text: string }> = {
		high: { dot: 'bg-amber-500', text: 'text-amber-700' },
		low: { dot: 'bg-sky-300', text: 'text-sky-700' }
	};

	let menuOpen = $state(false);

	// Long press (touch or mouse) enters select mode on this row.
	let pressTimer: ReturnType<typeof setTimeout> | undefined;
	let pressed = false;
	function pressStart(event: PointerEvent) {
		if (selecting || checkOff || !onSelect) return;
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		pressed = false;
		clearTimeout(pressTimer);
		pressTimer = setTimeout(() => {
			pressed = true;
			onSelect?.();
			if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(10);
		}, 500);
	}
	function pressEnd() {
		clearTimeout(pressTimer);
	}
	function rowClick(event: MouseEvent) {
		if (pressed) {
			pressed = false;
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		if (selecting && onSelect) {
			event.preventDefault();
			onSelect();
		}
	}

	const tint = $derived(
		look === 'card'
			? 'border-primary-200 bg-gradient-to-br from-primary-50 to-white'
			: selected
				? 'border-primary-300 bg-primary-50/70'
				: done
					? 'border-slate-100 bg-slate-50/60'
					: task.inactive
						? 'border-dashed border-slate-200 bg-slate-50/40'
						: late
							? 'border-red-200 bg-red-50/50'
							: 'border-slate-100 bg-white hover:bg-slate-50'
	);
</script>

<div
	role="group"
	aria-label={task.title}
	data-testid={done ? 'task-done-row' : 'task-row'}
	data-focusing={focusing ? 'true' : undefined}
	data-inactive={task.inactive ? 'true' : undefined}
	data-selected={selected ? 'true' : undefined}
	class="group relative flex min-w-0 items-start gap-2.5 border px-2.5 py-2 transition-colors {look ===
	'card'
		? 'rounded-2xl p-3'
		: 'rounded-xl'} {tint} {focusing ? 'ring-1 ring-emerald-300' : ''} {celebrating
		? 'celebrate'
		: ''}"
	onpointerdown={pressStart}
	onpointerup={pressEnd}
	onpointerleave={pressEnd}
	onpointercancel={pressEnd}
	onclickcapture={rowClick}
>
	{@render children?.()}
	{#if selecting && !checkOff}
		<input
			type="checkbox"
			checked={selected}
			onchange={() => onSelect?.()}
			aria-label="Select {task.title}"
			class="mt-1 h-4 w-4 shrink-0 accent-primary-600"
		/>
	{/if}
	{#if look === 'row'}
		{@render check()}
	{/if}
	<div class="min-w-0 flex-1">
		<button
			type="button"
			onclick={() => onEdit?.()}
			disabled={!onEdit || selecting}
			class="block w-full break-words text-left text-sm {look === 'card'
				? 'line-clamp-2 font-semibold'
				: 'font-medium'} {done
				? 'text-slate-400 line-through'
				: task.inactive
					? 'text-slate-500'
					: 'text-slate-900 hover:text-primary-600'} disabled:cursor-default"
			title={onEdit ? 'Edit task' : undefined}
		>
			{task.title}
		</button>
		<!-- A's four markers (priority · due · recurring · who), then the real app's facts. -->
		<span
			data-testid="task-meta"
			class="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500"
		>
			{#if task.inactive && !done}
				<span
					data-slot="inactive"
					class="rounded-full bg-slate-200 px-1.5 text-[11px] font-semibold text-slate-600"
					>Inactive</span
				>
			{/if}
			{#if task.priority && task.priority !== 'normal'}
				<span
					data-slot="priority"
					class="inline-flex items-center gap-1 font-medium {priorityTone[task.priority]?.text ??
						'text-slate-500'}"
				>
					<span
						class="h-2 w-2 rounded-full {priorityTone[task.priority]?.dot ?? 'bg-slate-300'}"
						aria-hidden="true"
					></span>{taskPriorityLabel(task.priority)}
				</span>
			{/if}
			{#if dueText}
				<span data-slot="due" class={late ? 'font-semibold text-red-600' : ''}
					>{checkOff ? 'next ' : ''}{dueText}</span
				>
			{/if}
			{#if cadence}
				<span
					data-slot="recur"
					class="inline-flex items-center gap-1 font-medium text-purple-600"
					title="Repeats {cadence}"
				>
					<svg
						class="h-3 w-3"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.5"
						aria-hidden="true"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							d="M4 4v5h5M20 20v-5h-5M5.6 15A8 8 0 0018.4 9M18.4 9A8 8 0 005.6 15"
						/>
					</svg>{cadence}{#if task.completionCount}<span class="text-purple-400"
							>· {task.completionCount}×</span
						>{/if}
				</span>
			{/if}
			{#if who}
				<span data-slot="who" class="inline-flex items-center gap-1">
					<span
						class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold {who.tone}"
						aria-hidden="true">{who.initial}</span
					>{who.name}{#if pending && !mineToAnswer}<span
							class="ml-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-700"
							>pending</span
						>{/if}
				</span>
			{/if}
			{#if focusText}
				<span
					data-testid="focus-chip"
					class="inline-flex items-center gap-1 rounded-full px-1.5 text-[11px] font-semibold {focusing
						? 'bg-emerald-100 text-emerald-700'
						: 'bg-emerald-50 text-emerald-600'}"
				>
					{#if focusing}<span
							class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"
							aria-hidden="true"
						></span>{/if}{focusText}
				</span>
			{/if}
			{#if task.eventTitle}
				<span data-slot="event" class="max-w-[12rem] truncate font-medium text-primary-600"
					>📅 {task.eventTitle}</span
				>
			{/if}
			{#if listBadge}
				<span
					data-testid="list-chip"
					class="rounded-md bg-primary-50 px-1.5 py-0.5 text-[11px] font-semibold text-primary-700"
					>☰ List · {listBadge}</span
				>
			{/if}
			{#if task.category?.trim()}
				<span
					data-testid="category-chip"
					class="max-w-[10rem] truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500"
					>{task.category.trim()}</span
				>
			{/if}
			{#each task.tags ?? [] as tag (tag)}
				<span data-testid="tag-chip" class="text-[11px] font-medium text-primary-600">#{tag}</span>
			{/each}
		</span>
	</div>

	{#if look === 'card'}
		{@render check()}
	{/if}

	{#if !selecting && !checkOff && look === 'row'}
		<div
			class="flex shrink-0 items-center gap-0.5 transition-opacity focus-within:opacity-100 [@media(pointer:fine)]:absolute [@media(pointer:fine)]:right-1.5 [@media(pointer:fine)]:top-1 [@media(pointer:fine)]:rounded-full [@media(pointer:fine)]:bg-white/95 [@media(pointer:fine)]:opacity-0 [@media(pointer:fine)]:shadow-sm [@media(pointer:fine)]:group-hover:opacity-100 {menuOpen ||
			focusing
				? '[@media(pointer:fine)]:opacity-100'
				: ''}"
		>
			{#if mineToAnswer && !done}
				<button
					type="button"
					onclick={() => onAccept?.()}
					disabled={busy}
					class="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-200"
					>✓ Accept</button
				>
				<button
					type="button"
					onclick={() => onDecline?.()}
					disabled={busy}
					class="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-200"
					>✕ Decline</button
				>
			{/if}
			{#if !done && onFocus}
				<button
					type="button"
					data-testid="focus-toggle"
					onclick={() => onFocus?.()}
					disabled={busy || focusBusy}
					class="relative rounded-full p-2 transition-colors disabled:opacity-40 {focusing
						? 'text-emerald-600 hover:bg-emerald-100'
						: 'text-slate-400 hover:bg-emerald-100 hover:text-emerald-600'}"
					title={focusBusy ? 'Asking…' : focusing ? 'Stop focus' : 'Start focus'}
					aria-label={focusBusy ? 'Asking…' : focusing ? 'Stop focus' : 'Start focus'}
					aria-busy={focusBusy ? 'true' : undefined}
				>
					{#if focusing}
						<svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />
						</svg>
					{:else}
						<svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<path
								d="M8 5.5v13a1 1 0 0 0 1.53.85l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5Z"
							/>
						</svg>
					{/if}
				</button>
			{/if}
			<span class="relative">
				<button
					type="button"
					onclick={() => (menuOpen = !menuOpen)}
					aria-expanded={menuOpen}
					aria-haspopup="menu"
					aria-label="More actions for {task.title}"
					class="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
				>
					<svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle
							cx="19"
							cy="12"
							r="1.8"
						/>
					</svg>
				</button>
				{#if menuOpen}
					<div
						role="menu"
						tabindex="-1"
						class="absolute right-0 top-full z-20 mt-1 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg"
						onfocusout={(event) => {
							if (!event.currentTarget.contains(event.relatedTarget as Node | null))
								menuOpen = false;
						}}
					>
						{#each [{ show: !!onEdit, label: 'Edit', run: () => onEdit?.() }, { show: !done && !!task.recurrenceFrequency && !!onSkip, label: 'Skip this occurrence', run: () => onSkip?.() }, { show: !done && !!onInactive, label: task.inactive ? 'Set active' : 'Set inactive', run: () => onInactive?.(!task.inactive) }, { show: !done && !!onFocusDesktop && !focusing, label: 'Focus on desktop', run: () => onFocusDesktop?.() }, { show: !!onSelect, label: 'Select', run: () => onSelect?.() }] as item (item.label)}
							{#if item.show}
								<button
									type="button"
									role="menuitem"
									onclick={() => {
										menuOpen = false;
										item.run();
									}}
									class="block w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
									>{item.label}</button
								>
							{/if}
						{/each}
					</div>
				{/if}
			</span>
			{#if onDelete}
				<ConfirmAction
					variant="icon"
					label="Delete task"
					ask="Delete?"
					confirmLabel="Yes"
					cancelLabel="No"
					pendingLabel="Deleting…"
					disabled={busy}
					testid={done ? 'done-delete' : 'task-delete'}
					onconfirm={onDelete}
				/>
			{/if}
		</div>
	{/if}
</div>

{#snippet check()}
	{#if checkOff}
		<span
			class="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-white"
			title="Done this week — the next occurrence stays open"
			data-testid="done-checkoff"
		>
			<span class="sr-only">Done this week</span>
			<svg
				class="h-3.5 w-3.5"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="3"
				aria-hidden="true"
			>
				<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
			</svg>
		</span>
	{:else}
		<button
			type="button"
			onclick={() => onToggle?.()}
			disabled={busy || selecting}
			aria-label={done ? 'Mark incomplete' : 'Complete task'}
			aria-pressed={done}
			title={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
			class="relative mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors before:absolute before:-inset-2.5 before:content-[''] {done
				? 'border-primary bg-primary text-white'
				: 'border-slate-300 bg-white text-transparent hover:border-primary hover:text-primary-200'} {busy
				? 'animate-pulse'
				: ''}"
		>
			<svg
				class="h-3.5 w-3.5"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="3"
				aria-hidden="true"
			>
				<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
			</svg>
		</button>
	{/if}
{/snippet}

<style>
	@media (prefers-reduced-motion: no-preference) {
		@keyframes taskpop {
			0% {
				transform: scale(1);
			}
			50% {
				transform: scale(1.02);
			}
			100% {
				transform: scale(1);
			}
		}
		.celebrate {
			animation: taskpop 0.45s ease;
		}
	}
</style>
