<script lang="ts">
	import { page } from '$app/state';
	import { LinkedItems } from '$lib/domains/links/ui';
	import GroceriesScreen from '$lib/domains/groceries/ui/GroceriesScreen.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<GroceriesScreen {data} scopeParam={page.url.searchParams.get('scope')}>
	{#snippet itemExtras(itemId)}
		<LinkedItems kind="grocery_item" id={itemId} />
	{/snippet}
</GroceriesScreen>
