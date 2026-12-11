<!--
	The store field as a combobox (prod reports: "item search on store not
	showing items to choose from"; "drop-down that searches past as type and
	then add new if not exists"). Lists the family's previously used stores that
	match the comma segment being typed, and offers "Add “<typed>”" when the
	shop is new. Replaces the native `<datalist>`, which mobile browsers show
	unreliably and which filtered on the whole comma list.

	Pure view: the options come from `groceryStoreOptions`, the pick is the
	caller's (`groceryStoreInputWith`). Enter only picks while an option is
	active, so Enter on a plain field still submits the add form.

	Doc: ../README.md#public-interface
-->
<script lang="ts">
	import type { GroceryStoreOptions } from '../groceries.stores.rules';

	interface Props {
		value: string;
		options: GroceryStoreOptions;
		label: string;
		placeholder?: string;
		inputClass?: string;
		oninput: (value: string) => void;
		onpick: (store: string) => void;
	}

	let {
		value,
		options,
		label,
		placeholder = '',
		inputClass = '',
		oninput,
		onpick
	}: Props = $props();

	const listboxId = $props.id();
	let open = $state(false);
	let activeIndex = $state(-1);

	type Choice = { readonly store: string; readonly text: string };

	const choices = $derived<Choice[]>([
		...options.matches.map((store) => ({ store, text: store })),
		...(options.add ? [{ store: options.add, text: `Add “${options.add}”` }] : [])
	]);
	const expanded = $derived(open && choices.length > 0);

	function optionId(index: number): string {
		return `${listboxId}-${index}`;
	}

	function pick(choice: Choice) {
		onpick(choice.store);
		open = false;
		activeIndex = -1;
	}

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			open = false;
			activeIndex = -1;
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			open = true;
			if (choices.length === 0) return;
			const last = choices.length - 1;
			if (event.key === 'ArrowDown') activeIndex = activeIndex >= last ? 0 : activeIndex + 1;
			else activeIndex = activeIndex <= 0 ? last : activeIndex - 1;
			return;
		}
		if (event.key === 'Enter' && expanded && activeIndex >= 0 && activeIndex < choices.length) {
			event.preventDefault();
			pick(choices[activeIndex]);
		}
	}
</script>

<div class="relative min-w-0">
	<input
		type="text"
		class={inputClass}
		{value}
		{placeholder}
		aria-label={label}
		role="combobox"
		aria-autocomplete="list"
		aria-expanded={expanded}
		aria-controls={listboxId}
		aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
		autocomplete="off"
		oninput={(event) => {
			open = true;
			activeIndex = -1;
			oninput(event.currentTarget.value);
		}}
		onfocus={() => (open = true)}
		onblur={() => {
			open = false;
			activeIndex = -1;
		}}
		onkeydown={keydown}
	/>

	{#if expanded}
		<ul
			id={listboxId}
			role="listbox"
			aria-label="{label} options"
			class="absolute left-0 right-0 z-20 mt-1 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg"
		>
			{#each choices as choice, index (choice.text)}
				<li
					id={optionId(index)}
					role="option"
					aria-selected={index === activeIndex}
					class="min-h-[40px] cursor-pointer px-3 py-2 {index === activeIndex
						? 'bg-slate-100'
						: 'hover:bg-slate-50'} {choice.text === choice.store
						? 'text-slate-700'
						: 'font-semibold text-primary-600'}"
					onmousedown={(event) => {
						// Keep focus in the field so a tap picks instead of blurring first.
						event.preventDefault();
						pick(choice);
					}}
				>
					{choice.text}
				</li>
			{/each}
		</ul>
	{/if}
</div>
