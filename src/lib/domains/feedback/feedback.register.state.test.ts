/**
 * The two admin register state classes, in node with a fake api and
 * `memoryToasts()`: the optimistic resolve, its rollback, the pending flag and
 * the export text that follows the open rows (issue 262).
 *
 * Doc: ./README.md#invariants
 */
import { describe, expect, it } from 'vitest';
import { memoryToasts } from '$lib/kernel/client/toasts.svelte.js';
import type {
	FeedbackBugBulkApi,
	FeedbackBulkResult,
	FeedbackPhraseBulkApi,
	FeedbackRegisterApi,
	FeedbackResolveResult
} from './feedback.api';
import type {
	BugReportWithReporter,
	FeedbackBugRegister,
	FeedbackPhraseRegister,
	UnmatchedPhraseView
} from './feedback.contract';
import {
	FeedbackBugRegisterState,
	FeedbackPhraseRegisterState
} from './feedback.register.state.svelte.js';

const NOW = new Date('2026-11-21T09:00:00.000Z');
const ROW_AT = new Date('2026-11-01T09:00:00.000Z');
const ZONE = 'UTC';

function bugRow(id: string, description: string): BugReportWithReporter {
	return {
		id,
		userId: null,
		area: 'tasks',
		description,
		url: null,
		status: 'open',
		resolvedAt: null,
		createdAt: ROW_AT,
		updatedAt: ROW_AT,
		reporterFirstName: null,
		reporterLastName: null
	};
}

function phraseRow(id: string, phrase: string): UnmatchedPhraseView {
	return {
		id,
		source: 'event_parse',
		phrase,
		sample: phrase,
		matched: null,
		count: 2,
		resolved: false,
		createdAt: ROW_AT,
		updatedAt: ROW_AT
	};
}

function bugRegister(): FeedbackBugRegister {
	return { open: [bugRow('a', 'first report'), bugRow('b', 'second report')], resolved: [] };
}

function phraseRegister(): FeedbackPhraseRegister {
	return { open: [phraseRow('p1', 'call mom'), phraseRow('p2', 'dinner at six')], resolved: [] };
}

/** An api that answers every resolve with the given result and counts calls. */
function fakeApi(
	result: FeedbackResolveResult
): FeedbackRegisterApi & FeedbackBugBulkApi & FeedbackPhraseBulkApi & { calls: string[] } {
	const calls: string[] = [];
	const bulk = (ids: readonly string[]): FeedbackBulkResult =>
		result.ok ? { ok: true, data: { ids } } : result;
	return {
		calls,
		resolveBugReport: async (id) => {
			calls.push(`bug:${id}`);
			return result;
		},
		resolveUnmatchedPhrase: async (id) => {
			calls.push(`phrase:${id}`);
			return result;
		},
		resolveBugReports: async (ids) => {
			calls.push(`bugs:${ids.join(',')}`);
			return bulk(ids);
		},
		reopenBugReports: async (ids) => {
			calls.push(`reopen:${ids.join(',')}`);
			return bulk(ids);
		},
		resolveUnmatchedPhrases: async (ids) => {
			calls.push(`phrases:${ids.join(',')}`);
			return bulk(ids);
		},
		reopenUnmatchedPhrases: async (ids) => {
			calls.push(`reopen-phrases:${ids.join(',')}`);
			return bulk(ids);
		}
	};
}

const OK: FeedbackResolveResult = { ok: true };

