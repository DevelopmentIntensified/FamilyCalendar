/**
 * links services: add, read and remove the links of a Task.
 *
 * Each end is resolved through its OWNING module (tasks, calendar, groceries;
 * bills is read in the repo): an end the actor cannot see is not there, so a
 * link never reveals a private Task, another family's Event or a stranger's
 * item. Writing a link needs the right to mutate its Task end. Deleting either
 * side removes the link row in the database (migration 030's triggers); this
 * module never deletes an item.
 *
 * Doc: ./README.md#public-interface
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { AppError, conflict, forbidden, invalid, notFound } from '$lib/kernel/errors/appError';
import type { EntityLinkRow } from '$lib/kernel/db/tables.server';
import { getEventForViewer } from '$lib/domains/calendar/index.server';
import { familyIdForActor } from '$lib/domains/family/index.server';
import { listReadableGroceryItems } from '$lib/domains/groceries/index.server';
import {
	getMutableTask,
	listReadableTasks,
	moveTaskDueDate,
	toggleTaskCompletion
} from '$lib/domains/tasks/index.server';
import {
	LINK_FOLLOW_NEEDS_EVENT,
	LINK_NEEDS_TASK,
	LINK_NOT_FOUND,
	LINK_SAME_ENTITY,
	LINK_TASK_FORBIDDEN,
	LINK_TOO_MANY,
	LINK_TWO_TASKS,
	type LinkEndWire,
	type LinkWire
} from './links.contract';
import {
	MAX_LINKS_PER_ENTITY,
	canonicalPair,
	otherEnd,
	pairRefusal,
	refKey,
	taskEnd,
	type LinkPair,
	type LinkRef
} from './links.rules';
import {
	countLinksFor,
	deleteLinkById,
	findBillsByIds,
	findLinkById,
	findLinkByPair,
	insertLink,
	listFollowingLinksOfEvent,
	listLinkRowsFor,
	setLinkFollowDate
} from './links.repo.server';

const REFUSAL_COPY = {
	same_entity: LINK_SAME_ENTITY,
	needs_task: LINK_NEEDS_TASK,
	two_tasks: LINK_TWO_TASKS
} as const;

function pairOf(row: EntityLinkRow): LinkPair {
	return {
		a: { kind: row.aKind as LinkRef['kind'], id: row.aId },
		b: { kind: row.bKind as LinkRef['kind'], id: row.bId }
	};
}

/** Resolve ends the actor may see; an end that is missing or hidden is absent from the map. */
async function resolveEnds(
	ctx: Ctx,
	actor: Actor,
	refs: readonly LinkRef[]
): Promise<Map<string, LinkEndWire>> {
	const out = new Map<string, LinkEndWire>();
	const idsOf = (kind: LinkRef['kind']) => refs.filter((r) => r.kind === kind).map((r) => r.id);

	const taskIds = idsOf('task');
	if (taskIds.length > 0) {
		for (const task of await listReadableTasks(ctx, actor, taskIds)) {
			out.set(refKey({ kind: 'task', id: task.id }), {
				kind: 'task',
				id: task.id,
				title: task.title,
				at: task.dueDate,
				done: task.completedAt !== null,
				amountCents: null
			});
		}
	}

	for (const id of idsOf('event')) {
		try {
			const { event } = await getEventForViewer(ctx, actor, id);
			out.set(refKey({ kind: 'event', id }), {
				kind: 'event',
				id,
				title: event.title,
				at: event.start.toISOString(),
				done: false,
				amountCents: null
			});
		} catch (error) {
			if (
				!(error instanceof AppError && (error.code === 'notFound' || error.code === 'forbidden'))
			) {
				throw error;
			}
		}
	}

	const groceryIds = idsOf('grocery_item');
	if (groceryIds.length > 0) {
		for (const item of await listReadableGroceryItems(ctx, actor, groceryIds)) {
			out.set(refKey({ kind: 'grocery_item', id: item.id }), {
				kind: 'grocery_item',
				id: item.id,
				title: item.name,
				at: null,
				done: item.checkedAt !== null,
				amountCents: null
			});
		}
	}

	const billIds = idsOf('bill');
	if (billIds.length > 0) {
		const familyId = await familyIdForActor(ctx, actor);
		for (const bill of await findBillsByIds(ctx.db, billIds, { userId: actor.id, familyId })) {
			out.set(refKey({ kind: 'bill', id: bill.id }), {
				kind: 'bill',
				id: bill.id,
				title: bill.title,
				at: bill.dueDate,
				done: bill.paidAt !== null,
				amountCents: bill.amountCents
			});
		}
	}
	return out;
}

/** One visible end, or the 404 / 403 the kind's owner would give. */
async function requireEnd(ctx: Ctx, actor: Actor, ref: LinkRef): Promise<LinkEndWire> {
	const end = (await resolveEnds(ctx, actor, [ref])).get(refKey(ref));
	if (end) return end;
	throw notFound(
		`${ref.kind === 'grocery_item' ? 'Shopping item' : capitalize(ref.kind)} not found`
	);
}

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The links of one item, each as the OTHER end; ends the actor cannot see are left out. */
export async function listLinks(ctx: Ctx, actor: Actor, self: LinkRef): Promise<LinkWire[]> {
	await requireEnd(ctx, actor, self);
	const rows = await listLinkRowsFor(ctx.db, self);
	const others = rows.map((row) => otherEnd(pairOf(row), self));
	const ends = await resolveEnds(ctx, actor, others);
	const links: LinkWire[] = [];
	rows.forEach((row, index) => {
		const other = ends.get(refKey(others[index]));
		if (other) links.push({ id: row.id, other, followDate: row.followDate });
	});
	return links;
}

