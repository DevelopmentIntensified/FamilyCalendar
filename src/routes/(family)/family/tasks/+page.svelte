<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import FamilyBoardScreen from '$lib/screens/familyHub/ui/FamilyBoardScreen.svelte';
	let { data } = $props();
</script>

<svelte:head>
	<title>Family Task Board - Family Planz</title>
</svelte:head>

<FamilyBoardScreen {data} refresh={invalidateAll} />
