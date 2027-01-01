/**
 * The browser client for the calendar API, over `kernel/client`'s
 * `createApiClient`. One method per endpoint the app calls, so a component
 * never hand-builds a URL or a body and every caller sees the same result
 * shape (`ApiResult`, never a throw).
 *
 * Doc: ./README.md#public-interface
 */
import type { ApiClient, ApiResult } from '$lib/kernel/client/apiClient';
import type {
	CalendarBulkAppliedResponse,
	CalendarBulkBody,
	CalendarBulkPlanResponse,
	CalendarEventCreateBody,
	CalendarEventCreatedResponse,
	CalendarEventUpdateBody,
	CalendarEventUpdatedResponse,
	CalendarEventsResponse,
	CalendarGuestInvitedResponse,
	CalendarImportCommitBody,
	CalendarImportCommitResponse,
	CalendarImportPreviewBody,
	CalendarImportPreviewResponse,
	CalendarImportTargetsResponse,
	CalendarImportUndoBody,
	CalendarImportUndoResponse,
	CalendarListResponse,
	CalendarDocumentLinkBody,
	CalendarDocumentLinkWire,
	CalendarFeedCreateBody,
	CalendarFeedSyncResponse,
	CalendarFeedsResponse,
	CalendarEventPeopleBody,
	CalendarEventPeopleResponse,
	CalendarNextcloudBody,
	CalendarNextcloudBrowseResponse,
	CalendarNextcloudResponse,
	CalendarLodestoneLinkBody,
	CalendarLodestonePeopleResponse,
	CalendarPersonDocumentsResponse,
	CalendarLodestoneLinkResponse,
	CalendarLodestoneSyncResponse,
	CalendarLocationResponse,
	CalendarPrintResponse,
	CalendarRsvpResponse,
	CalendarRsvpUpdatedResponse,
	CalendarSeriesNoteResponse,
	CalendarSuccessResponse
} from './calendar.contract';

export interface EventScope {
	readonly scope: 'this' | 'all';
	readonly occurrenceDate?: string | null;
}

export interface ImportFileInput {
	readonly name: string;
	readonly contentBase64: string;
}

