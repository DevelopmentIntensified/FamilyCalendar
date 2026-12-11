<!--
	The `/admin/bugs` page body: heading, subtitle, "Export for agent" and
	feedback's bug register. Legacy
	`src/routes/(admin)/admin/bugs/+page.svelte` is the reference for the copy
	and the wrapper; the rows, the export text and the optimistic resolve are
	feedback's (`FeedbackBugRegisterState`), reached through its public entries.

	The page builds the state from `data` once: an optimistic resolve moves the
	row in the register and in the export text without a reload (issue 262),
	so no `enhance`/`invalidateAll` is needed.

	The bulk bar (issue 340): "Resolve all open (N)" asks first through
	kernel/ui's `ConfirmAction`, naming the count; "Resolve selected (K)"
	appears once a card is ticked. Both are one call, optimistic, and end in a
	toast with Undo.

	Doc: ../README.md#invariants
-->
<script lang="ts">
	import { FeedbackBugRegisterState, type FeedbackApi } from '$lib/domains/feedback';
	import { FeedbackExport, FeedbackRegister } from '$lib/domains/feedback/ui';
	import type { Toasts } from '$lib/kernel/client/toasts.svelte';
	import ConfirmAction from '$lib/kernel/ui/ConfirmAction.svelte';
	import type { AdminBugRegisterData } from '../admin.contract';
	import { adminToasts } from '../admin.toasts.state.svelte';

	interface Props {
		data: AdminBugRegisterData;
		api: FeedbackApi;
		/** The area's one toast list; a test passes its own. */
		toasts?: Toasts;
	}

	let { data, api, toasts = adminToasts }: Props = $props();

	const state = new FeedbackBugRegisterState(api, toasts, data, data.now, data.zone);

	const openCount = $derived(state.open.length);
	const selectedCount = $derived(state.selected.length);
	const busy = $derived(state.bulkPending || state.pendingId !== null);
</script>

<div class="min-h-screen bg-slate-50 px-4 py-8">
	<div class="mx-auto max-w-4xl">
		<div class="mb-6">
			<h1 class="mb-2 text-2xl font-bold text-slate-900">Bug Reports</h1>
			<p class="text-sm text-slate-500">User-submitted bug reports, newest first.</p>
		</div>

		<FeedbackExport
			exportText={state.exportText}
			fileBase="bug-reports"
			textareaId="bug-export-text"
			today={state.today}
			{toasts}
		/>

		{#if openCount > 0}
			<div
				class="mb-4 flex flex-wrap items-center gap-2"
				role="toolbar"
				aria-label="Bulk actions"
				data-testid="bug-bulk-bar"
			>
				<ConfirmAction
					label="Resolve all open ({openCount})"
					ask="Resolve all {openCount} open bug report{openCount === 1 ? '' : 's'}?"
					confirmLabel="Yes, resolve all"
					pendingLabel="Resolving…"
					disabled={busy}
					onconfirm={() => state.resolveAllOpen()}
					testid="resolve-all-feedback"
				/>
				{#if selectedCount > 0}
					<button
						type="button"
						onclick={() => state.resolveSelected()}
						disabled={busy}
						data-testid="resolve-selected-feedback"
						class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
					>
						{state.bulkPending ? 'Resolving…' : `Resolve selected (${selectedCount})`}
					</button>
				{/if}
			</div>
		{/if}

		<FeedbackRegister
			kind="bug"
			open={state.open}
			resolved={state.resolved}
			pendingId={state.pendingId}
			onresolve={(id) => state.resolve(id)}
			selected={state.selected}
			ontoggle={(id) => state.toggleSelected(id)}
			bulkPending={state.bulkPending}
		/>
	</div>
</div>
