<!--
	The "Linked" block: chips for what a Task, Event, shopping item or Bill is
	linked to (tap a chip to open it, x to unlink) and a small picker to add a
	link. Behaviour lives in `LinksState`; this is layout only. Routes embed it in
	the task sheet and the event page through a snippet (a lower-ranked domain
	cannot import this one).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import SearchPicker from '$lib/kernel/ui/SearchPicker.svelte';
	import { createLinksApi, type LinksApi } from '../links.api';
	import type { LinkKind } from '../links.rules';
	import { LINK_KIND_LABEL, LinksState } from '../links.state.svelte';

	interface Props {
		kind: LinkKind;
		id: string;
		api?: LinksApi;
		/** Called after a date-follow switch moved the Task's due date. */
		onTaskDateChanged?: () => void;
	}
	let { kind, id, api = createLinksApi(), onTaskDateChanged }: Props = $props();

	const model = new LinksState({ api, self: { kind, id }, onTaskDateChanged });
	let picking = $state(false);
	let root = $state<HTMLElement>();

	$effect(() => {
		void model.load();
	});

	const HREF: Partial<Record<LinkKind, (id: string) => string>> = {
		event: (eventId) => `/calendar/event/${encodeURIComponent(eventId)}`,
		grocery_item: () => '/calendar/groceries',
		task: () => '/calendar/tasks',
		bill: () => '/calendar/bills'
	};

	const EMPTY_TEXT: Record<LinkKind, string> = {
		task: 'No other tasks to link',
		event: 'No upcoming events to link',
		grocery_item: 'Nothing on the shopping list',
		bill: 'No bills yet. Connect Budget on the Bills page to see yours'
	};

	function startPicking() {
		picking = true;
		void model.loadCandidates();
		// On a phone this block sits at the bottom of a scrolling sheet: bring the
		// open picker (and room for its list) into view.
		void tick().then(() => root?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }));
	}
</script>

<div class="space-y-2" data-testid="linked-items" bind:this={root}>
	<div class="flex items-center justify-between">
		<h3 class="text-sm font-medium text-slate-700">Linked</h3>
		{#if !picking}
			<button
				type="button"
				onclick={startPicking}
				class="text-xs font-medium text-primary-600 hover:underline">+ Link…</button
			>
		{/if}
	</div>

	{#if model.loading}
		<div class="h-6 w-1/2 animate-pulse rounded bg-slate-100"></div>
	{:else if model.links.length === 0 && !picking}
		<p class="text-xs text-slate-500">Nothing linked yet.</p>
	{:else}
		<ul class="flex flex-wrap gap-1.5">
			{#each model.links as link (link.id)}
				{@const href = HREF[link.other.kind]?.(link.other.id)}
				<li
					class="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-0.5 pl-2.5 pr-1 text-xs text-slate-700"
				>
					<span class="text-slate-400">{LINK_KIND_LABEL[link.other.kind]}</span>
					{#if href}
						<a {href} class="max-w-48 truncate hover:underline" class:line-through={link.other.done}
							>{link.other.title}</a
						>
					{:else}
						<span class="max-w-48 truncate" class:line-through={link.other.done}>
							{link.other.title}{link.other.amountCents !== null
								? ` · $${(link.other.amountCents / 100).toFixed(2)}`
								: ''}
						</span>
					{/if}
					{#if kind === 'task' && link.other.kind === 'event'}
						<button
							type="button"
							aria-pressed={link.followDate}
							title={link.followDate
								? 'Due date follows this event (tap to stop)'
								: 'Make the due date follow this event'}
							aria-label={`Due date follows ${link.other.title}`}
							onclick={() => model.setFollowDate(link.id, !link.followDate)}
							class="rounded-full px-1.5 {link.followDate
								? 'bg-primary-100 text-primary-700'
								: 'text-slate-400 hover:bg-slate-200 hover:text-slate-700'}">📅</button
						>
					{/if}
					<button
						type="button"
						onclick={() => model.remove(link.id)}
						class="rounded-full px-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
						aria-label={`Unlink ${link.other.title}`}>✕</button
					>
				</li>
			{/each}
		</ul>
	{/if}

	{#if picking}
		<div class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
			{#if model.kinds.length > 1}
				<div class="flex flex-wrap gap-1" role="group" aria-label="Link to">
					{#each model.kinds as k (k)}
						<button
							type="button"
							aria-pressed={model.pickKind === k}
							onclick={() => model.chooseKind(k)}
							class="rounded-full px-3 py-1 text-xs font-medium {model.pickKind === k
								? 'bg-primary-600 text-white'
								: 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'}"
							>{LINK_KIND_LABEL[k]}</button
						>
					{/each}
				</div>
			{/if}
			<div class="flex items-center gap-2">
				<div class="min-w-0 flex-1">
					<SearchPicker
						label={`Choose ${LINK_KIND_LABEL[model.pickKind].toLowerCase()} to link`}
						placeholder={`Search ${LINK_KIND_LABEL[model.pickKind].toLowerCase()}s…`}
						emptyText={EMPTY_TEXT[model.pickKind]}
						loading={model.candidatesLoading || model.adding}
						limit={50}
						items={model.available.map((c) => ({ id: c.id, label: c.title, hint: c.hint }))}
						onpick={(id) => {
							model.pickId = id;
							return model.add();
						}}
					/>
				</div>
				<button
					type="button"
					onclick={() => (picking = false)}
					class="text-sm font-medium text-slate-500 hover:text-slate-800">Done</button
				>
			</div>
		</div>
	{/if}

	{#if model.error}
		<p class="text-xs text-red-600" role="alert">{model.error}</p>
	{/if}
</div>
