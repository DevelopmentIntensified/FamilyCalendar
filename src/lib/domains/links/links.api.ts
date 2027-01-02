/**
 * links browser client — one typed call per `/api/links` route, plus the three
 * candidate reads the "Link…" picker offers (open Tasks, upcoming Events, the
 * shopping lists). No state, no toasts: `LinksState` owns those.
 */
import { createApiClient, type ApiResult } from '$lib/kernel/client/apiClient';
import type { LinkKind } from './links.rules';
import type { LinkWire } from './links.contract';

/** One thing the picker can link to. */
export type LinkCandidate = { id: string; title: string; hint: string | null };

const DAY_MS = 86_400_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function createLinksApi(client = createApiClient(), now: () => number = Date.now) {
	return {
		list: (kind: LinkKind, id: string): Promise<ApiResult<{ links: LinkWire[] }>> =>
			client.request('GET', `/api/links?kind=${kind}&id=${encodeURIComponent(id)}`),
		add: (
			a: { kind: LinkKind; id: string },
			b: { kind: LinkKind; id: string }
		): Promise<ApiResult<{ link: LinkWire }>> =>
			client.request('POST', '/api/links', { aKind: a.kind, aId: a.id, bKind: b.kind, bId: b.id }),
		setFollowDate: (linkId: string, followDate: boolean): Promise<ApiResult<{ link: LinkWire }>> =>
			client.request('PATCH', `/api/links/${encodeURIComponent(linkId)}`, { followDate }),
		remove: (linkId: string): Promise<ApiResult<{ success: true }>> =>
			client.request('DELETE', `/api/links/${encodeURIComponent(linkId)}`),

		/** Open Tasks the person can see. */
		async taskCandidates(): Promise<ApiResult<LinkCandidate[]>> {
			const res = await client.request<{
				tasks: { id: string; title: string; completedAt: string | null; dueDate: string | null }[];
			}>('GET', '/api/tasks');
			if (!res.ok) return res;
			return {
				ok: true,
				data: res.data.tasks
					.filter((task) => !task.completedAt)
					.map((task) => ({
						id: task.id,
						title: task.title,
						hint: task.dueDate?.slice(0, 10) ?? null
					}))
			};
		},
		/**
		 * Events from a week ago to 90 days ahead; a series is one candidate (its master id).
		 * `/api/events` serves at most MAX_RANGE_DAYS per request, so this asks in two windows.
		 */
		async eventCandidates(): Promise<ApiResult<LinkCandidate[]>> {
			const t = now();
			const windows = [
				[t - 7 * DAY_MS, t + 50 * DAY_MS],
				[t + 51 * DAY_MS, t + 90 * DAY_MS]
			] as const;
			const seen = new Set<string>();
			const out: LinkCandidate[] = [];
			for (const [from, to] of windows) {
				const res = await client.request<{
					events: { id: string; title: string; start: string }[];
				}>('GET', `/api/events?from=${day(from)}&to=${day(to)}`);
				if (!res.ok) return res;
				for (const event of res.data.events) {
					const id = event.id.split('~')[0];
					if (seen.has(id)) continue;
					seen.add(id);
					out.push({ id, title: event.title, hint: String(event.start).slice(0, 10) });
				}
			}
			return { ok: true, data: out };
		},
		/** Bills from the person's Budget (unpaid, next weeks); none when Budget is not connected. */
		async billCandidates(): Promise<ApiResult<LinkCandidate[]>> {
			const res = await client.request<{
				bills: { id: string; title: string; amount: number; dueDate: string; paid: boolean }[];
			}>('GET', '/api/budget/bills');
			if (!res.ok) return res;
			return {
				ok: true,
				data: res.data.bills
					.filter((bill) => !bill.paid)
					.map((bill) => ({ id: bill.id, title: bill.title, hint: bill.dueDate }))
			};
		},
		/** Open shopping items, Mine then Family. */
		async groceryCandidates(): Promise<ApiResult<LinkCandidate[]>> {
			const out: LinkCandidate[] = [];
			for (const scope of ['mine', 'family'] as const) {
				const res = await client.request<{ items: { id: string; name: string }[] }>(
					'GET',
					`/api/groceries?scope=${scope}`
				);
				if (res.ok)
					out.push(
						...res.data.items.map((item) => ({ id: item.id, title: item.name, hint: scope }))
					);
				else if (scope === 'mine') return res;
			}
			return { ok: true, data: out };
		}
	};
}

export type LinksApi = ReturnType<typeof createLinksApi>;
