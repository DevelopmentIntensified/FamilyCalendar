/**
 * calendar lodestone client: the pieces both Lodestone services share (#361,
 * #366): the words a refusal gets, the agent token sealed at rest, and a small
 * client over `ctx.http` that reads and writes `/api/agent`.
 *
 * Doc: ./README.md#lodestone-link
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from '$lib/kernel/validation/validators';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import type { LodestoneDate, LodestonePerson } from './calendar.birthday.rules';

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
	pushNeedsWrite: 'Birthdays were not sent to Lodestone: the token lacks the contacts:write scope.',
	peopleNeedsWrite:
		'Dates with people were not sent to Lodestone: the token lacks the contacts:write scope.',
	needsNewerLodestone:
		'This Lodestone is too old for that. Update it (it needs the events and documents changes), then try again.',
	personNotFound: 'Lodestone has no such person.',
	tooManyPeople: 'An event can have at most 20 people.',
	badDocumentUrl: 'A document link needs an address starting with http:// or https://.',
	eventNotFound: 'That event was not found.',
	notYourEvent: 'Only the person who made an event can add people to it.'
} as const;

export const REQUEST_TIMEOUT_MS = 15_000;
const PAGE_LIMIT = 500;
const MAX_PAGES = 20;

// --- token at rest -------------------------------------------------------------

function tokenKey(ctx: Ctx): Buffer {
	return createHash('sha256').update(`lodestone-token:${ctx.config.sessionSecret}`).digest();
}

export function sealToken(ctx: Ctx, token: string): string {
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
export function openToken(ctx: Ctx, sealed: string): string | null {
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
	notes: z.string().nullable().optional(),
	contacts: z.array(LodestonePersonWire).optional().default([]),
	source: z.string().nullable().optional(),
	externalId: z.string().nullable().optional()
});

export const EventsPage = z.object({
	events: z.array(LodestoneDateWire),
	nextCursor: z.string().nullable().optional()
});
export const ContactsPage = z.object({
	contacts: z.array(LodestonePersonWire),
	nextCursor: z.string().nullable().optional()
});
export const TxResult = z.object({ results: z.array(z.object({ id: z.string() })).min(1) });

const DocumentWire = z.object({
	id: z.string(),
	title: z.string().optional().default(''),
	url: z.string()
});
/** A document list, as a bare array or wrapped as `{ documents }`. */
export const DocumentsPage = z
	.union([z.array(DocumentWire), z.object({ documents: z.array(DocumentWire) })])
	.transform((value) => (Array.isArray(value) ? value : value.documents));

export type LodestoneProblem = 'tokenRefused' | 'needsReadScope' | 'unreachable' | 'notLodestone';

export class LodestoneError extends Error {
	constructor(readonly problem: LodestoneProblem) {
		super(LODESTONE_COPY[problem]);
	}
}

/** A JSON body read against a schema; null when it is not JSON or not that shape. */
export function readJson<T>(body: string, schema: z.ZodType<T>): T | null {
	try {
		const parsed = schema.safeParse(JSON.parse(body));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export interface LodestoneReply {
	readonly status: number;
	readonly body: string;
}

export interface LodestoneClient {
	/** A parsed read; throws a LodestoneError for every way Lodestone can refuse it. */
	readonly get: <T>(path: string, schema: z.ZodType<T>) => Promise<T>;
	/**
	 * Any request, answered as its status and raw body. Only an unreachable server
	 * or a refused token throws; the caller reads the rest (403 scope, 404 gone).
	 */
	readonly send: (
		method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
		path: string,
		body?: unknown,
		idempotencyKey?: string
	) => Promise<LodestoneReply>;
}

export function lodestoneClient(ctx: Ctx, baseUrl: string, token: string): LodestoneClient {
	const headers = {
		Authorization: `Bearer ${token}`,
		Accept: 'application/json',
		'User-Agent': ctx.config.userAgent
	};
	async function send(
		method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
		path: string,
		body?: unknown,
		idempotencyKey?: string
	): Promise<LodestoneReply> {
		let response;
		try {
			response = await ctx.http.request({
				url: `${baseUrl}/api/agent${path}`,
				method,
				headers:
					body === undefined
						? headers
						: {
								...headers,
								'Content-Type': 'application/json',
								...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
							},
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
				timeoutMs: REQUEST_TIMEOUT_MS
			});
		} catch {
			throw new LodestoneError('unreachable');
		}
		if (response.status === 401) throw new LodestoneError('tokenRefused');
		return { status: response.status, body: response.body };
	}
	return {
		send,
		async get(path, schema) {
			const response = await send('GET', path);
			if (response.status === 403) throw new LodestoneError('needsReadScope');
			if (response.status < 200 || response.status >= 300) throw new LodestoneError('notLodestone');
			const parsed = readJson(response.body, schema);
			if (parsed === null) throw new LodestoneError('notLodestone');
			return parsed;
		}
	};
}

export interface LodestoneDates {
	readonly dates: LodestoneDate[];
	/** False when the pages ran out before Lodestone's list did: absence then proves nothing. */
	readonly complete: boolean;
}

export async function readAllDates(client: LodestoneClient): Promise<LodestoneDates> {
	const out: LodestoneDate[] = [];
	let cursor: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const query: string = `?limit=${PAGE_LIMIT}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
		const result = await client.get(`/events${query}`, EventsPage);
		out.push(
			...result.events.map((row) => ({
				...row,
				notes: row.notes ?? undefined,
				source: row.source ?? undefined,
				externalId: row.externalId ?? undefined
			}))
		);
		cursor = result.nextCursor ?? null;
		if (!cursor) return { dates: out, complete: true };
	}
	return { dates: out, complete: false };
}

export async function readAllPeople(client: LodestoneClient): Promise<LodestonePerson[]> {
	const out: LodestonePerson[] = [];
	let cursor: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const query: string = `?limit=${PAGE_LIMIT}&fields=id,name,aliases${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
		const result = await client.get(`/contacts${query}`, ContactsPage);
		out.push(...result.contacts);
		cursor = result.nextCursor ?? null;
		if (!cursor) break;
	}
	return out;
}