/** Every request the calendar screens make, typed by its wire response. */
export interface CalendarApi {
	listEvents(from: string, to: string): Promise<ApiResult<CalendarEventsResponse>>;
	createEvent(body: CalendarEventCreateBody): Promise<ApiResult<CalendarEventCreatedResponse>>;
	updateEvent(
		id: string,
		body: CalendarEventUpdateBody
	): Promise<ApiResult<CalendarEventUpdatedResponse | CalendarSeriesNoteResponse>>;
	deleteEvent(id: string, options: EventScope): Promise<ApiResult<CalendarSuccessResponse>>;
	getRsvp(id: string): Promise<ApiResult<CalendarRsvpResponse>>;
	setRsvp(id: string, status: string): Promise<ApiResult<CalendarRsvpUpdatedResponse>>;
	inviteGuest(id: string, guest: string): Promise<ApiResult<CalendarGuestInvitedResponse>>;
	icsUrl(id: string): string;
	bulkEdit(
		body: CalendarBulkBody
	): Promise<ApiResult<CalendarBulkAppliedResponse | CalendarBulkPlanResponse>>;
	listCalendars(): Promise<ApiResult<CalendarListResponse>>;
	importTargets(): Promise<ApiResult<CalendarImportTargetsResponse>>;
	importPreview(
		calendarId: string,
		files: readonly ImportFileInput[]
	): Promise<ApiResult<CalendarImportPreviewResponse>>;
	importCommit(body: CalendarImportCommitBody): Promise<ApiResult<CalendarImportCommitResponse>>;
	importUndo(body: CalendarImportUndoBody): Promise<ApiResult<CalendarImportUndoResponse>>;
	printMonth(year: number, month: number): Promise<ApiResult<CalendarPrintResponse>>;
	searchLocations(query: string): Promise<ApiResult<CalendarLocationResponse>>;
	getLodestoneLink(): Promise<ApiResult<CalendarLodestoneLinkResponse>>;
	saveLodestoneLink(
		body: CalendarLodestoneLinkBody
	): Promise<ApiResult<CalendarLodestoneLinkResponse>>;
	removeLodestoneLink(): Promise<ApiResult<{ readonly removed: boolean }>>;
	syncLodestone(): Promise<ApiResult<CalendarLodestoneSyncResponse>>;
	getLodestonePeople(): Promise<ApiResult<CalendarLodestonePeopleResponse>>;
	getEventPeople(eventId: string): Promise<ApiResult<CalendarEventPeopleResponse>>;
	setEventPeople(
		eventId: string,
		body: CalendarEventPeopleBody
	): Promise<ApiResult<CalendarEventPeopleResponse>>;
	getPersonDocuments(contactId: string): Promise<ApiResult<CalendarPersonDocumentsResponse>>;
	addPersonDocument(
		contactId: string,
		body: { readonly title: string; readonly url: string }
	): Promise<ApiResult<CalendarPersonDocumentsResponse>>;
	removePersonDocument(
		contactId: string,
		documentId: string
	): Promise<ApiResult<CalendarPersonDocumentsResponse>>;
	getNextcloud(): Promise<ApiResult<CalendarNextcloudResponse>>;
	saveNextcloud(body: CalendarNextcloudBody): Promise<ApiResult<CalendarNextcloudResponse>>;
	removeNextcloud(): Promise<ApiResult<{ readonly removed: boolean }>>;
	browseNextcloud(path: string): Promise<ApiResult<CalendarNextcloudBrowseResponse>>;
	getFeeds(): Promise<ApiResult<CalendarFeedsResponse>>;
	addFeed(body: CalendarFeedCreateBody): Promise<ApiResult<CalendarFeedSyncResponse>>;
	syncFeed(id: string): Promise<ApiResult<CalendarFeedSyncResponse>>;
	removeFeed(id: string): Promise<ApiResult<{ readonly removed: boolean }>>;
	listDocumentLinks(
		kind: DocumentLinkKind,
		id: string
	): Promise<ApiResult<{ readonly links: readonly CalendarDocumentLinkWire[] }>>;
	addDocumentLink(
		kind: DocumentLinkKind,
		id: string,
		body: CalendarDocumentLinkBody
	): Promise<ApiResult<CalendarDocumentLinkWire>>;
	removeDocumentLink(
		kind: DocumentLinkKind,
		id: string,
		linkId: string
	): Promise<ApiResult<{ readonly removed: boolean }>>;
}

/** What a document link hangs on: its route is `/api/events/:id/links` or `/api/tasks/:id/links`. */
export type DocumentLinkKind = 'event' | 'task';

function linksPath(kind: DocumentLinkKind, id: string): string {
	return `/api/${kind === 'event' ? 'events' : 'tasks'}/${encodeURIComponent(id)}/links`;
}

const EVENTS = '/api/events';

