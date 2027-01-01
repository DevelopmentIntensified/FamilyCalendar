/**
 * calendar lodestone people service: the second half of the Lodestone sync
 * (#366). An Event with Lodestone people tagged is sent to Lodestone as a date
 * (`source: familyplanz`, `externalId: <event id>`); after that an edit on
 * either side, or a delete on either side, follows it. Lodestone's version
 * wins when both sides edited between two syncs.
 *
 * Only links with a fingerprint (`calendar.lodestonePeople.rules.ts`) are
 * edited or deleted through here; a birthday the #361 push made stays as it
 * was. A Lodestone that lacks the events-changes route (`supportsEdits` false)
 * still gets new dates, but nothing is edited or removed on it, and a date is
 * never taken as deleted just because it is missing from a list.
 *
 * Doc: ./README.md#lodestone-people
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import type { EventRow } from '$lib/kernel/db/tables.server';
import type { LodestoneDate, LodestoneLinkRow } from './calendar.birthday.rules';
import {
	LODESTONE_COPY,
	TxResult,
	readJson,
	type LodestoneClient
} from './calendar.lodestoneClient.service.server';
import {
	dateFingerprint,
	decideReconcile,
	lodestoneCreateParams,
	lodestonePatchBody,
	moveToDay,
	type PeopleDateState
} from './calendar.lodestonePeople.rules';
import {
	deleteLodestoneEventLink,
	listLodestoneEventLinks,
	listPeopleByEvents,
	listTaggedEvents,
	replaceEventPeople,
	saveLodestoneEventLink,
	setLodestoneLinkFingerprint,
	type EventPersonRow
} from './calendar.lodestone.repo.server';
import { deleteEventRow, findEvent, updateEventRow } from './calendar.repo.server';

export interface ReconcileInput {
	readonly client: LodestoneClient;
	readonly calendarId: string;
	/** Every date Lodestone listed, unfiltered. */
	readonly dates: readonly LodestoneDate[];
	/** The list reached its end, so a missing date is really missing. */
	readonly datesComplete: boolean;
	readonly supportsEdits: boolean;
	readonly links: readonly LodestoneLinkRow[];
}

export interface ReconcileResult {
	readonly sent: number;
	readonly edited: number;
	readonly removed: number;
	/** An Event here changed or went away, so the calendar needs a nudge. */
	readonly localChanged: boolean;
	readonly errors: readonly string[];
}

/** A removal that would take out more than half the links is taken as a broken list, not a clean-up. */
const MASS_REMOVAL_FLOOR = 5;

function eventDay(event: EventRow): string {
	const time = Date.parse(event.start);
	if (Number.isNaN(time)) return event.start.slice(0, 10);
	return new Date(event.allDay ? time + 12 * 3_600_000 : time).toISOString().slice(0, 10);
}

export function localDateState(
	event: EventRow,
	people: readonly EventPersonRow[]
): PeopleDateState {
	return {
		title: event.title,
		day: eventDay(event),
		yearly: event.recurrenceFrequency === 'yearly' && (event.recurrenceInterval ?? 1) === 1,
		notes: event.description?.trim() ? event.description.trim() : null,
		contactIds: people.map((person) => person.contactId)
	};
}

export function remoteDateState(date: LodestoneDate): PeopleDateState {
	return {
		title: date.title,
		day: date.date.trim().slice(0, 10),
		yearly: date.recurring,
		notes: date.notes?.trim() ? date.notes.trim() : null,
		contactIds: date.contacts.map((person) => person.id)
	};
}

