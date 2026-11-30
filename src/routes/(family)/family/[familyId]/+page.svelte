<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import FamilyHubScreen from '$lib/screens/familyHub/ui/FamilyHubScreen.svelte';
	let { data, form } = $props();
</script>

<svelte:head>
	<title>{data.family?.name || 'Family'} - Family Planz</title>
</svelte:head>

<FamilyHubScreen {data} {form} refresh={invalidateAll} {enhance} />
