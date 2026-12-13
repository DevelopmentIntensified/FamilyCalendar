/**
 * feedback api: the browser client for this module's endpoints, on the kernel
 * api client (K-07). Returns `ApiResult`, so a state class rolls back and
 * toasts instead of catching.
 *
 * Only two callers exist: the parsers' "couldn't parse this" button posts a
 * phrase, and the admin register resolves a row. Both go through the public
 * entries (`index.ts`), which is why this file exports the factory and the
 * two narrow shapes the state classes need — never a raw `fetch`.
 *
 * Doc: ./README.md#public-interface
 */
import { createApiClient, type ApiResult } from '$lib/kernel/client/apiClient';
import type {
	BugReportResolvedResponse,
	BugReportsBulkResponse,
	BugReportsRegisterResponse,
	PhraseReportedResponse,
	UnmatchedPhraseBody,
	UnmatchedPhraseResolvedResponse,
	UnmatchedPhrasesBulkResponse,
	UnmatchedPhrasesRegisterResponse
} from './feedback.contract';

export function createFeedbackApi(client = createApiClient()) {
	return {
		/** `POST /api/report-phrase`: record a phrase a parser could not match. */
		reportPhrase(body: UnmatchedPhraseBody): Promise<ApiResult<PhraseReportedResponse>> {
			return client.request('POST', '/api/report-phrase', body);
		},
		/** `GET /api/admin/bugs`: the bug register plus its open-only export text. */
		listBugReports(): Promise<ApiResult<BugReportsRegisterResponse>> {
			return client.request('GET', '/api/admin/bugs');
		},
		/** `GET /api/admin/nlp`: the phrase register plus its open-only export text. */
		listUnmatchedPhrases(): Promise<ApiResult<UnmatchedPhrasesRegisterResponse>> {
			return client.request('GET', '/api/admin/nlp');
		},
		/** `POST /api/admin/bugs/[id]/resolve`. */
		resolveBugReport(id: string): Promise<ApiResult<BugReportResolvedResponse>> {
			return client.request('POST', `/api/admin/bugs/${encodeURIComponent(id)}/resolve`);
		},
		/** `POST /api/admin/bugs/resolve`: close the listed reports that are still open. */
		resolveBugReports(ids: readonly string[]): Promise<ApiResult<BugReportsBulkResponse>> {
			return client.request('POST', '/api/admin/bugs/resolve', { ids: [...ids] });
		},
		/** `POST /api/admin/bugs/reopen`: the bulk resolve's Undo. */
		reopenBugReports(ids: readonly string[]): Promise<ApiResult<BugReportsBulkResponse>> {
			return client.request('POST', '/api/admin/bugs/reopen', { ids: [...ids] });
		},
		/** `POST /api/admin/nlp/[id]/resolve`. */
		resolveUnmatchedPhrase(id: string): Promise<ApiResult<UnmatchedPhraseResolvedResponse>> {
			return client.request('POST', `/api/admin/nlp/${encodeURIComponent(id)}/resolve`);
		},
		/** `POST /api/admin/nlp/resolve`: resolve the listed phrases that are still open. */
		resolveUnmatchedPhrases(
			ids: readonly string[]
		): Promise<ApiResult<UnmatchedPhrasesBulkResponse>> {
			return client.request('POST', '/api/admin/nlp/resolve', { ids: [...ids] });
		},
		/** `POST /api/admin/nlp/reopen`: the phrase bulk resolve's Undo. */
		reopenUnmatchedPhrases(
			ids: readonly string[]
		): Promise<ApiResult<UnmatchedPhrasesBulkResponse>> {
			return client.request('POST', '/api/admin/nlp/reopen', { ids: [...ids] });
		}
	};
}

export type FeedbackApi = ReturnType<typeof createFeedbackApi>;

/** What a resolve answers, as far as the register state cares: ok, or the refusal copy. */
export type FeedbackResolveResult =
	| { readonly ok: true }
	| { readonly ok: false; readonly status: number; readonly error: string };

/** What the two register state classes need: each kind's resolve call. */
export type FeedbackRegisterApi = {
	resolveBugReport(id: string): Promise<FeedbackResolveResult>;
	resolveUnmatchedPhrase(id: string): Promise<FeedbackResolveResult>;
};

/** What a bulk call answers, as far as the bug register cares: the ids flipped, or the refusal. */
export type FeedbackBulkResult =
	| { readonly ok: true; readonly data: { readonly ids: readonly string[] } }
	| { readonly ok: false; readonly status: number; readonly error: string };

/** The bug register's bulk calls: "Resolve all open" / "Resolve selected" and their Undo. */
export type FeedbackBugBulkApi = {
	resolveBugReports(ids: readonly string[]): Promise<FeedbackBulkResult>;
	reopenBugReports(ids: readonly string[]): Promise<FeedbackBulkResult>;
};

/** The phrase register's bulk calls: "Resolve all open" and its Undo. */
export type FeedbackPhraseBulkApi = {
	resolveUnmatchedPhrases(ids: readonly string[]): Promise<FeedbackBulkResult>;
	reopenUnmatchedPhrases(ids: readonly string[]): Promise<FeedbackBulkResult>;
};
