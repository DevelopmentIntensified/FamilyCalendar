<!--
	The `/calendar/bills` page body: the bills of the person's Budget app, drawn
	like Budget's own bills screen (big rounded cards, serif headings, pill
	buttons in Budget's dark green) on Family Planz's light page. Connect card
	first; then Overdue / Coming up / Paid with a "Mark paid" button per bill.
	The route injects the Linked block per bill through `billExtras`.

	Doc: ../README.md#public-interface
-->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { createToasts } from '$lib/kernel/client/toasts.svelte';
	import Toaster from '$lib/kernel/ui/Toaster.svelte';
	import { createBudgetApi, type BudgetApi } from '../budget.api';
	import type { BudgetBillView, BudgetConnectionView } from '../budget.contract';
	import { BudgetState } from '../budget.state.svelte';

	interface Props {
		connection: BudgetConnectionView;
		api?: BudgetApi;
		/** The route's Linked block, shown per bill. */
		billExtras?: Snippet<[string]>;
	}
	let { connection, api = createBudgetApi(), billExtras }: Props = $props();

	const toasts = createToasts();
	const page = new BudgetState(api, toasts, connection);
	onMount(() => void page.load());

	const money = (cents: number) =>
		(cents / 100).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
	const dueLabel = (bill: BudgetBillView) =>
		new Date(`${bill.dueDate}T12:00:00`).toLocaleDateString(undefined, {
			month: 'short',
			day: 'numeric'
		});
</script>

{#snippet section(title: string, tone: string, list: readonly BudgetBillView[])}
	{#if list.length > 0}
		<section class="mt-8" aria-label={title}>
			<h2 class="font-serif text-2xl {tone}">{title}</h2>
			<ul class="mt-3 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200">
				{#each list as bill (bill.id)}
					<li class="border-b border-slate-100 px-4 py-3 last:border-b-0" data-testid="bill-row">
						<div class="flex items-center gap-3">
							<div class="min-w-0 flex-1">
								<p class="truncate font-medium text-slate-900" class:line-through={bill.paid}>
									{bill.title}
								</p>
								<p class="text-sm text-slate-500">
									{bill.paid && bill.paidOn ? `Paid ${bill.paidOn}` : `Due ${dueLabel(bill)}`}
									{#if bill.category}· {bill.category}{/if}
								</p>
							</div>
							<span class="font-medium tabular-nums text-slate-900"
								>{money(Math.round(bill.amount * 100))}</span
							>
							{#if !bill.paid}
								<button
									type="button"
									class="h-11 rounded-full bg-[#24302a] px-4 text-sm font-medium text-[#f3efe6] hover:bg-[#2d3b34]"
									onclick={() => page.markPaid(bill.id)}>Mark paid</button
								>
							{/if}
						</div>
						{#if billExtras}<div class="mt-2">{@render billExtras(bill.id)}</div>{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/snippet}

<div class="mx-auto w-full max-w-2xl px-4 py-6" data-testid="bills-page">
	<h1 class="font-serif text-3xl text-slate-900">Bills</h1>
	<p class="mt-1 text-sm text-slate-500">
		From your Budget app. Budget keeps sending its own reminders; this page sends none.
	</p>

	{#if !page.connection.connected || page.connection.needsNewToken}
		<section
			class="mt-6 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
			aria-label="Connect Budget"
		>
			<h2 class="font-serif text-xl text-slate-900">Connect Budget</h2>
			<p class="mt-1 text-sm text-slate-500">
				In Budget open Settings, Connected apps, make a token, and paste it here with your Budget
				address.
			</p>
			<form
				class="mt-4 flex flex-col gap-3"
				onsubmit={(event) => {
					event.preventDefault();
					void page.connect();
				}}
			>
				<input
					class="h-11 rounded-full border border-slate-200 px-4 text-sm"
					placeholder="https://your-budget.example.com"
					aria-label="Budget address"
					bind:value={page.address}
				/>
				<input
					class="h-11 rounded-full border border-slate-200 px-4 text-sm"
					placeholder="lbt_…"
					aria-label="Budget token"
					type="password"
					autocomplete="off"
					bind:value={page.token}
				/>
				<button
					type="submit"
					disabled={page.busy}
					class="h-11 rounded-full bg-[#24302a] px-4 text-sm font-medium text-[#f3efe6] hover:bg-[#2d3b34] disabled:opacity-60"
					>Connect</button
				>
			</form>
		</section>
	{:else}
		<div class="mt-6 flex items-end justify-between rounded-3xl bg-[#1b221e] p-5 text-[#f3efe6]">
			<div>
				<p class="text-sm text-[#9aa69e]">Still to pay</p>
				<p class="font-serif text-3xl" data-testid="bills-total">{money(page.unpaidCents)}</p>
			</div>
			<button
				type="button"
				class="h-11 rounded-full bg-[#24302a] px-4 text-sm font-medium text-[#f3efe6] hover:bg-[#2d3b34]"
				onclick={() => page.disconnect()}>Disconnect</button
			>
		</div>
		{#if page.error}<p class="mt-4 text-sm text-[#b4532a]" role="alert">{page.error}</p>{/if}
		{#if page.loading && page.bills.length === 0}
			<div
				class="mt-6 h-16 animate-pulse rounded-2xl bg-slate-100"
				aria-label="Loading bills"
			></div>
		{:else if page.bills.length === 0 && !page.error}
			<div class="mt-6 rounded-2xl border border-dashed border-slate-300 p-6 text-center">
				<p class="font-medium text-slate-800">You're all caught up</p>
				<p class="mt-1 text-sm text-slate-500">
					No bills are due soon. Bills you add in Budget show up here.
				</p>
			</div>
		{/if}
		{@render section('Overdue', 'text-[#b4532a]', page.groups.overdue)}
		{@render section('Coming up', 'text-slate-900', page.groups.upcoming)}
		{@render section('Paid', 'text-[#3f7a50]', page.groups.paid)}
	{/if}
</div>

<Toaster items={toasts.items} ondismiss={toasts.dismiss} />