describe('FeedbackBugRegisterState', () => {
	it('moves the resolved report out of the open list and out of the export', async () => {
		const toasts = memoryToasts();
		const state = new FeedbackBugRegisterState(fakeApi(OK), toasts, bugRegister(), NOW, ZONE);
		expect(state.exportText).toContain('first report');

		await state.resolve('a');

		expect(state.open.map((row) => row.id)).toEqual(['b']);
		expect(state.resolved.map((row) => [row.id, row.status, row.resolvedAt])).toEqual([
			['a', 'resolved', NOW]
		]);
		expect(state.exportText).not.toContain('first report');
		expect(state.exportText).toContain('second report');
		expect(toasts.items).toEqual([{ kind: 'success', text: 'Resolved' }]);
	});

	it('rolls back and explains when the server refuses', async () => {
		const toasts = memoryToasts();
		const api = fakeApi({ ok: false, status: 404, error: 'Bug report not found' });
		const state = new FeedbackBugRegisterState(api, toasts, bugRegister(), NOW, ZONE);

		await state.resolve('a');

		expect(state.open.map((row) => row.id)).toEqual(['a', 'b']);
		expect(state.resolved).toEqual([]);
		expect(state.exportText).toContain('first report');
		expect(toasts.items).toEqual([{ kind: 'error', text: 'Bug report not found' }]);
	});

	it('ignores a second resolve while one is in flight, and clears the pending id', async () => {
		const toasts = memoryToasts();
		const gate = Promise.withResolvers<void>();
		const settled = gate.promise;
		const api: FeedbackRegisterApi & FeedbackBugBulkApi & { calls: string[] } = {
			...fakeApi(OK),
			calls: [],
			resolveBugReport: async (id) => {
				api.calls.push(`bug:${id}`);
				await settled;
				return OK;
			}
		};
		const state = new FeedbackBugRegisterState(api, toasts, bugRegister(), NOW, ZONE);

		const first = state.resolve('a');
		expect(state.pendingId).toBe('a');
		await state.resolve('b');
		expect(api.calls).toEqual(['bug:a']);

		gate.resolve();
		await first;
		expect(state.pendingId).toBeNull();
		expect(state.open.map((row) => row.id)).toEqual(['b']);
	});

	it('carries the download date in the page’s zone', () => {
		const state = new FeedbackBugRegisterState(
			fakeApi(OK),
			memoryToasts(),
			bugRegister(),
			NOW,
			ZONE
		);
		expect(state.today).toBe('2026-11-21');
	});
});