export async function reconcilePeopleEvents(
	ctx: Ctx,
	actor: Actor,
	input: ReconcileInput
): Promise<ReconcileResult> {
	const errors: string[] = [];
	let sent = 0;
	let edited = 0;
	let removed = 0;
	let localChanged = false;
	let failed = 0;
	let writeRefused = false;
	const { client } = input;
	const remoteById = new Map(input.dates.map((date) => [date.id, date]));

	// 1. A date gone from Lodestone takes its Event with it (confirmed by a 404 on the date itself).
	if (input.supportsEdits && input.datesComplete) {
		const missing = input.links.filter(
			(link) =>
				!remoteById.has(link.lodestoneEventId) &&
				(link.direction === 'in' || link.fingerprint != null)
		);
		const cap = Math.max(MASS_REMOVAL_FLOOR, Math.floor(input.links.length / 2));
		if (missing.length > cap) {
			errors.push('Lodestone listed far fewer dates than before, so nothing was removed.');
		} else {
			for (const link of missing) {
				const answer = await client.send(
					'GET',
					`/events/${encodeURIComponent(link.lodestoneEventId)}`
				);
				if (answer.status !== 404) continue;
				if (link.eventId) {
					const gone = await deleteEventRow(ctx.db, link.eventId);
					if (gone > 0) {
						removed++;
						localChanged = true;
					}
				}
				await deleteLodestoneEventLink(ctx.db, actor.id, link.lodestoneEventId);
			}
		}
	}
	const live = await currentLinkIds(ctx, actor);

	// 2. An Event deleted here takes its Lodestone date with it.
	if (input.supportsEdits) {
		for (const link of input.links) {
			if (link.direction !== 'out' || link.fingerprint == null || link.eventId !== null) continue;
			if (!live.has(link.lodestoneEventId)) continue;
			const answer = await client.send(
				'DELETE',
				`/events/${encodeURIComponent(link.lodestoneEventId)}`
			);
			if (answer.status === 403) {
				writeRefused = true;
				errors.push(LODESTONE_COPY.peopleNeedsWrite);
				break;
			}
			if (answer.status === 404 || (answer.status >= 200 && answer.status < 300)) {
				await deleteLodestoneEventLink(ctx.db, actor.id, link.lodestoneEventId);
				if (answer.status !== 404) removed++;
			} else {
				failed++;
			}
		}
	}

	// 3. Linked dates: push a local edit, pull a Lodestone edit.
	const linkedOut = input.links.filter(
		(link) =>
			link.direction === 'out' &&
			link.fingerprint != null &&
			link.eventId !== null &&
			live.has(link.lodestoneEventId)
	);
	const peopleByEvent = await listPeopleByEvents(
		ctx.db,
		linkedOut.map((link) => link.eventId ?? '')
	);
	for (const link of linkedOut) {
		if (writeRefused) break;
		const remote = remoteById.get(link.lodestoneEventId);
		const event = link.eventId ? await findEvent(ctx.db, link.eventId) : null;
		if (!remote || !event || link.fingerprint == null) continue;
		const people = peopleByEvent.get(event.id) ?? [];
		const local = localDateState(event, people);
		const remoteState = remoteDateState(remote);
		const action = decideReconcile({
			base: link.fingerprint,
			local: dateFingerprint(local),
			remote: dateFingerprint(remoteState)
		});
		if (action === 'noop') {
			const agreed = dateFingerprint(local);
			if (agreed !== link.fingerprint) {
				await setLodestoneLinkFingerprint(ctx.db, actor.id, link.lodestoneEventId, agreed);
			}
			continue;
		}
		if (action === 'push') {
			if (!input.supportsEdits) continue;
			const answer = await client.send(
				'PATCH',
				`/events/${encodeURIComponent(link.lodestoneEventId)}`,
				lodestonePatchBody(local)
			);
			if (answer.status === 403) {
				writeRefused = true;
				errors.push(LODESTONE_COPY.peopleNeedsWrite);
				break;
			}
			if (answer.status >= 200 && answer.status < 300) {
				await setLodestoneLinkFingerprint(
					ctx.db,
					actor.id,
					link.lodestoneEventId,
					dateFingerprint(local)
				);
				edited++;
			} else {
				failed++;
			}
			continue;
		}
		await pullIntoEvent(ctx, actor, event, local, remote, remoteState);
		await setLodestoneLinkFingerprint(
			ctx.db,
			actor.id,
			link.lodestoneEventId,
			dateFingerprint(remoteState)
		);
		edited++;
		localChanged = true;
	}

	// 4. Tagged Events Lodestone does not know yet become dates there.
	if (!writeRefused) {
		const linkedEvents = new Set(input.links.map((link) => link.eventId).filter(Boolean));
		const tagged = (await listTaggedEvents(ctx.db, actor.id)).filter(
			(event) => !linkedEvents.has(event.id)
		);
		const taggedPeople = await listPeopleByEvents(
			ctx.db,
			tagged.map((event) => event.id)
		);
		const orphans = new Map(
			input.dates
				.filter((date) => date.source === 'familyplanz' && date.externalId)
				.map((date) => [date.externalId ?? '', date])
		);
		for (const event of tagged) {
			const state = localDateState(event, taggedPeople.get(event.id) ?? []);
			if (state.contactIds.length === 0) continue;
			const orphan = orphans.get(event.id);
			if (orphan) {
				// The date is already there (the link row was lost): take it back, and let the next run reconcile.
				await saveLodestoneEventLink(ctx.db, {
					userId: actor.id,
					lodestoneEventId: orphan.id,
					eventId: event.id,
					direction: 'out',
					fingerprint: dateFingerprint(remoteDateState(orphan))
				});
				continue;
			}
			const answer = await client.send(
				'POST',
				'/tx',
				{
					ops: [
						{
							op: 'create_event',
							params: lodestoneCreateParams({
								eventId: event.id,
								state,
								withSource: input.supportsEdits
							})
						}
					]
				},
				`familyplanz-event-${event.id}`
			);
			if (answer.status === 403) {
				errors.push(LODESTONE_COPY.peopleNeedsWrite);
				break;
			}
			const result = answer.status < 300 ? readJson(answer.body, TxResult) : null;
			const lodestoneId = result?.results[0]?.id;
			if (!lodestoneId) {
				failed++;
				continue;
			}
			await saveLodestoneEventLink(ctx.db, {
				userId: actor.id,
				lodestoneEventId: lodestoneId,
				eventId: event.id,
				direction: 'out',
				fingerprint: dateFingerprint(state)
			});
			sent++;
		}
	}

	if (failed > 0) {
		errors.push(
			`Couldn't sync ${failed} date${failed === 1 ? '' : 's'} with people. They will be tried again next time.`
		);
	}
	return { sent, edited, removed, localChanged, errors };
}

