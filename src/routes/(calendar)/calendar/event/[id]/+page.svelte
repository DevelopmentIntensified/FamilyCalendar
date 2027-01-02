<script lang="ts">
	import { goto } from '$app/navigation';
	import CalendarEventDetailScreen from '$lib/domains/calendar/ui/CalendarEventDetailScreen.svelte';
	import CalendarDocumentLinks from '$lib/domains/calendar/ui/CalendarDocumentLinks.svelte';
	import CalendarEventPeople from '$lib/domains/calendar/ui/CalendarEventPeople.svelte';
	import { LinkedItems } from '$lib/domains/links/ui';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>{data.event?.title || 'Event'} - Family Planz</title>
</svelte:head>

<CalendarEventDetailScreen {data} onnavigate={goto}>
	{#snippet eventExtras(eventId)}
		<CalendarEventPeople eventId={eventId.split('~')[0] ?? eventId} />
		<LinkedItems kind="event" id={eventId.split('~')[0]} />
		<CalendarDocumentLinks kind="event" id={eventId.split('~')[0] ?? eventId} />
	{/snippet}
</CalendarEventDetailScreen>
