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
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from '$lib/kernel/validation/validators';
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
import { nudgeCalendarEventsChanged } from './calendar.calendars.service.server';
import {
	importCalendarName,
	listImportTargets,
	resolveImportTarget
} from './calendar.ics.service.server';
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

export const LODESTONE_COPY = {
	needsAddress: 'Enter your Lodestone address, like https://lodestone.example.com.',
	needsToken: 'Paste an agent token from Lodestone (Agents page).',
	tokenRefused:
		'Lodestone did not accept that token. Make a new one on its Agents page and paste it here.',
	needsReadScope:
		'That token cannot read contacts. Give it the contacts:read scope (and contacts:write to send birthdays back).',
	unreachable: 'Could not reach Lodestone at that address. Check it opens in your browser.',
	notLodestone:
		'That address did not answer like Lodestone. Use the address you open Lodestone at.',
	notLinked: 'Lodestone is not linked yet.',
	pushNeedsWrite: 'Birthdays were not sent to Lodestone: the token lacks the contacts:write scope.'
} as const;

const REQUEST_TIMEOUT_MS = 15_000;
const PAGE_LIMIT = 500;
const MAX_PAGES = 20;
const BIRTHDAY_LEAD_DAYS = 14;

// --- token at rest -------------------------------------------------------------

function tokenKey(ctx: Ctx): Buffer {
	return createHash('sha256').update(`lodestone-token:${ctx.config.sessionSecret}`).digest();
}

function sealToken(ctx: Ctx, token: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', tokenKey(ctx), iv);
	const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
	return [
		'v1',
		iv.toString('base64url'),
		cipher.getAuthTag().toString('base64url'),
		body.toString('base64url')
	].join('.');
}

/** Null when the stored token no longer opens (the session secret changed): the person links again. */
function openToken(ctx: Ctx, sealed: string): string | null {
	const [version, iv, tag, body] = sealed.split('.');
	if (version !== 'v1' || !iv || !tag || !body) return null;
	try {
		const decipher = createDecipheriv('aes-256-gcm', tokenKey(ctx), Buffer.from(iv, 'base64url'));
		decipher.setAuthTag(Buffer.from(tag, 'base64url'));
		return Buffer.concat([
			decipher.update(Buffer.from(body, 'base64url')),
			decipher.final()
		]).toString('utf8');
	} catch {
		return null;
	}
}

// --- Lodestone client ----------------------------------------------------------

const LodestonePersonWire = z.object({
	id: z.string(),
	name: z.string(),
	aliases: z.array(z.string()).optional().default([]),
	archived: z.boolean().optional()
});

const LodestoneDateWire = z.object({
	id: z.string(),
	title: z.string().optional().default(''),
	kind: z.string().optional().default('oneoff'),
	date: z.string(),
	recurring: z.boolean().optional().default(false),
	notes: z.string().optional(),
	contacts: z.array(LodestonePersonWire).optional().default([])
});

const EventsPage = z.object({
	events: z.array(LodestoneDateWire),
	nextCursor: z.string().nullable().optional()
});
const ContactsPage = z.object({
	contacts: z.array(LodestonePersonWire),
	nextCursor: z.string().nullable().optional()
});
const TxResult = z.object({ results: z.array(z.object({ id: z.string() })).min(1) });

type LodestoneProblem = 'tokenRefused' | 'needsReadScope' | 'unreachable' | 'notLodestone';

class LodestoneError extends Error {
	constructor(readonly problem: LodestoneProblem) {
		super(LODESTONE_COPY[problem]);
	}
}

/** A JSON body read against a schema; null when it is not JSON or not that shape. */
function readJson<T>(body: string, schema: z.ZodType<T>): T | null {
	try {
		const parsed = schema.safeParse(JSON.parse(body));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

/** The one write the link makes: a `/api/agent/tx` batch. */
interface LodestoneTxBody {
	readonly ops: readonly {
		readonly op: 'create_event';
		readonly params: {
			readonly contactIds: readonly string[];
			readonly title: string;
			readonly kind: 'birthday';
			readonly date: string;
			readonly recurring: boolean;
			readonly leadDays: number;
		};
	}[];
}

interface LodestoneClient {
	/** A parsed read; throws a LodestoneError for every way Lodestone can refuse it. */
	readonly get: <T>(path: string, schema: z.ZodType<T>) => Promise<T>;
	/** A write's status and raw body; only an unreachable server or a refused token throws. */
	readonly post: (
		path: string,
		body: LodestoneTxBody,
		idempotencyKey: string
	) => Promise<{ status: number; body: string }>;
}

function lodestoneClient(ctx: Ctx, baseUrl: string, token: string): LodestoneClient {
	const headers = {
		Authorization: `Bearer ${token}`,
		Accept: 'application/json',
		'User-Agent': ctx.config.userAgent
	};
	return {
		async get(path, schema) {
			let response;
			try {
				response = await ctx.http.request({
					url: `${baseUrl}/api/agent${path}`,
					headers,
					timeoutMs: REQUEST_TIMEOUT_MS
				});
			} catch {
				throw new LodestoneError('unreachable');
			}
			if (response.status === 401) throw new LodestoneError('tokenRefused');
			if (response.status === 403) throw new LodestoneError('needsReadScope');
			if (!response.ok) throw new LodestoneError('notLodestone');
			const parsed = readJson(response.body, schema);
			if (parsed === null) throw new LodestoneError('notLodestone');
			return parsed;
		},
		async post(path, body, idempotencyKey) {
			let response;
			try {
				response = await ctx.http.request({
					url: `${baseUrl}/api/agent${path}`,
					method: 'POST',
					headers: {
						...headers,
						'Content-Type': 'application/json',
						'Idempotency-Key': idempotencyKey
					},
					body: JSON.stringify(body),
					timeoutMs: REQUEST_TIMEOUT_MS
				});
			} catch {
				throw new LodestoneError('unreachable');
			}
			if (response.status === 401) throw new LodestoneError('tokenRefused');
			return { status: response.status, body: response.body };
		}
	};
}

async function readAllDates(client: LodestoneClient): Promise<LodestoneDate[]> {
	const out: LodestoneDate[] = [];
	let cursor: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const query: string = `?limit=${PAGE_LIMIT}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
		const page = await client.get(`/events${query}`, EventsPage);
		out.push(...page.events);
		cursor = page.nextCursor ?? null;
		if (!cursor) break;
	}
	return out;
}

async function readAllPeople(client: LodestoneClient): Promise<LodestonePerson[]> {
	const out: LodestonePerson[] = [];
	let cursor: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const query: string = `?limit=${PAGE_LIMIT}&fields=id,name,aliases${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
		const page = await client.get(`/contacts${query}`, ContactsPage);
		out.push(...page.contacts);
		cursor = page.nextCursor ?? null;
		if (!cursor) break;
	}
	return out;
}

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
	let dates: LodestoneDate[];
	let people: LodestonePerson[];
	try {
		dates = await readAllDates(client);
		people = await readAllPeople(client);
	} catch (error) {
		if (error instanceof LodestoneError) throw invalid(error.message);
		throw error;
	}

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
	let skipped = pull.skipped;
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
			const answer = await client.post(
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

	const now = ctx.clock.now().toISOString();
	await markLodestoneSynced(ctx.db, actor.id, now);
	if (added > 0 || updated > 0) void nudgeCalendarEventsChanged(ctx, actor, [link.calendarId]);
	return { added, updated, sent, skipped, unmatched: push.unmatched, errors, lastSyncedAt: now };
}
