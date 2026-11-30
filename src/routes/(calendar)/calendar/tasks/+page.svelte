<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import TasksScreen from '$lib/domains/tasks/ui/TasksScreen.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Tasks - Family Planz</title>
</svelte:head>

<TasksScreen {data} refresh={invalidateAll} />
