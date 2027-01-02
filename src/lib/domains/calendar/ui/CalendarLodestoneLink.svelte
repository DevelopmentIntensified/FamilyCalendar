<!--
	The Lodestone link card (#361): address, agent token (write-only), the
	calendar dates land in, Save, Sync now, Unlink, and the inline result.
	Lives on Account › Calendar. The api comes in as a prop for tests.

	Doc: ../README.md#lodestone-link
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { createApiClient } from '$lib/kernel/client/apiClient';
	import { createCalendarApi } from '../calendar.api';
	import { CalendarLodestoneState, type LodestoneApi } from '../calendar.lodestone.state.svelte';

	interface Props {
		api?: LodestoneApi;
	}

	let { api = createCalendarApi(createApiClient()) }: Props = $props();

	// svelte-ignore state_referenced_locally
	const lodestone = new CalendarLodestoneState(api);
	onMount(() => {
		void lodestone.load();
	});

	const linked = $derived(lodestone.link?.linked === true);
	const lastSynced = $derived(
		lodestone.link?.lastSyncedAt ? new Date(lodestone.link.lastSyncedAt).toLocaleString() : null
	);
</script>

<section
	id="lodestone"
	class="mt-8 border-t border-slate-200 pt-6"
	aria-labelledby="lodestone-title"
>
	<h3 id="lodestone-title" class="mb-1 text-base font-semibold text-slate-900">
		Lodestone {#if linked}<span
				class="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 align-middle text-xs font-medium text-emerald-700"
				>Connected</span
			>{:else}<span
				class="ml-2 rounded-full bg-slate-100 px-2 py-0.5 align-middle text-xs font-medium text-slate-500"
				>Not connected</span
			>{/if}
	</h3>
	<p class="mb-4 text-sm text-slate-600">
		Link your Lodestone to put its birthdays, anniversaries and other dates on a calendar here, and
		to add the birthdays you keep here (yearly all-day events like “Sam's birthday”) to the matching
		Lodestone person. Each sync adds only what's new.
	</p>

	{#if lodestone.busy === 'loading' && !lodestone.link}
		<div class="h-24 animate-pulse rounded-lg bg-slate-100" aria-label="Loading"></div>
	{:else}
		<form
			class="space-y-3"
			onsubmit={(event) => {
				event.preventDefault();
				void lodestone.save();
			}}
		>
			<label class="block text-sm font-medium text-slate-700">
				Lodestone address
				<input
					type="url"
					required
					placeholder="https://lodestone.example.com"
					bind:value={lodestone.baseUrl}
					class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
				/>
			</label>
			<label class="block text-sm font-medium text-slate-700">
				Agent token
				<input
					type="password"
					autocomplete="off"
					placeholder={linked ? 'Saved. Paste a new one to replace it.' : 'lds_…'}
					bind:value={lodestone.token}
					class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
				/>
				<span class="mt-1 block text-xs font-normal text-slate-500">
					Make one on Lodestone's Agents page with contacts:read, plus contacts:write to send
					birthdays back.
				</span>
			</label>
			{#if (lodestone.link?.calendars.length ?? 0) > 1}
				<label class="block text-sm font-medium text-slate-700">
					Put Lodestone dates on
					<select
						bind:value={lodestone.calendarId}
						class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
					>
						{#each lodestone.link?.calendars ?? [] as calendar (calendar.id)}
							<option value={calendar.id}>{calendar.name}</option>
						{/each}
					</select>
				</label>
			{/if}
			{#if lodestone.link?.needsNewToken}
				<p class="text-sm text-amber-700">
					The saved token can no longer be read. Paste a new one.
				</p>
			{/if}
			<div class="flex flex-wrap gap-2">
				<button
					type="submit"
					disabled={lodestone.busy !== null}
					class="min-h-11 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
				>
					{lodestone.busy === 'saving' ? 'Checking…' : linked ? 'Save' : 'Link Lodestone'}
				</button>
				{#if linked}
					<button
						type="button"
						disabled={lodestone.busy !== null}
						onclick={() => void lodestone.sync()}
						class="min-h-11 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
					>
						{lodestone.busy === 'syncing' ? 'Syncing…' : 'Sync now'}
					</button>
					<button
						type="button"
						disabled={lodestone.busy !== null}
						onclick={() => void lodestone.remove()}
						class="min-h-11 rounded-full px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
					>
						{lodestone.busy === 'removing' ? 'Unlinking…' : 'Unlink'}
					</button>
				{/if}
			</div>
		</form>
		{#if linked}
			<p class="mt-3 text-xs text-slate-500">
				Dates go on {lodestone.link?.calendarName ?? 'your calendar'}.
				{lastSynced ? `Last synced ${lastSynced}.` : 'Not synced yet.'}
			</p>
		{/if}
		{#if lodestone.note}
			<div class="mt-3 space-y-1" role="status">
				<p class="text-sm font-semibold {lodestone.note.ok ? 'text-slate-900' : 'text-red-700'}">
					{lodestone.note.line}
				</p>
				{#each lodestone.note.details as detail (detail)}
					<p class="text-xs text-slate-600">{detail}</p>
				{/each}
			</div>
		{/if}
	{/if}
</section>
