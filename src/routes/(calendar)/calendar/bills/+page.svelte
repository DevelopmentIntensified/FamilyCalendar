<script lang="ts">
	import { BillsScreen } from '$lib/domains/budget/ui';
	import { LinkedItems } from '$lib/domains/links/ui';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<BillsScreen connection={data.connection}>
	{#snippet billExtras(billId)}
		<LinkedItems kind="bill" id={billId} />
	{/snippet}
</BillsScreen>
