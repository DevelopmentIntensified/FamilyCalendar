/**
 * calendar lodestone service: the two-way link with the person's Lodestone
 * (their personal CRM) through its agent API (#361).
 *
 * - **Link**: address + an agent token (scopes `contacts:read`, and
 *   `contacts:write` for the push) + the FamilyPlanz calendar dates land in.
 *   The token is checked against Lodestone before it is saved, stored
 *   AES-256-GCM encrypted (key derived from the session secret) and never
 *   sent back.
 * - **Sync** (one tap): Lodestone dates (`GET /api/agent/events`) become
 *   all-day Events in the linked calendar, yearly when they recur, and later
 *   runs update them in place; an Event deleted here stays deleted. Then each
 *   FamilyPlanz birthday in that calendar (`calendar.birthday.rules.ts`) is
 *   added to the Lodestone person of that exact name or alias who has no
 *   birthday yet (`create_event` through `/api/agent/tx`).
 *
 * Doc: ./README.md#lodestone-link
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { withTx } from '$lib/kernel/db/database.server';
import { invalid, notFound } from '$lib/kernel/errors/appError';
import {
	birthdayPersonOf,
	nameMatchKey,
	normalizeLodestoneUrl,
	planLodestonePull,
	planLodestonePush,
	type FamilyPlanzBirthday,
	type LodestoneDate,
	type LodestoneEventDraft,
	type LodestonePerson
} from './calendar.birthday.rules';
import {
	EventsPage,
	LODESTONE_COPY,
	LodestoneError,
	TxResult,
	lodestoneClient,
	openToken,
	readAllDates,
	readAllPeople,
	readJson,
	sealToken
} from './calendar.lodestoneClient.service.server';
import { nudgeCalendarEventsChanged } from './calendar.calendars.service.server';
import {
	importCalendarName,
	listImportTargets,
	resolveImportTarget
} from './calendar.ics.service.server';
import { reconcilePeopleEvents } from './calendar.lodestone.people.service.server';
import {
	deleteLodestoneLink,
	findLodestoneLink,
	listLodestoneEventLinks,
	listYearlyAllDayEvents,
	markLodestoneSynced,
	saveLodestoneEventLink,
	upsertLodestoneLink
} from './calendar.lodestone.repo.server';
import {
	findCalendar,
	findEvent,
	insertCreatorRsvp,
	insertEventRow,
	updateEventRow
} from './calendar.repo.server';

export { LODESTONE_COPY };

/**
 * Whether this Lodestone keeps event edits, deletes and sources: it answers
 * `/events/changes`, which came in the same release. Any failure reads as no,
 * so an older server is never asked to edit or delete.
 */
async function probeEditSupport(client: ReturnType<typeof lodestoneClient>): Promise<boolean> {
	try {
		return (await client.send('GET', '/events/changes?limit=1')).status === 200;
	} catch {
		return false;
	}
}

const BIRTHDAY_LEAD_DAYS = 14;

// --- link settings -------------------------------------------------------------

export interface LodestoneLinkView {
	readonly linked: boolean;
	readonly baseUrl: string | null;
	readonly calendarId: string | null;
	readonly calendarName: string | null;
	readonly lastSyncedAt: string | null;
	/** The token stopped opening (server secret changed): paste a new one. */
	readonly needsNewToken: boolean;
	readonly calendars: readonly { readonly id: string; readonly name: string }[];
}

export async function getLodestoneLink(ctx: Ctx, actor: Actor): Promise<LodestoneLinkView> {
	const { calendars } = await listImportTargets(ctx, actor);
	const link = await findLodestoneLink(ctx.db, actor.id);
	if (!link) {
		return {
			linked: false,
			baseUrl: null,
			calendarId: null,
			calendarName: null,
			lastSyncedAt: null,
			needsNewToken: false,
			calendars
		};
	}
	const calendar = await findCalendar(ctx.db, link.calendarId);
	return {
		linked: true,
		baseUrl: link.baseUrl,
		calendarId: link.calendarId,
		calendarName: calendar ? importCalendarName(calendar) : null,
		lastSyncedAt: link.lastSyncedAt,
		needsNewToken: openToken(ctx, link.tokenCiphertext) === null,
		calendars
	};
}

/**
 * Link (or relink). The token is optional when a link exists (keep the
 * stored one); either way it is tried against Lodestone before saving, so a
 * wrong address or token is refused here and not at the first sync.
 */
