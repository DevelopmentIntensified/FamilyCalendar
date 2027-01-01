/**
 * calendar lodestone person service: the person-facing half of the Lodestone
 * link (#366): the people list the picker uses, who is tagged on an Event,
 * and the documents linked to a person (read and written in Lodestone; only
 * the reference moves, never the file).
 *
 * Doc: ./README.md#lodestone-people
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { invalid, notFound } from '$lib/kernel/errors/appError';
import {
	DocumentsPage,
	LODESTONE_COPY,
	LodestoneError,
	lodestoneClient,
	openToken,
	readAllPeople,
	readJson,
	type LodestoneClient
} from './calendar.lodestoneClient.service.server';
import {
	findLodestoneLink,
	hasPeopleSyncWork,
	listEventPeople,
	replaceEventPeople,
	type EventPersonRow
} from './calendar.lodestone.repo.server';
import { syncLodestone } from './calendar.lodestone.service.server';
import { resolveOccurrenceId } from './calendar.occurrence.rules';
import { findEvent } from './calendar.repo.server';

const MAX_PEOPLE_PER_EVENT = 20;

export interface LodestonePersonWire {
	readonly id: string;
	readonly name: string;
}
export interface PersonDocumentWire {
	readonly id: string;
	readonly title: string;
	readonly url: string;
}

async function openClient(ctx: Ctx, actor: Actor): Promise<LodestoneClient> {
	const link = await findLodestoneLink(ctx.db, actor.id);
	if (!link) throw notFound(LODESTONE_COPY.notLinked);
	const token = openToken(ctx, link.tokenCiphertext);
	if (!token) throw invalid(LODESTONE_COPY.needsToken);
	return lodestoneClient(ctx, link.baseUrl, token);
}

/** A Lodestone refusal as the worded 400 the page shows. */
function refused(error: unknown): never {
	if (error instanceof LodestoneError) throw invalid(error.message);
	throw error;
}

/** Everyone in the person's Lodestone (not archived), for the tag picker. */
export async function listLodestonePeople(
	ctx: Ctx,
	actor: Actor
): Promise<{ readonly people: readonly LodestonePersonWire[] }> {
	const client = await openClient(ctx, actor);
	try {
		const people = await readAllPeople(client);
		return {
			people: people
				.filter((person) => !person.archived)
				.map((person) => ({ id: person.id, name: person.name }))
				.sort((a, b) => a.name.localeCompare(b.name))
		};
	} catch (error) {
		return refused(error);
	}
}

async function ownEventId(ctx: Ctx, actor: Actor, rawId: string): Promise<string> {
	const masterId = resolveOccurrenceId(rawId)?.masterId;
	if (!masterId) throw invalid(LODESTONE_COPY.eventNotFound);
	const event = await findEvent(ctx.db, masterId);
	if (!event) throw notFound(LODESTONE_COPY.eventNotFound);
	if (event.ownerId !== actor.id || event.mirrorOf) throw invalid(LODESTONE_COPY.notYourEvent);
	return event.id;
}

/** Who is tagged on an Event; only its maker sees them. */
export async function getEventPeople(
	ctx: Ctx,
	actor: Actor,
	rawId: string
): Promise<{ readonly people: readonly EventPersonRow[]; readonly linked: boolean }> {
	const masterId = resolveOccurrenceId(rawId)?.masterId;
	const event = masterId ? await findEvent(ctx.db, masterId) : null;
	const linked = (await findLodestoneLink(ctx.db, actor.id)) !== null;
	if (!event || event.ownerId !== actor.id) return { people: [], linked };
	return { people: await listEventPeople(ctx.db, event.id), linked };
}

/**
 * Replace who is tagged on an Event, then sync so the date reaches Lodestone
 * now. The sync is best effort: the tags are saved either way, and `synced`
 * says whether Lodestone has them yet.
 */
export async function setEventPeople(
	ctx: Ctx,
	actor: Actor,
	rawId: string,
	input: { readonly people: readonly EventPersonRow[] }
): Promise<{ readonly people: readonly EventPersonRow[]; readonly synced: boolean }> {
	const eventId = await ownEventId(ctx, actor, rawId);
	const unique = new Map<string, EventPersonRow>();
	for (const person of input.people) {
		const contactId = person.contactId.trim();
		if (contactId) unique.set(contactId, { contactId, name: person.name.trim() || contactId });
	}
	if (unique.size > MAX_PEOPLE_PER_EVENT) throw invalid(LODESTONE_COPY.tooManyPeople);
	if (!(await findLodestoneLink(ctx.db, actor.id))) throw notFound(LODESTONE_COPY.notLinked);
	const people = [...unique.values()];
	await replaceEventPeople(ctx.db, { eventId, userId: actor.id, people });
	return { people, synced: await syncQuietly(ctx, actor) };
}

