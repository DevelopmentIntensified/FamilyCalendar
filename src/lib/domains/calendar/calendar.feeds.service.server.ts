/**
 * calendar feeds service: subscribe a calendar to an ICS feed (the McKinney Ave
 * leases app publishes one) and attach plain document links to events and tasks.
 *
 * - **Subscribe**: the address is checked (`normalizeFeedUrl`) and the feed is
 *   read once before it is saved, so a wrong address or a non-calendar reply is
 *   refused now and not at the first sync. Events land on a calendar the person
 *   owns or shares through their family.
 * - **Sync**: the feed is the source of truth. New entries become Events, known
 *   ones are updated in place (matched by UID), entries the feed dropped are
 *   removed, and an Event deleted here stays out. A failed read keeps the
 *   events already there and records the reason on the feed.
 * - **Document links**: a URL with a title on an event or a task. Only the URL
 *   is stored. The event wrappers check event access; a task's own handlers
 *   (tasks domain) check the task and call the `…ForTarget` functions.
 *
 * Doc: ./README.md#ics-feeds-and-document-links
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { withTx } from '$lib/kernel/db/database.server';
import type { DocumentLinkRecord, IcsFeedRecord } from '$lib/kernel/db/tables.server';
import { forbidden, invalid, notFound } from '$lib/kernel/errors/appError';
import { CALENDAR_COPY } from './calendar.contract';
import type {
	CalendarDocumentLinkWire,
	CalendarFeedSyncResponse,
	CalendarFeedWire,
	CalendarFeedsResponse
} from './calendar.contract';
import {
	nudgeCalendarEventsChanged,
	listAccessibleCalendarIds
} from './calendar.calendars.service.server';
import {
	deleteDocumentLink,
	deleteFeed,
	deleteFeedLinks,
	findDocumentLink,
	findFeed,
	insertDocumentLink,
	insertFeed,
	listDocumentLinks,
	listFeedLinks,
	listFeeds,
	listFeedsDueForRefresh,
	markFeedResult,
	saveFeedLink
} from './calendar.feeds.repo.server';
import {
	documentTitleFor,
	feedNameFor,
	normalizeDocumentUrl,
	normalizeFeedUrl,
	planFeedSync,
	type FeedEntry
} from './calendar.feeds.rules';
import { parseIcsWithUids } from './calendar.ics.rules';
import {
	importCalendarName,
	listImportTargets,
	resolveImportTarget
} from './calendar.ics.service.server';
import {
	deleteEventRow,
	findCalendar,
	findEvent,
	insertCreatorRsvp,
	insertEventRow,
	updateEventRow
} from './calendar.repo.server';
import { resolveMasterId } from './calendar.occurrence.rules';
import { eventTouchDecision } from './calendar.scope.rules';

export const FEED_COPY = {
	needsUrl: 'Enter the feed address, like https://leases.example.com/calendar.ics.',
	unreachable: 'Could not reach that feed. Check the address opens in your browser.',
	notCalendar: 'That address did not return a calendar (.ics) file.',
	gone: 'That feed address no longer works. It may have been replaced or turned off: get the new link and subscribe again.',
	refused: 'The feed refused the request. If its address needs a token, use the full private link.',
	tooLarge: 'That feed is too large to read (over 5 MB).',
	tooMany: 'You can subscribe to at most 10 feeds.',
	notFound: 'That feed is not subscribed.',
	docNeedsUrl: 'Enter a web address for the document, like https://files.example.com/lease.pdf.',
	docTooMany: 'That already has 20 links. Remove one first.',
	docNotFound: 'That link is not there.',
	docForbidden: 'Only the person who added a link, or the owner, can remove it.'
} as const;

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const MAX_FEEDS = 10;
const MAX_DOC_LINKS = 20;

// --- feeds -----------------------------------------------------------------

async function calendarNameOf(ctx: Ctx, calendarId: string): Promise<string> {
	const calendar = await findCalendar(ctx.db, calendarId);
	return calendar ? importCalendarName(calendar) : 'Calendar';
}

async function feedWire(ctx: Ctx, feed: IcsFeedRecord): Promise<CalendarFeedWire> {
	return {
		id: feed.id,
		name: feed.name,
		url: feed.url,
		calendarId: feed.calendarId,
		calendarName: await calendarNameOf(ctx, feed.calendarId),
		lastSyncedAt: feed.lastSyncedAt,
		lastError: feed.lastError
	};
}

/** The feed's text, or the worded reason it could not be read. */
async function fetchFeed(
	ctx: Ctx,
	url: string
): Promise<{ readonly text: string } | { readonly problem: string }> {
	let response;
	try {
		response = await ctx.http.request({
			url,
			headers: { Accept: 'text/calendar, text/plain, */*', 'User-Agent': ctx.config.userAgent },
			timeoutMs: REQUEST_TIMEOUT_MS,
			network: { allowPrivate: ctx.config.allowPrivateNetworks }
		});
	} catch {
		return { problem: FEED_COPY.unreachable };
	}
	if (response.status === 404 || response.status === 410) return { problem: FEED_COPY.gone };
	if (response.status === 401 || response.status === 403) return { problem: FEED_COPY.refused };
	if (!response.ok) return { problem: FEED_COPY.unreachable };
	if (response.body.length > MAX_FEED_BYTES) return { problem: FEED_COPY.tooLarge };
	if (!/BEGIN:VCALENDAR/i.test(response.body)) return { problem: FEED_COPY.notCalendar };
	return { text: response.body };
}

