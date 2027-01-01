<!--
	The "Linked" block: chips for what a Task, Event, shopping item or Bill is
	linked to (tap a chip to open it, x to unlink) and a small picker to add a
	link. Behaviour lives in `LinksState`; this is layout only. Routes embed it in
	the task sheet and the event page through a snippet (a lower-ranked domain
	cannot import this one).
-->
<script lang="ts">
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

	$effect(() => {
		void model.load();
	});

	const HREF: Partial<Record<LinkKind, (id: string) => string>> = {
		event: (eventId) => `/calendar/event/${encodeURIComponent(eventId)}`,
		grocery_item: () => '/calendar/groceries',
		task: () => '/calendar/tasks',
		bill: () => '/calendar/bills'
	};

	function startPicking() {
		picking = true;
		void model.loadCandidates();
	}
</script>

<div class="space-y-2" data-testid="linked-items">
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
		<div class="flex flex-wrap items-center gap-2">
			{#if model.kinds.length > 1}
				<select
					aria-label="Link to"
					value={model.pickKind}
					onchange={(e) => model.chooseKind(e.currentTarget.value as LinkKind)}
					class="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
				>
					{#each model.kinds as k (k)}
						<option value={k}>{LINK_KIND_LABEL[k]}</option>
					{/each}
				</select>
			{/if}
			<select
				aria-label={`Choose ${LINK_KIND_LABEL[model.pickKind].toLowerCase()} to link`}
				bind:value={model.pickId}
				disabled={model.candidatesLoading}
				class="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
			>
				<option value="">{model.candidatesLoading ? 'Loading…' : 'Choose…'}</option>
				{#each model.available as c (c.id)}
					<option value={c.id}>{c.title}{c.hint ? ` (${c.hint})` : ''}</option>
				{/each}
			</select>
			<button
				type="button"
				onclick={() => model.add()}
				disabled={!model.pickId || model.adding}
				class="rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
				>{model.adding ? 'Linking…' : 'Link'}</button
			>
			<button
				type="button"
				onclick={() => (picking = false)}
				class="text-sm text-slate-500 hover:underline">Done</button
			>
		</div>
	{/if}

	{#if model.error}
		<p class="text-xs text-red-600" role="alert">{model.error}</p>
	{/if}
</div>
