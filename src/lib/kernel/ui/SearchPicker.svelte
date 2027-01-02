<!--
	A type-to-search picker for a long list of choices (replaces a giant
	`<select>`): the box filters as you type, Enter or a click picks, and a
	caller that can make new items offers "Create …" for text that matches
	nothing. Pure layout + local text; the caller owns what picking does.

	Doc: src/lib/kernel/README.md
-->
<script lang="ts">
	interface Item {
		readonly id: string;
		readonly label: string;
	}

	interface Props {
		items: readonly Item[];
		placeholder?: string;
		/** The accessible name of the box. */
		label: string;
		/** Offer "Create <text>" for text no item matches exactly; omit to only pick. */
		createLabel?: (text: string) => string;
		onpick: (id: string) => void | Promise<void>;
		oncreate?: (text: string) => void | Promise<void>;
		/** Most suggestions shown at once. */
		limit?: number;
	}

	let {
		items,
		placeholder = 'Search…',
		label,
		createLabel,
		onpick,
		oncreate,
		limit = 8
	}: Props = $props();

	let text = $state('');
	let focused = $state(false);

	const query = $derived(text.trim().toLowerCase());
	const matches = $derived(
		(query ? items.filter((item) => item.label.toLowerCase().includes(query)) : items).slice(
			0,
			limit
		)
	);
	const canCreate = $derived(
		!!oncreate &&
			query.length > 0 &&
			!items.some((item) => item.label.trim().toLowerCase() === query)
	);

	async function pick(id: string) {
		text = '';
		await onpick(id);
	}

	async function create() {
		const value = text.trim();
		if (!value || !oncreate) return;
		text = '';
		await oncreate(value);
	}

	async function onEnter(event: KeyboardEvent) {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		if (matches.length > 0 && query) await pick(matches[0].id);
		else if (canCreate) await create();
	}
</script>

<div class="relative min-w-0 flex-1">
	<input
		type="text"
		role="combobox"
		aria-label={label}
		aria-expanded={focused && (matches.length > 0 || canCreate)}
		aria-controls="search-picker-list"
		{placeholder}
		bind:value={text}
		onfocus={() => (focused = true)}
		onblur={() => setTimeout(() => (focused = false), 150)}
		onkeydown={onEnter}
		class="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
	/>
	{#if focused && (matches.length > 0 || canCreate)}
		<ul
			id="search-picker-list"
			role="listbox"
			class="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
		>
			{#each matches as item (item.id)}
				<li role="option" aria-selected="false">
					<button
						type="button"
						onmousedown={(event) => event.preventDefault()}
						onclick={() => pick(item.id)}
						class="block w-full truncate px-3 py-1.5 text-left text-sm text-slate-800 hover:bg-slate-100"
					>
						{item.label}
					</button>
				</li>
			{/each}
			{#if canCreate}
				<li role="option" aria-selected="false">
					<button
						type="button"
						onmousedown={(event) => event.preventDefault()}
						onclick={create}
						class="block w-full truncate px-3 py-1.5 text-left text-sm font-semibold text-primary-700 hover:bg-primary-50"
					>
						{createLabel ? createLabel(text.trim()) : `Create “${text.trim()}”`}
					</button>
				</li>
			{/if}
		</ul>
	{/if}
</div>
