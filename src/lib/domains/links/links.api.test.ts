import { describe, expect, it } from 'vitest';
import { resolveEventRange } from '$lib/domains/calendar/calendar.range.rules';
import type { ApiClient } from '$lib/kernel/client/apiClient';
import { createLinksApi } from './links.api';

/** A client that answers like the real `/api/events`: it refuses a range the server refuses. */
function strictEventsClient(calls: string[]): ApiClient {
	return {
		async request(_method: string, path: string) {
			calls.push(path);
			const url = new URL(path, 'https://x.test');
			const range = resolveEventRange({
				from: url.searchParams.get('from'),
				to: url.searchParams.get('to')
			});
			if ('error' in range) return { ok: false, status: 400, error: range.error };
			return {
				ok: true,
				data: { events: [{ id: `e-${range.from}`, title: 'E', start: `${range.from}T10:00:00Z` }] }
			};
		}
	} as unknown as ApiClient;
}

describe('eventCandidates', () => {
	it('stays inside the events API range limit and still covers a week back to 90 days ahead', async () => {
		const calls: string[] = [];
		const now = Date.parse('2027-01-02T12:00:00Z');
		const res = await createLinksApi(strictEventsClient(calls), () => now).eventCandidates();
		expect(res.ok).toBe(true);
		expect(calls).toHaveLength(2);
		const days = calls.map((c) => new URL(c, 'https://x.test').searchParams);
		expect(days[0].get('from')).toBe('2026-12-26');
		expect(days[1].get('to')).toBe('2027-04-02');
		expect(res.ok && res.data).toHaveLength(2);
	});
});
