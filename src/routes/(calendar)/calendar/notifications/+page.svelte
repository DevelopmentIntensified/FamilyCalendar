<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import AlertsFeed from '$lib/domains/alerts/ui/AlertsFeed.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>Notifications - Family Planz</title>
</svelte:head>

<AlertsFeed
	notifications={data.notifications}
	unreadCount={data.unreadCount}
	refresh={invalidateAll}
	navigate={goto}
/>