export async function getFeeds(ctx: Ctx, actor: Actor): Promise<CalendarFeedsResponse> {
	const { calendars } = await listImportTargets(ctx, actor);
	const rows = await listFeeds(ctx.db, actor.id);
	const feeds: CalendarFeedWire[] = [];
	for (const row of rows) feeds.push(await feedWire(ctx, row));
	return { feeds, calendars };
}

export async function addFeed(
	ctx: Ctx,
	actor: Actor,
	input: { readonly url: string; readonly name: string; readonly calendarId: string }
): Promise<CalendarFeedSyncResponse> {
	const url = normalizeFeedUrl(input.url, !ctx.config.production, ctx.config.allowPrivateNetworks);
	if (!url) throw invalid(FEED_COPY.needsUrl);
	const target = await resolveImportTarget(ctx, actor, input.calendarId);
	if ((await listFeeds(ctx.db, actor.id)).length >= MAX_FEEDS) throw invalid(FEED_COPY.tooMany);
	const fetched = await fetchFeed(ctx, url);
	if ('problem' in fetched) throw invalid(fetched.problem);
	const feed = await insertFeed(ctx.db, {
		userId: actor.id,
		calendarId: target.calendarId,
		name: feedNameFor(url, input.name),
		url
	});
	return await applyFeed(ctx, actor, feed, fetched.text);
}

export async function removeFeed(
	ctx: Ctx,
	actor: Actor,
	id: string
): Promise<{ readonly removed: boolean }> {
	return { removed: (await deleteFeed(ctx.db, actor.id, id)) > 0 };
}

export async function syncFeed(
	ctx: Ctx,
	actor: Actor,
	id: string
): Promise<CalendarFeedSyncResponse> {
	const feed = await findFeed(ctx.db, actor.id, id);
	if (!feed) throw notFound(FEED_COPY.notFound);
	// The calendar must still be the person's to write into.
	await resolveImportTarget(ctx, actor, feed.calendarId);
	const fetched = await fetchFeed(ctx, feed.url);
	if ('problem' in fetched) {
		await markFeedResult(ctx.db, feed.id, { syncedAt: null, error: fetched.problem });
		throw invalid(fetched.problem);
	}
	return await applyFeed(ctx, actor, feed, fetched.text);
}

