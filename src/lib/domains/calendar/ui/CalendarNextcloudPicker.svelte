<!--
	Pick a file or folder from the connected Nextcloud, one folder at a time.
	Choosing an entry hands its link and name to `onpick`. Shown only when
	connected (the parent checks). The api comes in as a prop for tests.

	Doc: ../README.md#nextcloud
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { createApiClient } from '$lib/kernel/client/apiClient';
	import { createCalendarApi } from '../calendar.api';
	import type { CalendarNextcloudEntryWire } from '../calendar.contract';
	import { CalendarNextcloudPickerState } from '../calendar.nextcloud.state.svelte';

	interface Props {
		onpick: (entry: CalendarNextcloudEntryWire) => void;
		oncancel: () => void;
		api?: Pick<ReturnType<typeof createCalendarApi>, 'browseNextcloud'>;
	}

	let { onpick, oncancel, api = createCalendarApi(createApiClient()) }: Props = $props();

	// svelte-ignore state_referenced_locally
	const picker = new CalendarNextcloudPickerState(api);
	onMount(() => {
		void picker.open();
	});

	// A big folder is searched, not scrolled: narrow by name as you type.
	let filter = $state('');
	const entries = $derived.by(() => {
		const all = picker.page?.entries ?? [];
		const q = filter.trim().toLowerCase();
		return q ? all.filter((e) => e.name.toLowerCase().includes(q)) : all;
	});
	const searchable = $derived((picker.page?.entries.length ?? 0) > 6);
</script>

<div class="mt-2 rounded-lg border border-slate-200 p-2" aria-label="Nextcloud files">
	<div class="flex items-center justify-between gap-2">
		<p class="min-w-0 truncate text-sm font-semibold text-slate-900">
			Nextcloud{picker.page?.path ? `: ${picker.page.path}` : ''}
		</p>
		<div class="flex gap-1">
			{#if picker.page?.parent != null}
				<button
					type="button"
					disabled={picker.busy}
					onclick={() => void picker.up()}
					class="min-h-11 rounded-full px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
				>
					Up
				</button>
			{/if}
			<button
				type="button"
				onclick={oncancel}
				class="min-h-11 rounded-full px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
			>
				Close
			</button>
		</div>
	</div>
	{#if picker.busy && !picker.page}
		<div class="h-16 animate-pulse rounded bg-slate-100" aria-label="Loading"></div>
	{:else if picker.error}
		<p class="text-sm text-red-700" role="alert">{picker.error}</p>
	{:else if picker.page}
		{#if picker.page.entries.length === 0}
			<p class="text-sm text-slate-500">Nothing in this folder.</p>
		{/if}
		{#if searchable}
			<input
				type="search"
				aria-label="Search this folder"
				placeholder="Search this folder…"
				bind:value={filter}
				class="mb-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
			/>
		{/if}
		{#if picker.page.entries.length > 0 && entries.length === 0}
			<p class="px-2 py-2 text-sm text-slate-500">No file or folder matches “{filter}”.</p>
		{/if}
		<ul class="max-h-64 overflow-y-auto">
			{#each entries as entry (entry.path)}
				<li class="flex items-center justify-between gap-2">
					<button
						type="button"
						disabled={picker.busy}
						onclick={() => (entry.folder ? void picker.enter(entry) : onpick(entry))}
						class="min-h-11 min-w-0 flex-1 truncate rounded px-2 text-left text-sm text-slate-900 hover:bg-slate-50"
					>
						{entry.folder ? '📁 ' : '📄 '}{entry.name}
					</button>
					{#if entry.folder}
						<button
							type="button"
							onclick={() => onpick(entry)}
							class="min-h-11 rounded-full px-3 text-sm font-semibold text-primary-600 hover:bg-slate-50"
						>
							Link folder
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
