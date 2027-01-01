/**
 * tasks docLinks http: `/api/tasks/[id]/links`, the plain document links on a
 * Task. The links live in calendar's table (migration 031); the Task access
 * check lives here. Readable by who can read the Task and belongs to its
 * family (or owns / is assigned it); writable by who can mutate it; a link
 * is removed by the person who added it or the Task's owner.
 *
 * Doc: ./README.md#document-links
 */
import {
	addDocumentLinkForTarget,
	listDocumentLinksForTarget,
	removeDocumentLinkForTarget
} from '$lib/domains/calendar/index.server';
import { listPersonFamilyIds } from '$lib/domains/family/index.server';
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { forbidden, notFound } from '$lib/kernel/errors/appError';
import { endpoint, ok } from '$lib/kernel/http/endpoint.server';
import { z } from '$lib/kernel/validation/validators';
import { findTask } from './tasks.repo.server';
import { canMutateTask, canReadTask } from './tasks.task.rules';

const Params = z.object({ id: z.string() });
const LinkParams = z.object({ id: z.string(), linkId: z.string() });
const LinkBody = z.object(
	{
		url: z.string().max(2000).optional().default(''),
		title: z.string().max(200).optional().default('')
	},
	{ error: 'Invalid JSON' }
);

const writeLimit = {
	scope: 'task-links',
	limit: 20,
	windowMs: 60_000,
	message: 'Too many tries. Wait a minute.'
} as const;

async function checkedTask(ctx: Ctx, actor: Actor, id: string, write: boolean) {
	const task = await findTask(ctx.db, id);
	if (!task) throw notFound('Task not found');
	const families = await listPersonFamilyIds(ctx, actor.id);
	const member = task.familyId !== null && families.includes(task.familyId);
	const involved = task.userId === actor.id || task.assignedTo === actor.id || member;
	if (!involved || !canReadTask(task, actor.id)) throw forbidden('No access to that task');
	if (write && !canMutateTask(task, actor.id, member)) throw forbidden('No access to that task');
	return task;
}

/** `GET /api/tasks/[id]/links`. */
export const listTaskLinksEndpoint = endpoint({
	auth: 'user',
	params: Params,
	handle: async ({ ctx, actor, params }) => {
		await checkedTask(ctx, actor, params.id, false);
		return ok({ links: await listDocumentLinksForTarget(ctx, 'task', params.id) });
	}
});

/** `POST /api/tasks/[id]/links`. */
export const addTaskLinkEndpoint = endpoint({
	auth: 'user',
	params: Params,
	body: LinkBody,
	rateLimit: writeLimit,
	handle: async ({ ctx, actor, params, body }) => {
		await checkedTask(ctx, actor, params.id, true);
		return ok(await addDocumentLinkForTarget(ctx, actor, { kind: 'task', id: params.id }, body));
	}
});

/** `DELETE /api/tasks/[id]/links/[linkId]`. */
export const removeTaskLinkEndpoint = endpoint({
	auth: 'user',
	params: LinkParams,
	handle: async ({ ctx, actor, params }) => {
		const task = await checkedTask(ctx, actor, params.id, true);
		return ok(
			await removeDocumentLinkForTarget(
				ctx,
				actor,
				{ kind: 'task', id: params.id, ownedByActor: task.userId === actor.id },
				params.linkId
			)
		);
	}
});