describe('FeedbackBugRegisterState bulk resolve', () => {
	function threeOpen(): FeedbackBugRegister {
		return {
			open: [bugRow('a', 'first'), bugRow('b', 'second'), bugRow('c', 'third')],
			resolved: []
		};
	}

	it('resolves every open report at once, empties the export and offers Undo', async () => {
		const toasts = memoryToasts();
		const api = fakeApi(OK);
		const state = new FeedbackBugRegisterState(api, toasts, threeOpen(), NOW, ZONE);

		await state.resolveAllOpen();

		expect(api.calls).toEqual(['bugs:a,b,c']);
		expect(state.open).toEqual([]);
		expect(state.resolved.map((row) => [row.id, row.status, row.resolvedAt])).toEqual([
			['a', 'resolved', NOW],
			['b', 'resolved', NOW],
			['c', 'resolved', NOW]
		]);
		expect(state.exportText).toContain('Open: 0');
		expect(toasts.items).toEqual([
			{
				kind: 'success',
				text: 'Resolved 3 bug reports',
				action: expect.objectContaining({ label: 'Undo' })
			}
		]);
	});

	it('moves rows optimistically before the server answers and flags the bulk as pending', async () => {
		const gate = Promise.withResolvers<void>();
		const api = fakeApi(OK);
		const slow = {
			...api,
			resolveBugReports: async (ids: readonly string[]) => {
				await gate.promise;
				return api.resolveBugReports(ids);
			}
		};
		const state = new FeedbackBugRegisterState(slow, memoryToasts(), threeOpen(), NOW, ZONE);

		const run = state.resolveAllOpen();
		expect(state.bulkPending).toBe(true);
		expect(state.open).toEqual([]);
		await state.resolve('a');
		await state.resolveAllOpen();
		expect(api.calls).toEqual([]);

		gate.resolve();
		await run;
		expect(state.bulkPending).toBe(false);
		expect(api.calls).toEqual(['bugs:a,b,c']);
	});

	it('resolves only the selected reports and clears the selection', async () => {
		const toasts = memoryToasts();
		const api = fakeApi(OK);
		const state = new FeedbackBugRegisterState(api, toasts, threeOpen(), NOW, ZONE);

		state.toggleSelected('a');
		state.toggleSelected('c');
		state.toggleSelected('b');
		state.toggleSelected('b');
		expect(state.selected).toEqual(['a', 'c']);

		await state.resolveSelected();

		expect(api.calls).toEqual(['bugs:a,c']);
		expect(state.open.map((row) => row.id)).toEqual(['b']);
		expect(state.selected).toEqual([]);
		expect(toasts.items[0]?.text).toBe('Resolved 2 bug reports');
	});

	it('says "1 bug report" for a single row', async () => {
		const toasts = memoryToasts();
		const state = new FeedbackBugRegisterState(fakeApi(OK), toasts, threeOpen(), NOW, ZONE);
		state.toggleSelected('b');
		await state.resolveSelected();
		expect(toasts.items[0]?.text).toBe('Resolved 1 bug report');
	});

	it('does nothing when there is nothing open or selected', async () => {
		const toasts = memoryToasts();
		const api = fakeApi(OK);
		const state = new FeedbackBugRegisterState(api, toasts, { open: [], resolved: [] }, NOW, ZONE);
		await state.resolveAllOpen();
		await state.resolveSelected();
		expect(api.calls).toEqual([]);
		expect(toasts.items).toEqual([]);
	});

	it('rolls every row back and explains when the server refuses', async () => {
		const toasts = memoryToasts();
		const api = fakeApi({ ok: false, status: 403, error: 'Forbidden' });
		const state = new FeedbackBugRegisterState(api, toasts, threeOpen(), NOW, ZONE);
		state.toggleSelected('a');

		await state.resolveAllOpen();

		expect(state.open.map((row) => row.id)).toEqual(['a', 'b', 'c']);
		expect(state.resolved).toEqual([]);
		expect(state.selected).toEqual(['a']);
		expect(toasts.items).toEqual([{ kind: 'error', text: 'Forbidden' }]);
	});

	it('Undo reopens exactly the ids the server closed, back in newest-first order', async () => {
		const toasts = memoryToasts();
		const api = fakeApi(OK);
		const register: FeedbackBugRegister = {
			open: [
				{ ...bugRow('new', 'newest'), createdAt: new Date('2026-11-20T00:00:00.000Z') },
				{ ...bugRow('old', 'oldest'), createdAt: new Date('2026-11-02T00:00:00.000Z') }
			],
			resolved: [bugRow('done', 'closed before')]
		};
		const state = new FeedbackBugRegisterState(api, toasts, register, NOW, ZONE);
		await state.resolveAllOpen();

		const undo = toasts.items[0]?.action;
		if (!undo) throw new Error('expected an Undo action');
		undo.run();
		await state.settled();

		expect(api.calls).toEqual(['bugs:new,old', 'reopen:new,old']);
		expect(state.open.map((row) => [row.id, row.status, row.resolvedAt])).toEqual([
			['new', 'open', null],
			['old', 'open', null]
		]);
		expect(state.resolved.map((row) => row.id)).toEqual(['done']);
		expect(toasts.items[1]).toEqual({ kind: 'success', text: 'Reopened 2 bug reports' });
	});

	it('Undo rolls back and explains when the reopen is refused', async () => {
		const toasts = memoryToasts();
		const api = fakeApi(OK);
		const state = new FeedbackBugRegisterState(
			{ ...api, reopenBugReports: async () => ({ ok: false, status: 500, error: 'Boom' }) },
			toasts,
			threeOpen(),
			NOW,
			ZONE
		);
		await state.resolveAllOpen();
		toasts.items[0]?.action?.run();
		await state.settled();

		expect(state.open).toEqual([]);
		expect(state.resolved).toHaveLength(3);
		expect(toasts.items[1]).toEqual({ kind: 'error', text: 'Boom' });
	});
});