/**
 * Link two items. Idempotent: an existing pair answers with its row and
 * `created: false`. Needs a Task on one side that the actor may mutate, and a
 * visible item on the other.
 */
export async function addLink(
	ctx: Ctx,
	actor: Actor,
	input: { readonly x: LinkRef; readonly y: LinkRef }
): Promise<{ readonly link: LinkWire; readonly created: boolean; readonly self: LinkRef }> {
	const refusal = pairRefusal(input.x, input.y);
	if (refusal) throw invalid(REFUSAL_COPY[refusal]);
	const pair = canonicalPair(input.x, input.y);
	const task = taskEnd(pair) as LinkRef;
	const other = otherEnd(pair, task);

	if (!(await getMutableTask(ctx, actor, { taskId: task.id }))) {
		throw forbidden(LINK_TASK_FORBIDDEN);
	}
	const otherWire = await requireEnd(ctx, actor, other);

	const existing = await findLinkByPair(ctx.db, pair);
	if (existing)
		return {
			link: { id: existing.id, other: otherWire, followDate: existing.followDate },
			created: false,
			self: task
		};

	if (
		(await countLinksFor(ctx.db, task)) >= MAX_LINKS_PER_ENTITY ||
		(await countLinksFor(ctx.db, other)) >= MAX_LINKS_PER_ENTITY
	) {
		throw conflict(LINK_TOO_MANY);
	}
	const row = await insertLink(ctx.db, { pair, createdBy: actor.id });
	const stored = row ?? (await findLinkByPair(ctx.db, pair));
	if (!stored) throw conflict(LINK_TOO_MANY);
	return {
		link: { id: stored.id, other: otherWire, followDate: stored.followDate },
		created: row !== null,
		self: task
	};
}

/** Remove a link the actor made, or whose Task end they may mutate. */
export async function removeLink(
	ctx: Ctx,
	actor: Actor,
	input: { readonly linkId: string }
): Promise<void> {
	const row = await findLinkById(ctx.db, input.linkId);
	if (!row) throw notFound(LINK_NOT_FOUND);
	const task = taskEnd(pairOf(row));
	const mayMutate = task ? (await getMutableTask(ctx, actor, { taskId: task.id })) !== null : false;
	if (row.createdBy !== actor.id && !mayMutate) throw notFound(LINK_NOT_FOUND);
	await deleteLinkById(ctx.db, row.id);
}

/**
 * A shopping item was just checked off: every OPEN, non-recurring Task linked to
 * it whose linked shopping items are ALL checked is completed (as the actor, who
 * must be allowed to mutate it). Un-checking never reopens a Task. Returns the
 * ids it completed.
 */
export async function completeTasksOfCheckedItem(
	ctx: Ctx,
	actor: Actor,
	itemId: string
): Promise<string[]> {
	const item: LinkRef = { kind: 'grocery_item', id: itemId };
	const taskIds = (await listLinkRowsFor(ctx.db, item)).map((row) => otherEnd(pairOf(row), item));
	const done: string[] = [];
	for (const task of taskIds) {
		if (task.kind !== 'task') continue;
		const mutable = await getMutableTask(ctx, actor, { taskId: task.id });
		if (!mutable || mutable.completedAt || mutable.recurrenceFrequency) continue;
		const itemRefs = (await listLinkRowsFor(ctx.db, task))
			.map((row) => otherEnd(pairOf(row), task))
			.filter((ref) => ref.kind === 'grocery_item');
		const ends = await resolveEnds(ctx, actor, itemRefs);
		if (itemRefs.length === 0 || !itemRefs.every((ref) => ends.get(refKey(ref))?.done)) continue;
		await toggleTaskCompletion(ctx, actor, { taskId: task.id });
		done.push(task.id);
	}
	return done;
}

/**
 * Make a Task <-> Event link's Task due date follow the Event start (or stop).
 * Turning it on writes the Event's start onto the Task now. The actor must be
 * able to mutate the Task; completed, recurring and listed Tasks keep their date.
 */
export async function setLinkFollowsDate(
	ctx: Ctx,
	actor: Actor,
	input: { readonly linkId: string; readonly followDate: boolean }
): Promise<LinkWire> {
	const row = await findLinkById(ctx.db, input.linkId);
	if (!row) throw notFound(LINK_NOT_FOUND);
	const pair = pairOf(row);
	const task = taskEnd(pair);
	const event = [pair.a, pair.b].find((ref) => ref.kind === 'event');
	if (!task || !event) throw invalid(LINK_FOLLOW_NEEDS_EVENT);
	if (!(await getMutableTask(ctx, actor, { taskId: task.id }))) throw notFound(LINK_NOT_FOUND);
	const eventWire = await requireEnd(ctx, actor, event);
	await setLinkFollowDate(ctx.db, row.id, input.followDate);
	if (input.followDate && eventWire.at) await moveTaskDueDate(ctx, task.id, eventWire.at);
	return {
		id: row.id,
		other: await requireEnd(ctx, actor, task),
		followDate: input.followDate
	};
}

/** An Event's start moved: every Task following it gets the new due date. Returns the Task ids written. */
export async function moveFollowingTasks(
	ctx: Ctx,
	eventId: string,
	startIso: string
): Promise<string[]> {
	const moved: string[] = [];
	for (const row of await listFollowingLinksOfEvent(ctx.db, eventId)) {
		const task = taskEnd(pairOf(row));
		if (task && (await moveTaskDueDate(ctx, task.id, startIso))) moved.push(task.id);
	}
	return moved;
}
