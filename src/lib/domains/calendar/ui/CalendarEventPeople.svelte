<!--
	The "People" block on an Event (#366): Lodestone people tagged on it (chips,
	tap a name to see and add the documents linked to that person, x to untag)
	and a picker over everyone in Lodestone. Tagging sends the event to Lodestone
	as a date; later edits and deletes follow. Hidden until Lodestone is linked.
	Behaviour lives in `CalendarEventPeopleState`; this is layout only.

	Doc: ../README.md#lodestone-people
-->
<script lang="ts">
	import { createApiClient } from '$lib/kernel/client/apiClient';
	import { createCalendarApi } from '../calendar.api';
	import {
		CalendarEventPeopleState,
		pickerMatches,
		type EventPeopleApi
	} from '../calendar.eventPeople.state.svelte';

	interface Props {
		eventId: string;
		api?: EventPeopleApi;
	}
	let { eventId, api = createCalendarApi(createApiClient()) }: Props = $props();

	// svelte-ignore state_referenced_locally
	const model = new CalendarEventPeopleState(api, eventId);
	let picking = $state(false);
	let typed = $state('');
	let openContact = $state<string | null>(null);
	let docTitle = $state('');
	let docUrl = $state('');

	$effect(() => {
		void model.load();
	});

	const matches = $derived(pickerMatches(model.everyone, model.people, typed));

	function startPicking() {
		picking = true;
		void model.loadEveryone();
	}

	async function pick(person: { id: string; name: string }) {
		typed = '';
		await model.add(person);
		picking = false;
	}

	function toggle(contactId: string) {
		openContact = openContact === contactId ? null : contactId;
		if (openContact && !model.documents[contactId]) void model.loadDocuments(contactId);
	}

	async function addDoc(contactId: string) {
		if (await model.addDocument(contactId, docTitle, docUrl)) {
			docTitle = '';
			docUrl = '';
		}
	}
</script>

{#if model.loading || model.linked}
	<div class="space-y-2" data-testid="event-people">
		<div class="flex items-center justify-between">
			<h3 class="text-sm font-medium text-slate-700">People</h3>
			{#if !picking && !model.loading}
				<button
					type="button"
					onclick={startPicking}
					class="text-xs font-medium text-primary-600 hover:underline">+ Add person…</button
				>
			{/if}
		</div>

		{#if model.loading}
			<div class="h-6 w-1/2 animate-pulse rounded bg-slate-100"></div>
		{:else if model.people.length === 0 && !picking}
			<p class="text-xs text-slate-500">
				Add people from Lodestone and this event shows on their page there.
			</p>
		{:else}
			<ul class="flex flex-wrap gap-1.5">
				{#each model.people as person (person.contactId)}
					<li
						class="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-0.5 pl-2.5 pr-1 text-xs text-slate-700"
					>
						<button
							type="button"
							class="hover:underline"
							aria-expanded={openContact === person.contactId}
							onclick={() => toggle(person.contactId)}>{person.name}</button
						>
						<button
							type="button"
							class="rounded-full px-1.5 text-slate-500 hover:bg-slate-200"
							aria-label={`Remove ${person.name}`}
							disabled={model.saving}
							onclick={() => model.remove(person.contactId)}>×</button
						>
					</li>
				{/each}
			</ul>
		{/if}

		{#if openContact}
			{@const docs = model.documents[openContact]}
			<div
				class="rounded-lg border border-slate-200 bg-white p-3 text-xs"
				data-testid="person-docs"
			>
				<p class="mb-1 font-medium text-slate-700">Documents linked to this person</p>
				{#if docs === undefined}
					<div class="h-5 w-2/3 animate-pulse rounded bg-slate-100"></div>
				{:else if docs.length === 0}
					<p class="text-slate-500">None yet.</p>
				{:else}
					<ul class="space-y-1">
						{#each docs as doc (doc.id)}
							<li class="flex items-center justify-between gap-2">
								<a
									href={doc.url}
									target="_blank"
									rel="noopener noreferrer"
									class="truncate text-primary-600 hover:underline">{doc.title}</a
								>
								<button
									type="button"
									class="text-slate-500 hover:text-slate-800"
									aria-label={`Remove ${doc.title}`}
									onclick={() => model.removeDocument(openContact ?? '', doc.id)}>×</button
								>
							</li>
						{/each}
					</ul>
				{/if}
				<form
					class="mt-2 flex flex-wrap gap-1.5"
					onsubmit={(event) => {
						event.preventDefault();
						void addDoc(openContact ?? '');
					}}
				>
					<input
						class="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1"
						placeholder="Title"
						bind:value={docTitle}
					/>
					<input
						class="min-w-0 flex-[2] rounded border border-slate-300 px-2 py-1"
						placeholder="https://… (Nextcloud, Drive, Paperless)"
						bind:value={docUrl}
					/>
					<button
						type="submit"
						disabled={model.documentsBusy === openContact || docUrl.trim() === ''}
						class="rounded bg-primary-600 px-2.5 py-1 font-medium text-white disabled:opacity-50"
						>Add</button
					>
				</form>
			</div>
		{/if}

		{#if picking}
			<div class="space-y-1">
				<input
					class="w-full rounded border border-slate-300 px-2 py-1 text-sm"
					placeholder="Search your Lodestone people"
					bind:value={typed}
					aria-label="Search your Lodestone people"
				/>
				{#if !model.everyoneLoaded}
					<div class="h-5 w-1/2 animate-pulse rounded bg-slate-100"></div>
				{:else if matches.length === 0}
					<p class="text-xs text-slate-500">No one matches.</p>
				{:else}
					<ul class="flex flex-wrap gap-1.5">
						{#each matches as person (person.id)}
							<li>
								<button
									type="button"
									class="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs hover:bg-slate-100"
									onclick={() => pick(person)}>{person.name}</button
								>
							</li>
						{/each}
					</ul>
				{/if}
				<button
					type="button"
					class="text-xs text-slate-500 hover:underline"
					onclick={() => {
						picking = false;
						typed = '';
					}}>Cancel</button
				>
			</div>
		{/if}

		{#if model.message}
			<p class="text-xs text-amber-700" role="status">{model.message}</p>
		{/if}
	</div>
{/if}
