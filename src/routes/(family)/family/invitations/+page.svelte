<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import FamilyInvitationsScreen from '$lib/domains/family/ui/FamilyInvitationsScreen.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Family Invitations - Family Planz</title>
</svelte:head>

<FamilyInvitationsScreen {data} refresh={invalidateAll} />
