<!--
	The calendar feeds card: subscribe a calendar to an ICS feed address (the
	McKinney Ave leases app publishes one), read it again, or unsubscribe.
	Lives on Account › Calendar. The api comes in as a prop for tests.

	Doc: ../README.md#ics-feeds-and-document-links
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { createApiClient } from '$lib/kernel/client/apiClient';
	import { createCalendarApi } from '../calendar.api';
	import { CalendarFeedsState, type FeedsApi } from '../calendar.feeds.state.svelte';

	interface Props {
		api?: FeedsApi;
	}

	let { api = createCalendarApi(createApiClient()) }: Props = $props();

	// svelte-ignore state_referenced_locally
	const feeds = new CalendarFeedsState(api);
	onMount(() => {
		void feeds.load();
	});
</script>

<section id="feeds" class="mt-8 border-t border-slate-200 pt-6" aria-labelledby="feeds-title">
	<h3 id="feeds-title" class="mb-1 text-base font-semibold text-slate-900">Calendar feeds</h3>
	<p class="mb-4 text-sm text-slate-600">
		Subscribe to a calendar feed address (.ics), like your leases page, to show its dates here. Each
		sync adds new dates, updates changed ones and removes the ones the feed dropped. A date you
		delete here stays deleted.
	</p>

	{#if feeds.busy === 'loading' && !feeds.data}
		<div class="h-16 animate-pulse rounded-lg bg-slate-100" aria-label="Loading"></div>
	{:else}
		{#if (feeds.data?.feeds.length ?? 0) === 0}
			<p class="mb-4 rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
				No feeds yet. Paste a feed address below to subscribe.
			</p>
		{:else}
			<ul class="mb-4 space-y-2">
				{#each feeds.data?.feeds ?? [] as feed (feed.id)}
					<li class="rounded-lg border border-slate-200 p-3">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div class="min-w-0">
								<p class="truncate text-sm font-semibold text-slate-900">{feed.name}</p>
								<p class="text-xs text-slate-500">
									On {feed.calendarName}.
									{feed.lastSyncedAt
										? `Last synced ${new Date(feed.lastSyncedAt).toLocaleString()}.`
										: 'Not synced yet.'}
								</p>
								{#if feed.lastError}
									<p class="text-xs text-red-700">{feed.lastError}</p>
								{/if}
							</div>
							<div class="flex gap-2">
								<button
									type="button"
									disabled={feeds.busy !== null}
									onclick={() => void feeds.sync(feed.id)}
									class="min-h-11 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
								>
									{feeds.busy === `sync:${feed.id}` ? 'Syncing…' : 'Sync now'}
								</button>
								<button
									type="button"
									disabled={feeds.busy !== null}
									onclick={() => void feeds.remove(feed.id)}
									class="min-h-11 rounded-full px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
								>
									{feeds.busy === `remove:${feed.id}` ? 'Removing…' : 'Unsubscribe'}
								</button>
							</div>
						</div>
					</li>
				{/each}
			</ul>
		{/if}

		<form
			class="space-y-3"
			onsubmit={(event) => {
				event.preventDefault();
				void feeds.add();
			}}
		>
			<label class="block text-sm font-medium text-slate-700">
				Feed address
				<input
					type="url"
					required
					placeholder="https://leases.example.com/calendar.ics"
					bind:value={feeds.url}
					class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
				/>
				<span class="mt-1 block text-xs font-normal text-slate-500">
					Use the full private link if the feed needs a token. The address is kept private to you.
				</span>
			</label>
			<label class="block text-sm font-medium text-slate-700">
				Name (optional)
				<input
					type="text"
					maxlength="80"
					placeholder="Leases"
					bind:value={feeds.name}
					class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
				/>
			</label>
			{#if (feeds.data?.calendars.length ?? 0) > 1}
				<label class="block text-sm font-medium text-slate-700">
					Show its dates on
					<select
						bind:value={feeds.calendarId}
						class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
					>
						{#each feeds.data?.calendars ?? [] as calendar (calendar.id)}
							<option value={calendar.id}>{calendar.name}</option>
						{/each}
					</select>
				</label>
			{/if}
			<button
				type="submit"
				disabled={feeds.busy !== null}
				class="min-h-11 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
			>
				{feeds.busy === 'adding' ? 'Reading the feed…' : 'Subscribe'}
			</button>
		</form>
		{#if feeds.note}
			<p
				class="mt-3 text-sm font-semibold {feeds.note.ok ? 'text-slate-900' : 'text-red-700'}"
				role="status"
			>
				{feeds.note.line}
			</p>
		{/if}
	{/if}
</section>
