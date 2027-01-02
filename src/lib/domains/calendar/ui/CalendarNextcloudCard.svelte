<!--
	The Nextcloud card: connect a Nextcloud server with an app password so files
	there can be picked and linked to events and tasks. Off until connected.
	Lives on Account › Calendar. The api comes in as a prop for tests.

	Doc: ../README.md#nextcloud
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { createApiClient } from '$lib/kernel/client/apiClient';
	import { createCalendarApi } from '../calendar.api';
	import { CalendarNextcloudState, type NextcloudApi } from '../calendar.nextcloud.state.svelte';

	interface Props {
		api?: NextcloudApi;
	}

	let { api = createCalendarApi(createApiClient()) }: Props = $props();

	// svelte-ignore state_referenced_locally
	const nextcloud = new CalendarNextcloudState(api);
	onMount(() => {
		void nextcloud.load();
	});
</script>

<section
	id="nextcloud"
	class="mt-8 border-t border-slate-200 pt-6"
	aria-labelledby="nextcloud-title"
>
	<h3 id="nextcloud-title" class="mb-1 text-base font-semibold text-slate-900">
		Nextcloud {#if nextcloud.link?.linked}<span
				class="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 align-middle text-xs font-medium text-emerald-700"
				>Connected</span
			>{:else}<span
				class="ml-2 rounded-full bg-slate-100 px-2 py-0.5 align-middle text-xs font-medium text-slate-500"
				>Not connected</span
			>{/if}
	</h3>
	<p class="mb-4 text-sm text-slate-600">
		Connect your Nextcloud to pick files and folders when you add a document link to an event or a
		task. In Nextcloud, open Settings › Security and create an app password, so your real password
		is never shared. The app password is stored encrypted and is never shown again.
	</p>

	{#if nextcloud.busy === 'loading' && !nextcloud.link}
		<div class="h-16 animate-pulse rounded-lg bg-slate-100" aria-label="Loading"></div>
	{:else}
		{#if nextcloud.link?.linked}
			<p class="mb-3 text-sm text-slate-700">
				Connected as <span class="font-semibold">{nextcloud.link.username}</span>.
				{#if nextcloud.link.needsNewPassword}
					<span class="text-red-700"
						>Nextcloud stopped accepting the app password. Enter a new one.</span
					>
				{/if}
			</p>
		{/if}
		<form
			class="space-y-3"
			onsubmit={(event) => {
				event.preventDefault();
				void nextcloud.save();
			}}
		>
			<label class="block text-sm font-medium text-slate-700">
				Server address
				<input
					type="url"
					required
					placeholder="https://cloud.example.com"
					bind:value={nextcloud.baseUrl}
					class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
				/>
			</label>
			<label class="block text-sm font-medium text-slate-700">
				Username
				<input
					type="text"
					required
					autocomplete="off"
					bind:value={nextcloud.username}
					class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
				/>
			</label>
			<label class="block text-sm font-medium text-slate-700">
				App password
				<input
					type="password"
					autocomplete="new-password"
					required={!nextcloud.link?.linked}
					placeholder={nextcloud.link?.linked ? 'Leave empty to keep the saved one' : ''}
					bind:value={nextcloud.appPassword}
					class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
				/>
			</label>
			<div class="flex flex-wrap gap-2">
				<button
					type="submit"
					disabled={nextcloud.busy !== null}
					class="min-h-11 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
				>
					{nextcloud.busy === 'saving' ? 'Checking…' : nextcloud.link?.linked ? 'Save' : 'Connect'}
				</button>
				{#if nextcloud.link?.linked}
					<button
						type="button"
						disabled={nextcloud.busy !== null}
						onclick={() => void nextcloud.remove()}
						class="min-h-11 rounded-full px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
					>
						{nextcloud.busy === 'removing' ? 'Disconnecting…' : 'Disconnect'}
					</button>
				{/if}
			</div>
		</form>
		{#if nextcloud.note}
			<p
				class="mt-3 text-sm font-semibold {nextcloud.note.ok ? 'text-slate-900' : 'text-red-700'}"
				role="status"
			>
				{nextcloud.note.line}
			</p>
		{/if}
	{/if}
</section>
