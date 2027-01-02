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
		/** Small secondary text on the right of the row (a date, a store). */
		readonly hint?: string | null;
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
		/** Shown in the list when `items` is empty (nothing to choose) and there is nothing to create. */
		emptyText?: string;
		/** Disables the box and shows "Loading…" while choices are fetched. */
		loading?: boolean;
	}

	let {
		items,
		placeholder = 'Search…',
		label,
		createLabel,
		onpick,
		oncreate,
		limit = 8,
		emptyText,
		loading = false
	}: Props = $props();

	let text = $state('');
	let focused = $state(false);
	let active = $state(-1);
	let dropUp = $state(false);
	let box = $state<HTMLInputElement>();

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
		active = -1;
		await onpick(id);
	}

	async function create() {
		const value = text.trim();
		if (!value || !oncreate) return;
		text = '';
		await oncreate(value);
	}

	const showList = $derived(
		focused && !loading && (matches.length > 0 || canCreate || (!!emptyText && query === ''))
	);

	async function onEnter(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			focused = true;
			if (matches.length === 0) return;
			const last = matches.length - 1;
			active =
				event.key === 'ArrowDown'
					? active >= last
						? 0
						: active + 1
					: active <= 0
						? last
						: active - 1;
			return;
		}
		if (event.key === 'Escape') {
			focused = false;
			active = -1;
			return;
		}
		if (event.key !== 'Enter') return;
		event.preventDefault();
		if (active >= 0 && active < matches.length) await pick(matches[active].id);
		else if (matches.length > 0 && query) await pick(matches[0].id);
		else if (canCreate) await create();
	}
</script>

<div class="relative min-w-0 flex-1">
	<input
		type="text"
		role="combobox"
		aria-label={label}
		aria-expanded={showList}
		aria-controls="search-picker-list"
		aria-autocomplete="list"
		autocomplete="off"
		disabled={loading}
		placeholder={loading ? 'Loading…' : placeholder}
		bind:value={text}
		oninput={() => (active = -1)}
		bind:this={box}
		onfocus={() => {
			focused = true;
			// Near the bottom of a screen or sheet (a sticky footer hides ~90px),
			// open the list upward so it is not cut off.
			const rect = box?.getBoundingClientRect();
			if (rect) dropUp = rect.bottom + 270 > window.innerHeight - 90 && rect.top > 270;
		}}
		onblur={() => setTimeout(() => (focused = false), 150)}
		onkeydown={onEnter}
		class="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 disabled:opacity-60"
	/>
	{#if showList}
		<ul
			id="search-picker-list"
			role="listbox"
			class="absolute left-0 right-0 z-20 max-h-64 {dropUp
				? 'bottom-full mb-1'
				: 'mt-1'} overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
		>
			{#each matches as item, index (item.id)}
				<li role="option" aria-selected={index === active}>
					<button
						type="button"
						onmousedown={(event) => event.preventDefault()}
						onclick={() => pick(item.id)}
						class="flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left text-sm text-slate-800 hover:bg-slate-100 {index ===
						active
							? 'bg-slate-100'
							: ''}"
					>
						<span class="min-w-0 truncate">{item.label}</span>
						{#if item.hint}<span class="shrink-0 text-xs text-slate-400">{item.hint}</span>{/if}
					</button>
				</li>
			{/each}
			{#if matches.length === 0 && !canCreate && emptyText}
				<li class="px-3 py-2 text-sm text-slate-500" role="presentation">{emptyText}</li>
			{/if}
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