function eventFields(entry: FeedEntry) {
	const draft = entry.draft;
	return {
		title: draft.title,
		start: draft.startIso,
		end: draft.endIso,
		description: draft.description,
		location: draft.location,
		allDay: draft.allDay,
		recurrenceFrequency: draft.recurrenceFrequency,
		recurrenceInterval: draft.recurrenceInterval,
		recurrenceByDay: draft.recurrenceByDay,
		recurrenceCount: draft.recurrenceCount,
		recurrenceUntil: draft.recurrenceUntil
	};
}

async function applyFeed(
	ctx: Ctx,
	actor: Actor,
	feed: IcsFeedRecord,
	text: string
): Promise<CalendarFeedSyncResponse> {
	const links = await listFeedLinks(ctx.db, feed.id);
	const plan = planFeedSync(parseIcsWithUids(text), links);
	let added = 0;
	let updated = 0;
	let removed = 0;
	let failed = 0;

	for (const entry of plan.add) {
		try {
			await withTx(ctx, async (txCtx) => {
				const row = await insertEventRow(txCtx.db, {
					calendarId: feed.calendarId,
					ownerId: actor.id,
					...eventFields(entry),
					reminderMinutes: null
				});
				await insertCreatorRsvp(txCtx.db, row.id, actor.id);
				await saveFeedLink(txCtx.db, { feedId: feed.id, uid: entry.uid, eventId: row.id });
			});
			added++;
		} catch (error) {
			failed++;
			ctx.log.error('feed_add_failed', {
				message: error instanceof Error ? error.message : String(error)
			});
		}
	}
	for (const row of plan.refresh) {
		const current = await findEvent(ctx.db, row.eventId);
		if (!current) continue;
		const next = eventFields(row.entry);
		const changed =
			current.title !== next.title ||
			new Date(current.start).getTime() !== new Date(next.start).getTime() ||
			(current.end === null ? null : new Date(current.end).getTime()) !==
				(next.end === null ? null : new Date(next.end).getTime()) ||
			current.allDay !== next.allDay ||
			(current.description ?? null) !== next.description ||
			(current.location ?? null) !== next.location ||
			(current.recurrenceFrequency ?? null) !== next.recurrenceFrequency ||
			(current.recurrenceInterval ?? null) !== next.recurrenceInterval ||
			(current.recurrenceCount ?? null) !== next.recurrenceCount;
		if (!changed) continue;
		await updateEventRow(ctx.db, row.eventId, next);
		updated++;
	}
	for (const eventId of plan.remove) {
		removed += await deleteEventRow(ctx.db, eventId);
	}
	await deleteFeedLinks(ctx.db, feed.id, plan.forget);

	const now = ctx.clock.now().toISOString();
	const error = failed > 0 ? `Couldn't add ${failed} ${failed === 1 ? 'entry' : 'entries'}.` : null;
	await markFeedResult(ctx.db, feed.id, { syncedAt: now, error });
	if (added > 0 || updated > 0 || removed > 0) {
		void nudgeCalendarEventsChanged(ctx, actor, [feed.calendarId]);
	}
	const fresh = (await findFeed(ctx.db, actor.id, feed.id)) ?? feed;
	return { feed: await feedWire(ctx, fresh), added, updated, removed };
}

// --- document links --------------------------------------------------------

export type DocumentTargetKind = 'event' | 'task';

function linkWire(row: DocumentLinkRecord): CalendarDocumentLinkWire {
	return { id: row.id, url: row.url, title: row.title, createdAt: row.createdAt };
}

/** Links on a target the caller has ALREADY checked access to. */
export async function listDocumentLinksForTarget(
	ctx: Ctx,
	kind: DocumentTargetKind,
	targetId: string
): Promise<CalendarDocumentLinkWire[]> {
	return (await listDocumentLinks(ctx.db, kind, targetId)).map(linkWire);
}

