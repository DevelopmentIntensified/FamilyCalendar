/**
 * tasks readable service: which of a set of Tasks the actor may SEE, for the
 * modules that hold a reference to a Task (links). A Task is visible to its
 * owner, its assignee and, when it belongs to a Family, that Family's members,
 * and never through a private Task the actor is not part of.
 *
 * Doc: ./README.md#public-interface
 */
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import type { Actor } from '$lib/kernel/ctx/actor';
import type { TaskRow } from '$lib/kernel/db/tables.server';
import { resolveMembershipFamilyId } from '$lib/domains/family/index.server';
import { findTasksByIds } from './tasks.repo.server';
import { canReadTask } from './tasks.task.rules';

/** The Tasks among `ids` the actor may read, in no particular order. */
export async function listReadableTasks(
	ctx: Ctx,
	actor: Actor,
	ids: readonly string[]
): Promise<TaskRow[]> {
	const rows = await findTasksByIds(ctx.db, ids);
	if (rows.length === 0) return [];
	const familyId = await resolveMembershipFamilyId(ctx, actor.id);
	return rows.filter(
		(task) =>
			canReadTask(task, actor.id) &&
			(task.userId === actor.id ||
				task.assignedTo === actor.id ||
				(task.familyId !== null && task.familyId === familyId))
	);
}
