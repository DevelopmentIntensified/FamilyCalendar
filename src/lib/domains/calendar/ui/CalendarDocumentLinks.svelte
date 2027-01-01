<!--
	Document links on an event or a task: a titled web address (Nextcloud, Drive,
	Paperless, any page), opened in a new tab. Only the address is stored. The api
	comes in as a prop for tests.

	Doc: ../README.md#ics-feeds-and-document-links
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { createApiClient } from '$lib/kernel/client/apiClient';
	import { createCalendarApi, type CalendarApi, type DocumentLinkKind } from '../calendar.api';
	import CalendarNextcloudPicker from './CalendarNextcloudPicker.svelte';
	import {
		CalendarDocumentLinksState,
		type DocumentLinksApi
	} from '../calendar.feeds.state.svelte';

	interface Props {
		kind: DocumentLinkKind;
		/** The event's master id or the task's id. */
		id: string;
		api?: DocumentLinksApi;
		/** Tells whether Nextcloud is connected and browses it; defaults to the real api. */
		nextcloud?: Pick<CalendarApi, 'getNextcloud' | 'browseNextcloud'>;
	}

	let {
		kind,
		id,
		api = createCalendarApi(createApiClient()),
		nextcloud = createCalendarApi(createApiClient())
	}: Props = $props();

	// svelte-ignore state_referenced_locally
	const docs = new CalendarDocumentLinksState(api, kind, id);
	let adding = $state(false);
	let picking = $state(false);
	let connected = $state(false);
	onMount(() => {
		void docs.load();
		// Nextcloud is optional: the picker shows only once it is connected.
		void (async () => {
			try {
				const result = await nextcloud.getNextcloud();
				connected = result.ok && result.data.linked === true;
			} catch {
				connected = false;
			}
		})();
	});

	async function picked(entry: { url: string; name: string }): Promise<void> {
		picking = false;
		await docs.addPicked(entry.url, entry.name);
	}

	async function submit(): Promise<void> {
		await docs.add();
		if (!docs.error) adding = false;
	}
</script>

<section class="mt-4" aria-label="Documents">
	<div class="flex items-center justify-between">
		<h4 class="text-sm font-semibold text-slate-900">Documents</h4>
		{#if !adding}
			{#if connected}
				<button
					type="button"
					onclick={() => (picking = !picking)}
					class="min-h-11 rounded-full px-3 text-sm font-semibold text-primary-600 hover:bg-slate-50"
				>
					From Nextcloud
				</button>
			{/if}
			<button
				type="button"
				onclick={() => (adding = true)}
				class="min-h-11 rounded-full px-3 text-sm font-semibold text-primary-600 hover:bg-slate-50"
			>
				Add link
			</button>
		{/if}
	</div>
	{#if !docs.loaded}
		<div class="h-8 animate-pulse rounded bg-slate-100" aria-label="Loading"></div>
	{:else if docs.links.length === 0 && !adding}
		<p class="text-sm text-slate-500">No documents linked.</p>
	{/if}
	<ul class="space-y-1">
		{#each docs.links as link (link.id)}
			<li class="flex items-center justify-between gap-2">
				<a
					href={link.url}
					target="_blank"
					rel="noopener noreferrer"
					class="min-w-0 truncate text-sm text-primary-600 underline">{link.title}</a
				>
				<button
					type="button"
					disabled={docs.busy !== null}
					aria-label="Remove {link.title}"
					onclick={() => void docs.remove(link.id)}
					class="min-h-11 rounded-full px-3 text-sm text-slate-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
				>
					Remove
				</button>
			</li>
		{/each}
	</ul>
	{#if picking}
		<CalendarNextcloudPicker
			api={nextcloud}
			onpick={(entry) => void picked(entry)}
			oncancel={() => (picking = false)}
		/>
	{/if}
	{#if adding}
		<form
			class="mt-2 space-y-2"
			onsubmit={(event) => {
				event.preventDefault();
				void submit();
			}}
		>
			<input
				type="text"
				required
				placeholder="Web address, like https://files.example.com/lease.pdf"
				aria-label="Web address"
				bind:value={docs.url}
				class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
			/>
			<input
				type="text"
				maxlength="120"
				placeholder="Title (optional)"
				aria-label="Title"
				bind:value={docs.title}
				class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
			/>
			<div class="flex gap-2">
				<button
					type="submit"
					disabled={docs.busy !== null}
					class="min-h-11 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
				>
					{docs.busy === 'adding' ? 'Adding…' : 'Add'}
				</button>
				<button
					type="button"
					onclick={() => (adding = false)}
					class="min-h-11 rounded-full px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
				>
					Cancel
				</button>
			</div>
		</form>
	{/if}
	{#if docs.error}
		<p class="mt-2 text-sm text-red-700" role="alert">{docs.error}</p>
	{/if}
</section>