/** Add a link to a target the caller has ALREADY checked access to. */
export async function addDocumentLinkForTarget(
	ctx: Ctx,
	actor: Actor,
	target: { readonly kind: DocumentTargetKind; readonly id: string },
	input: { readonly url: string; readonly title: string }
): Promise<CalendarDocumentLinkWire> {
	const url = normalizeDocumentUrl(input.url);
	if (!url) throw invalid(FEED_COPY.docNeedsUrl);
	if ((await listDocumentLinks(ctx.db, target.kind, target.id)).length >= MAX_DOC_LINKS) {
		throw invalid(FEED_COPY.docTooMany);
	}
	const row = await insertDocumentLink(ctx.db, {
		userId: actor.id,
		targetKind: target.kind,
		targetId: target.id,
		url,
		title: documentTitleFor(url, input.title)
	});
	return linkWire(row);
}

/** Remove a link from a target the caller has ALREADY checked access to; the adder or the target's owner may. */
export async function removeDocumentLinkForTarget(
	ctx: Ctx,
	actor: Actor,
	target: {
		readonly kind: DocumentTargetKind;
		readonly id: string;
		readonly ownedByActor: boolean;
	},
	linkId: string
): Promise<{ readonly removed: boolean }> {
	const row = await findDocumentLink(ctx.db, linkId);
	if (!row || row.targetKind !== target.kind || row.targetId !== target.id) {
		throw notFound(FEED_COPY.docNotFound);
	}
	if (row.userId !== actor.id && !target.ownedByActor) throw forbidden(FEED_COPY.docForbidden);
	return { removed: (await deleteDocumentLink(ctx.db, linkId)) > 0 };
}

async function checkedEvent(ctx: Ctx, actor: Actor, rawEventId: string) {
	const row = await findEvent(ctx.db, resolveMasterId(rawEventId) ?? rawEventId);
	const decision = eventTouchDecision(
		row,
		actor.id,
		await listAccessibleCalendarIds(ctx, actor.id)
	);
	if (decision === 'not-found' || !row) throw notFound(CALENDAR_COPY.eventNotFound);
	if (decision === 'forbidden') throw forbidden(CALENDAR_COPY.noAccessToEvent);
	// A family-mirror copy shares its master's links.
	return row.mirrorOf ?? row.id;
}

export async function listEventLinks(ctx: Ctx, actor: Actor, eventId: string) {
	return await listDocumentLinksForTarget(ctx, 'event', await checkedEvent(ctx, actor, eventId));
}

export async function addEventLink(
	ctx: Ctx,
	actor: Actor,
	eventId: string,
	input: { readonly url: string; readonly title: string }
) {
	const masterId = await checkedEvent(ctx, actor, eventId);
	return await addDocumentLinkForTarget(ctx, actor, { kind: 'event', id: masterId }, input);
}

export async function removeEventLink(ctx: Ctx, actor: Actor, eventId: string, linkId: string) {
	const masterId = await checkedEvent(ctx, actor, eventId);
	const master = await findEvent(ctx.db, masterId);
	return await removeDocumentLinkForTarget(
		ctx,
		actor,
		{ kind: 'event', id: masterId, ownedByActor: master?.ownerId === actor.id },
		linkId
	);
}

// --- scheduled refresh -----------------------------------------------------

/** Most feeds one scheduled run reads: the longest-unsynced first, so every feed gets its turn. */
export const FEED_REFRESH_LIMIT = 100;

export interface FeedRefreshReport {
	readonly feeds: number;
	readonly failed: number;
}

/**
 * The daily refresh of every subscribed feed (run from the tasks-sweep cron).
 * Each feed is read as its owner would; one failing feed records its reason
 * on itself and never stops the others.
 */
export async function refreshAllFeeds(
	ctx: Ctx,
	limit: number = FEED_REFRESH_LIMIT
): Promise<FeedRefreshReport> {
	const due = await listFeedsDueForRefresh(ctx.db, limit);
	let failed = 0;
	for (const feed of due) {
		const owner: Actor = { id: feed.userId, email: null, isAdmin: false, via: 'session' };
		try {
			await syncFeed(ctx, owner, feed.id);
		} catch {
			failed++;
		}
	}
	return { feeds: due.length, failed };
}