/** The Lodestone ids whose link row still exists after step 1's clean-up. */
async function currentLinkIds(ctx: Ctx, actor: Actor): Promise<Set<string>> {
	const now = await listLodestoneEventLinks(ctx.db, actor.id);
	return new Set(now.map((link) => link.lodestoneEventId));
}

async function pullIntoEvent(
	ctx: Ctx,
	actor: Actor,
	event: EventRow,
	local: PeopleDateState,
	remote: LodestoneDate,
	remoteState: PeopleDateState
): Promise<void> {
	const moved = moveToDay(event, local.day, remoteState.day);
	const recurrence =
		remoteState.yearly !== local.yearly
			? remoteState.yearly
				? { recurrenceFrequency: 'yearly', recurrenceInterval: 1 }
				: { recurrenceFrequency: null, recurrenceInterval: null }
			: {};
	await updateEventRow(ctx.db, event.id, {
		title: remoteState.title.trim() || event.title,
		description: remoteState.notes,
		start: moved.start,
		end: moved.end,
		...recurrence
	});
	await replaceEventPeople(ctx.db, {
		eventId: event.id,
		userId: actor.id,
		people: remote.contacts
			.filter((person) => !person.archived)
			.map((person) => ({ contactId: person.id, name: person.name }))
	});
}
