<!--
	The account group: the app chrome and the legacy content column. The
	`flex-grow` wrapper is the legacy `(calendar)/account/+layout.svelte` div —
	a page's `mx-auto max-w-md` block must be a block child of a block, or its
	auto margins shrink it to its text width as a flex item.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import AlertsBell from '$lib/domains/alerts/ui/AlertsBell.svelte';
	import { createShellPorts } from '$lib/screens/shell';
	// The file directly: `../ui` also re-exports the error card and the group
	// frame, so importing it put their graph in this layout (ADR 0010).
	import ShellRoot from '$lib/screens/shell/ui/ShellRoot.svelte';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	const ports = createShellPorts();
</script>

{#snippet bell()}<AlertsBell navigate={goto} />{/snippet}
<ShellRoot {page} user={data.user} {ports} {bell}>
	<main id="main" class="flex-grow pb-20 md:pb-0 print:pb-0">
		{@render children()}
	</main>
</ShellRoot>
