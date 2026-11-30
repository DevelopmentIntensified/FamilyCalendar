<script lang="ts">
	import CalendarImportScreen from '$lib/domains/calendar/ui/CalendarImportScreen.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Import a Calendar - Family Planz</title>
</svelte:head>

<CalendarImportScreen {data} />
