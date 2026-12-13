<!--
	The one empty state every dashboard card wears: a soft panel that GROWS to
	fill its card (`flex-1`), so a card stretched to its row-mate's height reads
	as a deliberate, centred "nothing here" rather than a heading over a blank
	field. An icon, one line, an optional hint and an optional link.

	The card around it must be a flex column (`flex flex-col`) for the grow to
	take; on its own it still keeps a comfortable minimum height.
-->
<script lang="ts">
	type Icon = 'calendar' | 'check' | 'star' | 'kids' | 'cart' | 'board';

	interface Props {
		icon: Icon;
		title: string;
		hint?: string | null;
		href?: string | null;
		linkLabel?: string | null;
		/** Extra attributes for the link (tests address it by `data-testid`). */
		linkTestId?: string | null;
	}

	let { icon, title, hint = null, href = null, linkLabel = null, linkTestId = null }: Props = $props();

	const paths: Record<Icon, string[]> = {
		calendar: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
		check: ['M22 11.08V12a10 10 0 1 1-5.93-9.14', 'M22 4 12 14.01l-3-3'],
		star: [
			'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z'
		],
		kids: [
			'M9 7a3 3 0 1 0 0-.01',
			'M17 9a2 2 0 1 0 0-.01',
			'M3 21v-1a6 6 0 0 1 12 0v1',
			'M15 21v-1a4 4 0 0 1 6-3.46'
		],
		cart: [
			'M6 6h15l-1.5 9h-12z',
			'M6 6 5 3H2',
			'M9 20a1 1 0 1 0 0-.01',
			'M18 20a1 1 0 1 0 0-.01'
		],
		board: ['M4 4h6v16H4z', 'M14 4h6v10h-6z']
	};
</script>

<div
	data-testid="dashboard-empty"
	class="flex min-h-28 flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-slate-50/80 px-4 py-4 sm:min-h-36 sm:py-6 text-center ring-1 ring-slate-100 ring-inset"
>
	<span
		class="mb-1 flex h-9 w-9 sm:mb-1.5 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-white text-primary-500 shadow-sm ring-1 ring-slate-200"
		aria-hidden="true"
	>
		<svg
			class="h-5 w-5"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			{#each paths[icon] as d (d)}
				<path {d} />
			{/each}
		</svg>
	</span>
	<p class="text-sm font-medium text-slate-700">{title}</p>
	{#if hint}
		<p class="max-w-xs text-xs text-slate-500">{hint}</p>
	{/if}
	{#if href && linkLabel}
		<a
			{href}
			data-testid={linkTestId}
			class="mt-2 inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-primary-600 shadow-sm transition-colors hover:border-primary-200 hover:bg-primary-50 hover:text-primary-700"
		>
			{linkLabel}
		</a>
	{/if}
</div>
