/**
 * feedback — public server interface: services, `/api` handlers and the
 * `/report-bug` page handlers.
 * Doc: ./README.md#public-interface
 */
export {
	submitBugReportEndpoint,
	reportUnmatchedPhraseEndpoint,
	listBugReportsEndpoint,
	listUnmatchedPhrasesEndpoint,
	resolveBugReportEndpoint,
	resolveBugReportsEndpoint,
	reopenBugReportsEndpoint,
	resolveUnmatchedPhraseEndpoint,
	resolveUnmatchedPhrasesEndpoint,
	reopenUnmatchedPhrasesEndpoint,
	reportBugPageLoad,
	submitBugReportAction
} from './feedback.http.server';
export {
	countOpenFeedback,
	fileAutoBugReport,
	fileBugReport,
	listFeedback,
	openBugReportCount,
	openUnmatchedPhraseCount,
	pruneFeedbackOlderThan,
	reopenBugReports,
	reopenUnmatchedPhrases,
	reportUnmatchedPhrase,
	resolveFeedback,
	resolveOpenBugReports,
	resolveOpenUnmatchedPhrases
} from './feedback.service.server';
export type { FeedbackBugRegister, FeedbackPhraseRegister } from './feedback.contract';