export async function saveLodestoneLink(
	ctx: Ctx,
	actor: Actor,
	input: { readonly baseUrl: string; readonly token?: string | null; readonly calendarId: string }
): Promise<LodestoneLinkView> {
	const baseUrl = normalizeLodestoneUrl(input.baseUrl ?? '', !ctx.config.production);
	if (!baseUrl) throw invalid(LODESTONE_COPY.needsAddress);
	const target = await resolveImportTarget(ctx, actor, input.calendarId);
	const existing = await findLodestoneLink(ctx.db, actor.id);
	const pasted = input.token?.trim() ?? '';
	const token = pasted || (existing ? openToken(ctx, existing.tokenCiphertext) : null);
	if (!token) throw invalid(LODESTONE_COPY.needsToken);
	try {
		await lodestoneClient(ctx, baseUrl, token).get('/events?limit=1', EventsPage);
	} catch (error) {
		if (error instanceof LodestoneError) throw invalid(error.message);
		throw error;
	}
	await upsertLodestoneLink(ctx.db, {
		userId: actor.id,
		baseUrl,
		tokenCiphertext: sealToken(ctx, token),
		calendarId: target.calendarId
	});
	return await getLodestoneLink(ctx, actor);
}

export async function removeLodestoneLink(
	ctx: Ctx,
	actor: Actor
): Promise<{ readonly removed: boolean }> {
	return { removed: (await deleteLodestoneLink(ctx.db, actor.id)) > 0 };
}

// --- sync ----------------------------------------------------------------------

export interface LodestoneSyncReport {
	/** Lodestone dates newly on the calendar. */
	readonly added: number;
	/** Linked dates whose title, day or notes changed in Lodestone. */
	readonly updated: number;
	/** FamilyPlanz birthdays newly in Lodestone. */
	readonly sent: number;
	/** Events with people newly sent to Lodestone, and edits carried either way (#366). */
	readonly peopleSent: number;
	readonly peopleEdited: number;
	/** Dates removed on the other side because one side deleted them (#366). */
	readonly removed: number;
	readonly skipped: number;
	/** FamilyPlanz birthdays with no single Lodestone person of that name or alias. */
	readonly unmatched: readonly string[];
	readonly errors: readonly string[];
	readonly lastSyncedAt: string;
}

function eventFields(draft: LodestoneEventDraft) {
	return {
		title: draft.title,
		start: `${draft.day}T00:00:00.000Z`,
		end: `${draft.day}T23:59:59.999Z`,
		allDay: true,
		description: draft.description,
		recurrenceFrequency: draft.yearly ? 'yearly' : null,
		recurrenceInterval: draft.yearly ? 1 : null
	};
}

/** The calendar day of an all-day start, whether it was stored as UTC or local midnight. */
function allDayDay(start: string): string {
	const instant = new Date(start);
	if (Number.isNaN(instant.getTime())) return start.slice(0, 10);
	return new Date(instant.getTime() + 12 * 3_600_000).toISOString().slice(0, 10);
}

