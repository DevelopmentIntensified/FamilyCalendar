<!--
	The `/admin/nlp` page body: heading, subtitle, "Export for agent" and
	feedback's unmatched-phrase register. Legacy
	`src/routes/(admin)/admin/nlp/+page.svelte` is the reference for the copy
	and the wrapper; the rows, the export text and the optimistic resolve are
	feedback's (`FeedbackPhraseRegisterState`), reached through its public
	entries.

	The bulk bar mirrors the bug register (issue 340): "Resolve all open (N)"
	asks first through kernel/ui's `ConfirmAction`, is one optimistic call, and
	ends in a toast with Undo.

	Doc: ../README.md#invariants
-->
<script lang="ts">
	import { FeedbackPhraseRegisterState, type FeedbackApi } from '$lib/domains/feedback';
	import { FeedbackExport, FeedbackRegister } from '$lib/domains/feedback/ui';
	import type { Toasts } from '$lib/kernel/client/toasts.svelte';
	import ConfirmAction from '$lib/kernel/ui/ConfirmAction.svelte';
	import type { AdminPhraseRegisterData } from '../admin.contract';
	import { adminToasts } from '../admin.toasts.state.svelte';

	interface Props {
		data: AdminPhraseRegisterData;
		api: FeedbackApi;
		/** The area's one toast list; a test passes its own. */
		toasts?: Toasts;
	}

	let { data, api, toasts = adminToasts }: Props = $props();

	const state = new FeedbackPhraseRegisterState(api, toasts, data, data.now, data.zone);

	const openCount = $derived(state.open.length);
	const busy = $derived(state.bulkPending || state.pendingId !== null);
</script>

<div class="min-h-screen bg-slate-50 px-4 py-8">
	<div class="mx-auto max-w-4xl">
		<h1 class="mb-2 text-2xl font-bold text-slate-900">Unmatched Phrases</h1>
		<p class="mb-6 text-sm text-slate-500">
			Instructions the NLP/regex parsers could not handle. Add patterns for the frequent ones.
		</p>

		<FeedbackExport
			exportText={state.exportText}
			fileBase="unmatched-phrases"
			textareaId="phrase-export-text"
			today={state.today}
			{toasts}
		/>

		{#if openCount > 0}
			<div
				class="mb-4 flex flex-wrap items-center gap-2"
				role="toolbar"
				aria-label="Bulk actions"
				data-testid="phrase-bulk-bar"
			>
				<ConfirmAction
					label="Resolve all open ({openCount})"
					ask="Resolve all {openCount} open phrase{openCount === 1 ? '' : 's'}?"
					confirmLabel="Yes, resolve all"
					pendingLabel="Resolving…"
					disabled={busy}
					onconfirm={() => state.resolveAllOpen()}
					testid="resolve-all-phrases"
				/>
			</div>
		{/if}

		<FeedbackRegister
			kind="phrase"
			open={state.open}
			resolved={state.resolved}
			pendingId={state.pendingId}
			onresolve={(id) => state.resolve(id)}
			bulkPending={state.bulkPending}
		/>
	</div>
</div>