describe('FeedbackPhraseRegisterState', () => {
	it('moves the resolved phrase out of the open list and out of the export', async () => {
		const toasts = memoryToasts();
		const state = new FeedbackPhraseRegisterState(fakeApi(OK), toasts, phraseRegister(), NOW, ZONE);
		expect(state.exportText).toContain('"call mom"');

		await state.resolve('p1');

		expect(state.open.map((row) => row.id)).toEqual(['p2']);
		expect(state.resolved.map((row) => [row.id, row.resolved, row.updatedAt])).toEqual([
			['p1', true, NOW]
		]);
		expect(state.exportText).not.toContain('"call mom"');
		expect(state.exportText).toContain('Open: 1 unique (2 occurrences)');
		expect(toasts.items).toEqual([{ kind: 'success', text: 'Resolved' }]);
	});

	it('rolls back and explains when the server refuses', async () => {
		const toasts = memoryToasts();
		const api = fakeApi({ ok: false, status: 404, error: 'Phrase not found' });
		const state = new FeedbackPhraseRegisterState(api, toasts, phraseRegister(), NOW, ZONE);

		await state.resolve('p2');

		expect(state.open.map((row) => row.id)).toEqual(['p1', 'p2']);
		expect(state.resolved).toEqual([]);
		expect(state.exportText).toContain('"dinner at six"');
		expect(toasts.items).toEqual([{ kind: 'error', text: 'Phrase not found' }]);
	});

	it('resolves every open phrase in one call, clears the export, and offers Undo', async () => {
		const toasts = memoryToasts();
		const api = fakeApi(OK);
		const state = new FeedbackPhraseRegisterState(api, toasts, phraseRegister(), NOW, ZONE);

		await state.resolveAllOpen();

		expect(api.calls).toEqual(['phrases:p1,p2']);
		expect(state.open).toEqual([]);
		expect(state.resolved.map((row) => [row.id, row.resolved, row.updatedAt])).toEqual([
			['p1', true, NOW],
			['p2', true, NOW]
		]);
		expect(state.exportText).not.toContain('"call mom"');
		expect(state.bulkPending).toBe(false);
		expect(toasts.items[0]?.text).toBe('Resolved 2 phrases');

		toasts.items[0]?.action?.run();
		await state.settled();

		expect(api.calls).toEqual(['phrases:p1,p2', 'reopen-phrases:p1,p2']);
		expect(state.open.map((row) => [row.id, row.resolved])).toEqual([
			['p1', false],
			['p2', false]
		]);
		expect(state.resolved).toEqual([]);
		expect(toasts.items[1]?.text).toBe('Reopened 2 phrases');
	});

	it('holds single resolves while a bulk resolve is in flight', async () => {
		const toasts = memoryToasts();
		const api = fakeApi(OK);
		const state = new FeedbackPhraseRegisterState(api, toasts, phraseRegister(), NOW, ZONE);

		const run = state.resolveAllOpen();
		expect(state.bulkPending).toBe(true);
		await state.resolve('p1');
		await run;

		expect(api.calls).toEqual(['phrases:p1,p2']);
	});

	it('rolls a bulk resolve back and explains when the server refuses', async () => {
		const toasts = memoryToasts();
		const api = fakeApi({ ok: false, status: 403, error: 'Forbidden' });
		const state = new FeedbackPhraseRegisterState(api, toasts, phraseRegister(), NOW, ZONE);

		await state.resolveAllOpen();

		expect(state.open.map((row) => row.id)).toEqual(['p1', 'p2']);
		expect(state.resolved).toEqual([]);
		expect(toasts.items).toEqual([{ kind: 'error', text: 'Forbidden' }]);
	});
});