export async function syncLodestone(ctx: Ctx, actor: Actor): Promise<LodestoneSyncReport> {
	const link = await findLodestoneLink(ctx.db, actor.id);
	if (!link) throw notFound(LODESTONE_COPY.notLinked);
	const token = openToken(ctx, link.tokenCiphertext);
	if (!token) throw invalid(LODESTONE_COPY.needsToken);
	// The calendar must still be the person's to write into.
	await resolveImportTarget(ctx, actor, link.calendarId);

	const client = lodestoneClient(ctx, link.baseUrl, token);
	let allDates: LodestoneDate[];
	let datesComplete: boolean;
	let people: LodestonePerson[];
	let supportsEdits: boolean;
	try {
		const read = await readAllDates(client);
		allDates = read.dates;
		datesComplete = read.complete;
		people = await readAllPeople(client);
		supportsEdits = await probeEditSupport(client);
	} catch (error) {
		if (error instanceof LodestoneError) throw invalid(error.message);
		throw error;
	}

	// A date this link sent is reconciled below, never pulled back in as a new one.
	const dates = allDates.filter((date) => date.source !== 'familyplanz');
	const links = await listLodestoneEventLinks(ctx.db, actor.id);
	const linkedEventIds = new Set(links.map((row) => row.eventId).filter((id) => id !== null));
	const calendarRows = await listYearlyAllDayEvents(ctx.db, link.calendarId);
	const calendarBirthdays: FamilyPlanzBirthday[] = [];
	for (const row of calendarRows) {
		const name = birthdayPersonOf(row);
		if (name !== null) calendarBirthdays.push({ eventId: row.id, name, day: allDayDay(row.start) });
	}
	const unlinkedBirthdayKeys = new Set(
		calendarBirthdays.filter((b) => !linkedEventIds.has(b.eventId)).map((b) => nameMatchKey(b.name))
	);

	// Pull: Lodestone → FamilyPlanz.
	const pull = planLodestonePull({ dates, links, calendarBirthdayKeys: unlinkedBirthdayKeys });
	let added = 0;
	let updated = 0;
	let skipped = pull.skipped + (allDates.length - dates.length);
	const errors: string[] = [];
	for (const row of pull.add) {
		try {
			await withTx(ctx, async (txCtx) => {
				const created = await insertEventRow(txCtx.db, {
					calendarId: link.calendarId,
					ownerId: actor.id,
					...eventFields(row.draft),
					location: null,
					reminderMinutes: null
				});
				await insertCreatorRsvp(txCtx.db, created.id, actor.id);
				await saveLodestoneEventLink(txCtx.db, {
					userId: actor.id,
					lodestoneEventId: row.lodestoneId,
					eventId: created.id,
					direction: 'in'
				});
			});
			added++;
		} catch (error) {
			ctx.log.error('lodestone_pull_row_failed', {
				message: error instanceof Error ? error.message : String(error)
			});
			errors.push(`Couldn't add “${row.draft.title}”.`);
		}
	}
	for (const row of pull.refresh) {
		const current = await findEvent(ctx.db, row.eventId);
		if (!current) {
			skipped++;
			continue;
		}
		const next = eventFields(row.draft);
		const changed =
			current.title !== next.title ||
			allDayDay(current.start) !== row.draft.day ||
			(current.description ?? null) !== next.description ||
			(current.recurrenceFrequency ?? null) !== next.recurrenceFrequency;
		if (!changed) {
			skipped++;
			continue;
		}
		await updateEventRow(ctx.db, row.eventId, next);
		updated++;
	}

	// Push: FamilyPlanz birthdays → Lodestone people.
	const push = planLodestonePush({
		birthdays: calendarBirthdays,
		people,
		dates,
		links
	});
	let sent = 0;
	skipped += push.skipped;
	let writeRefused = false;
	for (const row of push.create) {
		if (writeRefused) break;
		try {
			const answer = await client.send(
				'POST',
				'/tx',
				{
					ops: [
						{
							op: 'create_event',
							params: {
								contactIds: [row.personId],
								title: 'Birthday',
								kind: 'birthday',
								date: row.day,
								recurring: true,
								leadDays: BIRTHDAY_LEAD_DAYS
							}
						}
					]
				},
				`familyplanz-birthday-${row.eventId}`
			);
			if (answer.status === 403) {
				writeRefused = true;
				errors.push(LODESTONE_COPY.pushNeedsWrite);
				break;
			}
			const result = answer.status < 300 ? readJson(answer.body, TxResult) : null;
			if (result === null) {
				errors.push(`Couldn't add ${row.name}'s birthday to Lodestone.`);
				continue;
			}
			await saveLodestoneEventLink(ctx.db, {
				userId: actor.id,
				lodestoneEventId: result.results[0]?.id ?? '',
				eventId: row.eventId,
				direction: 'out'
			});
			sent++;
		} catch (error) {
			if (error instanceof LodestoneError) {
				errors.push(error.message);
				break;
			}
			throw error;
		}
	}

	// People on events, edits and deletes (#366).
	const people2 = await reconcilePeopleEvents(ctx, actor, {
		client,
		calendarId: link.calendarId,
		dates: allDates,
		datesComplete,
		supportsEdits,
		links: await listLodestoneEventLinks(ctx.db, actor.id)
	});
	errors.push(...people2.errors);

	const now = ctx.clock.now().toISOString();
	await markLodestoneSynced(ctx.db, actor.id, now);
	if (added > 0 || updated > 0 || people2.localChanged) {
		void nudgeCalendarEventsChanged(ctx, actor, [link.calendarId]);
	}
	return {
		added,
		updated,
		sent,
		peopleSent: people2.sent,
		peopleEdited: people2.edited,
		removed: people2.removed,
		skipped,
		unmatched: push.unmatched,
		errors,
		lastSyncedAt: now
	};
}