export function createCalendarApi(client: ApiClient): CalendarApi {
	return {
		listEvents: (from, to) =>
			client.request<CalendarEventsResponse>(
				'GET',
				`${EVENTS}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
			),
		createEvent: (body) => client.request<CalendarEventCreatedResponse>('POST', EVENTS, body),
		updateEvent: (id, body) =>
			client.request<CalendarEventUpdatedResponse | CalendarSeriesNoteResponse>(
				'PUT',
				`${EVENTS}/${encodeURIComponent(id)}`,
				body
			),
		deleteEvent: (id, options) =>
			client.request<CalendarSuccessResponse>(
				'DELETE',
				`${EVENTS}/${encodeURIComponent(id)}`,
				options
			),
		getRsvp: (id) =>
			client.request<CalendarRsvpResponse>('GET', `${EVENTS}/${encodeURIComponent(id)}/rsvp`),
		setRsvp: (id, status) =>
			client.request<CalendarRsvpUpdatedResponse>(
				'POST',
				`${EVENTS}/${encodeURIComponent(id)}/rsvp`,
				{ status }
			),
		inviteGuest: (id, guest) =>
			client.request<CalendarGuestInvitedResponse>(
				'POST',
				`${EVENTS}/${encodeURIComponent(id)}/rsvp`,
				{ guest }
			),
		icsUrl: (id) => `${EVENTS}/${encodeURIComponent(id)}/ics`,
		bulkEdit: (body) =>
			client.request<CalendarBulkAppliedResponse | CalendarBulkPlanResponse>(
				'POST',
				`${EVENTS}/bulk`,
				body
			),
		listCalendars: () => client.request<CalendarListResponse>('GET', '/api/calendars'),
		importTargets: () => client.request<CalendarImportTargetsResponse>('GET', '/api/import'),
		importPreview: (calendarId, files) =>
			client.request<CalendarImportPreviewResponse>('POST', '/api/import/preview', {
				calendarId,
				files: [...files]
			} satisfies CalendarImportPreviewBody),
		importCommit: (body) =>
			client.request<CalendarImportCommitResponse>('POST', '/api/import/commit', body),
		importUndo: (body) =>
			client.request<CalendarImportUndoResponse>('POST', '/api/import/undo', body),
		printMonth: (year, month) =>
			client.request<CalendarPrintResponse>('GET', `/api/print?year=${year}&month=${month}`),
		searchLocations: (query) =>
			client.request<CalendarLocationResponse>(
				'GET',
				`/api/location-search?q=${encodeURIComponent(query)}`
			),
		getLodestoneLink: () => client.request<CalendarLodestoneLinkResponse>('GET', '/api/lodestone'),
		saveLodestoneLink: (body) =>
			client.request<CalendarLodestoneLinkResponse>('PUT', '/api/lodestone', body),
		removeLodestoneLink: () =>
			client.request<{ readonly removed: boolean }>('DELETE', '/api/lodestone'),
		syncLodestone: () =>
			client.request<CalendarLodestoneSyncResponse>('POST', '/api/lodestone/sync'),
		getLodestonePeople: () =>
			client.request<CalendarLodestonePeopleResponse>('GET', '/api/lodestone/people'),
		getEventPeople: (eventId) =>
			client.request<CalendarEventPeopleResponse>(
				'GET',
				`/api/lodestone/events/${encodeURIComponent(eventId)}/people`
			),
		setEventPeople: (eventId, body) =>
			client.request<CalendarEventPeopleResponse>(
				'PUT',
				`/api/lodestone/events/${encodeURIComponent(eventId)}/people`,
				body
			),
		getPersonDocuments: (contactId) =>
			client.request<CalendarPersonDocumentsResponse>(
				'GET',
				`/api/lodestone/people/${encodeURIComponent(contactId)}/documents`
			),
		addPersonDocument: (contactId, body) =>
			client.request<CalendarPersonDocumentsResponse>(
				'POST',
				`/api/lodestone/people/${encodeURIComponent(contactId)}/documents`,
				body
			),
		removePersonDocument: (contactId, documentId) =>
			client.request<CalendarPersonDocumentsResponse>(
				'DELETE',
				`/api/lodestone/people/${encodeURIComponent(contactId)}/documents/${encodeURIComponent(documentId)}`
			),
		getNextcloud: () => client.request<CalendarNextcloudResponse>('GET', '/api/nextcloud'),
		saveNextcloud: (body) =>
			client.request<CalendarNextcloudResponse>('PUT', '/api/nextcloud', body),
		removeNextcloud: () =>
			client.request<{ readonly removed: boolean }>('DELETE', '/api/nextcloud'),
		browseNextcloud: (path) =>
			client.request<CalendarNextcloudBrowseResponse>(
				'GET',
				`/api/nextcloud/browse?path=${encodeURIComponent(path)}`
			),
		getFeeds: () => client.request<CalendarFeedsResponse>('GET', '/api/feeds'),
		addFeed: (body) => client.request<CalendarFeedSyncResponse>('POST', '/api/feeds', body),
		syncFeed: (id) =>
			client.request<CalendarFeedSyncResponse>('POST', `/api/feeds/${encodeURIComponent(id)}/sync`),
		removeFeed: (id) =>
			client.request<{ readonly removed: boolean }>(
				'DELETE',
				`/api/feeds/${encodeURIComponent(id)}`
			),
		listDocumentLinks: (kind, id) =>
			client.request<{ readonly links: readonly CalendarDocumentLinkWire[] }>(
				'GET',
				linksPath(kind, id)
			),
		addDocumentLink: (kind, id, body) =>
			client.request<CalendarDocumentLinkWire>('POST', linksPath(kind, id), body),
		removeDocumentLink: (kind, id, linkId) =>
			client.request<{ readonly removed: boolean }>(
				'DELETE',
				`${linksPath(kind, id)}/${encodeURIComponent(linkId)}`
			)
	};
}