/** Run the sync and say whether it finished; a Lodestone that is down never fails the caller. */
export async function syncQuietly(ctx: Ctx, actor: Actor): Promise<boolean> {
	try {
		const report = await syncLodestone(ctx, actor);
		return report.errors.length === 0;
	} catch (error) {
		ctx.log.error('lodestone_quiet_sync_failed', {
			message: error instanceof Error ? error.message : String(error)
		});
		return false;
	}
}

/**
 * After an Event is edited or deleted: when Lodestone holds a date for it (or
 * could), sync now so the edit or delete follows. Does nothing, and costs one
 * query, for a person with no Lodestone link or no people tagged.
 */
export async function syncPeopleIfAny(ctx: Ctx, actor: Actor): Promise<void> {
	if (!(await findLodestoneLink(ctx.db, actor.id))) return;
	if (!(await hasPeopleSyncWork(ctx.db, actor.id))) return;
	await syncQuietly(ctx, actor);
}

// --- documents on a person ------------------------------------------------------

function documentsPath(contactId: string): string {
	return `/contacts/${encodeURIComponent(contactId)}/documents`;
}

/** 404 on the documents route is an old Lodestone (or an unknown person); say both. */
function documentsMissing(): never {
	throw invalid(`${LODESTONE_COPY.personNotFound} ${LODESTONE_COPY.needsNewerLodestone}`);
}

export async function listPersonDocuments(
	ctx: Ctx,
	actor: Actor,
	contactId: string
): Promise<{ readonly documents: readonly PersonDocumentWire[] }> {
	const client = await openClient(ctx, actor);
	try {
		const answer = await client.send('GET', documentsPath(contactId));
		if (answer.status === 404 || answer.status === 405) documentsMissing();
		if (answer.status === 403) throw new LodestoneError('needsReadScope');
		const parsed = answer.status < 300 ? readJson(answer.body, DocumentsPage) : null;
		if (parsed === null) throw new LodestoneError('notLodestone');
		return {
			documents: parsed.map((doc) => ({ id: doc.id, title: doc.title || doc.url, url: doc.url }))
		};
	} catch (error) {
		return refused(error);
	}
}

export function cleanDocumentUrl(raw: string): string | null {
	try {
		const url = new URL(raw.trim());
		return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
	} catch {
		return null;
	}
}

export async function addPersonDocument(
	ctx: Ctx,
	actor: Actor,
	contactId: string,
	input: { readonly title: string; readonly url: string }
): Promise<{ readonly documents: readonly PersonDocumentWire[] }> {
	const url = cleanDocumentUrl(input.url);
	if (!url) throw invalid(LODESTONE_COPY.badDocumentUrl);
	const client = await openClient(ctx, actor);
	try {
		const answer = await client.send('POST', documentsPath(contactId), {
			title: input.title.trim().slice(0, 200) || url,
			url,
			source: 'familyplanz'
		});
		if (answer.status === 404 || answer.status === 405) documentsMissing();
		if (answer.status === 403) throw invalid(LODESTONE_COPY.peopleNeedsWrite);
		if (answer.status >= 300) throw new LodestoneError('notLodestone');
	} catch (error) {
		return refused(error);
	}
	return await listPersonDocuments(ctx, actor, contactId);
}

export async function removePersonDocument(
	ctx: Ctx,
	actor: Actor,
	contactId: string,
	documentId: string
): Promise<{ readonly documents: readonly PersonDocumentWire[] }> {
	const client = await openClient(ctx, actor);
	try {
		const answer = await client.send(
			'DELETE',
			`${documentsPath(contactId)}/${encodeURIComponent(documentId)}`
		);
		if (answer.status === 403) throw invalid(LODESTONE_COPY.peopleNeedsWrite);
		if (answer.status >= 300 && answer.status !== 404) throw new LodestoneError('notLodestone');
	} catch (error) {
		return refused(error);
	}
	return await listPersonDocuments(ctx, actor, contactId);
}
