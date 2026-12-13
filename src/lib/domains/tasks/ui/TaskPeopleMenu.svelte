<!--
	The control row's people selector (toolbar tidy-up): one chip naming who the
	list is for ("👪 Anyone ▾"), opening a menu of Anyone, Mine, Created by me and
	each family member. Replaces the people chip strip.

	Keyboard: Enter/Space/↓ open on the chip; ↑ ↓ Home End move; Esc closes
	and hands focus back to the chip, as does a pick; Tab closes. A tap outside
	closes. Items are `menuitemradio` with `aria-checked`.

	Behaviour (the owner view, the member) is `TasksPageState`'s; this file is
	layout and the menu's focus handling.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import type { TaskOwnerView } from '../tasks.list.rules';
	import { taskPeopleLabel, type TaskPerson } from '../tasks.overview.rules';

	interface Props {
		view: TaskOwnerView;
		member: string | null;
		people: readonly TaskPerson[];
		onView: (view: TaskOwnerView) => void;
		onMember: (member: string | null) => void;
	}

	let { view, member, people, onView, onMember }: Props = $props();

	type Option = {
		readonly key: string;
		readonly label: string;
		readonly checked: boolean;
		readonly person: TaskPerson | null;
		readonly pick: () => void;
	};

	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();
	let trigger: HTMLButtonElement | undefined = $state();
	let menu: HTMLDivElement | undefined = $state();

	const me = $derived(people.find((person) => person.me) ?? null);
	const label = $derived(taskPeopleLabel(view, member, people));
	const picked = $derived(member === null ? null : (people.find((p) => p.id === member) ?? null));
	const options = $derived<Option[]>([
		{
			key: 'any',
			label: 'Anyone',
			checked: view === 'any' && member === null,
			person: null,
			pick: () => onView('any')
		},
		{
			key: 'mine',
			label: 'Mine',
			checked: view === 'mine' && member === null,
			person: me,
			pick: () => onView('mine')
		},
		{
			key: 'created',
			label: 'Created by me',
			checked: view === 'created' && member === null,
			person: null,
			pick: () => onView('created')
		},
		...people
			.filter((person) => !person.me)
			.map((person) => ({
				key: person.id,
				label: person.name,
				checked: member === person.id,
				person,
				pick: () => onMember(person.id)
			}))
	]);

	const items = () =>
		Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);

	function focusItem(index: number) {
		const list = items();
		if (list.length === 0) return;
		list[(index + list.length) % list.length].focus();
	}

	async function show() {
		open = true;
		await tick();
		focusItem(
			Math.max(
				0,
				options.findIndex((option) => option.checked)
			)
		);
	}

	function hide(returnFocus: boolean) {
		open = false;
		if (returnFocus) trigger?.focus();
	}

	function choose(option: Option) {
		option.pick();
		hide(true);
	}

	function onTriggerKey(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			void show();
		}
	}

	function onMenuKey(event: KeyboardEvent) {
		const list = items();
		const at = list.indexOf(document.activeElement as HTMLElement);
		if (event.key === 'ArrowDown') focusItem(at + 1);
		else if (event.key === 'ArrowUp') focusItem(at - 1);
		else if (event.key === 'Home') focusItem(0);
		else if (event.key === 'End') focusItem(list.length - 1);
		else if (event.key === 'Escape') hide(true);
		else if (event.key === 'Tab') {
			hide(false);
			return;
		} else return;
		event.preventDefault();
	}

	function onWindowPointer(event: PointerEvent) {
		if (open && root && !root.contains(event.target as Node)) hide(false);
	}
</script>

<svelte:window onpointerdown={onWindowPointer} />

{#snippet avatar(person: TaskPerson | null, family: boolean)}
	{#if family}
		<span aria-hidden="true">👪</span>
	{:else if person}
		<span
			class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold {person.tone}"
			aria-hidden="true">{person.initial}</span
		>
	{/if}
{/snippet}

<div class="relative min-w-0" bind:this={root}>
	<button
		bind:this={trigger}
		type="button"
		onclick={() => (open ? hide(false) : show())}
		onkeydown={onTriggerKey}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-controls="task-people-menu"
		aria-label="Show tasks for: {label}"
		class="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors {view ===
			'any' && member === null
			? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
			: 'border-primary bg-primary text-white'}"
	>
		{@render avatar(picked ?? (view === 'mine' ? me : null), view === 'any' && member === null)}
		<span class="truncate">{label}</span>
		<svg
			class="h-3.5 w-3.5 shrink-0"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2.5"
			aria-hidden="true"
		>
			<path stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6" />
		</svg>
	</button>

	{#if open}
		<div
			bind:this={menu}
			id="task-people-menu"
			role="menu"
			tabindex="-1"
			aria-label="Show tasks for"
			onkeydown={onMenuKey}
			class="absolute left-0 top-full z-40 mt-1 max-h-80 min-w-52 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-lg"
		>
			{#each options as option (option.key)}
				<button
					type="button"
					role="menuitemradio"
					aria-checked={option.checked}
					tabindex="-1"
					onclick={() => choose(option)}
					class="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 {option.checked
						? 'bg-primary-50 font-semibold text-primary-700'
						: 'text-slate-700 hover:bg-slate-100'}"
				>
					{@render avatar(option.person, option.key === 'any')}
					<span class="min-w-0 flex-1 truncate">{option.label}</span>
					{#if option.checked}<span aria-hidden="true">✓</span>{/if}
				</button>
			{/each}
		</div>
	{/if}
</div>
