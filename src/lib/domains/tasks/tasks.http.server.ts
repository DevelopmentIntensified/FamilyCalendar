/**
 * tasks http: the `/api` read/create handlers — `GET|POST /api/tasks`,
 * `GET /api/tasks/sections`, `DELETE /api/tasks/completed`, the
 * `/api/task-categories` CRUD and `GET /api/stats`.
 *
 * The stem is frozen by `tasks.http.db.test.ts` (R13), which imports the route
 * files and pins status + body of every one of them. Reproduces the legacy wire
 * exactly — auth mode, statuses, bodies, error copy — with no SQL and no rules:
 * the services own both.
 *
 * Two legacy body quirks are kept on purpose, each pinned by that golden:
 * - the category routes read `request.json().catch(() => null)`, so a malformed
 *   body answers `name is required` (lenient body mode), never the kernel's
 *   `Invalid JSON`;
 * - `POST /api/tasks` answers `Title is required` for a non-object body, which
 *   is what legacy's `body.title` read produced.
 *
 * Doc: ./README.md#public-interface
 */
import { created, endpoint, ok } from '$lib/kernel/http/endpoint.server';
import { pageLoad } from '$lib/kernel/http/pageHandlers.server';
import { getPhoneFocusOverlay } from './tasks.focus.service.server';
import type { TaskPhoneFocus } from './tasks.focus.rules';
import { listFamilyRoster, resolveMembershipFamilyId } from '$lib/domains/family/index.server';
import { getTimeZone } from '$lib/domains/identity/index.server';
import {
	addTaskCategory,
	listTaskCategories,
	removeTaskCategory,
	renameTaskCategory
} from './tasks.categories.service.server';
import {
	TaskCategoryNameBody,
	TaskCreateBody,
	TaskListCreateBody,
	TaskListDoneBody,
	TaskListPatchBody,
	TaskListQuery,
	TaskRouteParams
} from './tasks.contract';
import {
	archiveTaskList,
	createTaskList,
	listTaskLists,
	removeTaskList,
	requireList,
	setTaskListDone,
	updateTaskList
} from './tasks.lists.service.server';
import {
	clearCompletedTasks,
	createTask,
	listTasks,
	listTaskSections
} from './tasks.items.service.server';
import { getStatsPage, listRecurringCompletions } from './tasks.stats.service.server';

// --- Tasks --------------------------------------------------------------------

/**
 * `GET /api/tasks`: the caller's list, or the parent Event's rows for
 * `?eventId=`, both on the ONE list shape (Q-055). `listTasks` owns the pin,
 * tags, attribution, the private read rule and the phone overlay; an unknown
 * Event is `200 {tasks:[]}`, an unreadable one `403 No access to this event`.
 */
export const listTasksEndpoint = endpoint({
	auth: 'user',
	query: TaskListQuery,
	handle: async ({ ctx, actor, query }) =>
		ok({ tasks: await listTasks(ctx, actor, { eventId: query.eventId ?? null }) })
});

/** `POST /api/tasks`: 201 `{success, task}`, or the route's own 500 copy. */
export const createTaskEndpoint = endpoint({
	auth: 'user',
	body: TaskCreateBody,
	// Legacy read properties off the parsed body, so a non-object body was
	// `Title is required`; this mode hands the schema that same answer.
	bodyMode: 'lenient',
	failMessage: 'Failed to create task',
	handle: async ({ ctx, actor, body }) => {
		// A list the caller does not own refuses BEFORE the Task is made.
		if (body.listId) await requireList(ctx, actor, body.listId);
		const task = await createTask(ctx, actor, body);
		if (body.listId) {
			await updateTaskList(ctx, actor, { listId: body.listId, patch: { addTaskIds: [task.id] } });
		}
		return created({ success: true, task });
	}
});

/** The caller's phone overlay, or none plus a load warning: it never fails the read. */
async function phoneFocusOrNone(
	ctx: Parameters<typeof getPhoneFocusOverlay>[0],
	actor: Parameters<typeof getPhoneFocusOverlay>[1],
	warnings: string[]
): Promise<Map<string, TaskPhoneFocus>> {
	try {
		return await getPhoneFocusOverlay(ctx, actor);
	} catch (error: unknown) {
		ctx.log.warn('tasks_focus_overlay_failed', {
			message: error instanceof Error ? error.message : String(error)
		});
		warnings.push('focus sessions');
		return new Map<string, TaskPhoneFocus>();
	}
}

/**
 * `GET /api/tasks/sections`: the three queues plus the labels of failed legs.
 * `myTasks` carries the caller's phone overlay (`phoneFocusMinutes`,
 * `phoneFocusStartedAt`, as `GET /api/tasks` does): the Android Tasks tab
 * reads this shape, and without it phone focus minutes vanished on refresh and
 * a session started elsewhere could not be seen or stopped.
 */
export const taskSectionsEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => {
		const focusWarnings: string[] = [];
		const [sections, focus] = await Promise.all([
			listTaskSections(ctx, actor),
			phoneFocusOrNone(ctx, actor, focusWarnings)
		]);
		return ok({
			...sections,
			myTasks: sections.myTasks.map((row) => {
				const own = focus.get(row.id);
				return {
					...row,
					phoneFocusMinutes: own?.phoneFocusMinutes ?? 0,
					phoneFocusStartedAt: own?.phoneFocusStartedAt?.toISOString() ?? null
				};
			}),
			warnings: [...sections.warnings, ...focusWarnings]
		});
	}
});

/** `DELETE /api/tasks/completed`: archives the caller's own completed rows. */
export const clearCompletedTasksEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => {
		await clearCompletedTasks(ctx, actor);
		return ok({ success: true });
	}
});

// --- Task categories ----------------------------------------------------------

/** `GET /api/task-categories`: name-sorted case-insensitively, ISO stamps. */
export const listTaskCategoriesEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok({ categories: await listTaskCategories(ctx, actor) })
});

/** `POST /api/task-categories {name}`: idempotent, keeps the list's spelling. */
export const createTaskCategoryEndpoint = endpoint({
	auth: 'user',
	body: TaskCategoryNameBody,
	bodyMode: 'lenient',
	handle: async ({ ctx, actor, body }) =>
		ok({ category: await addTaskCategory(ctx, actor, { name: body.name }) })
});

/** `PATCH /api/task-categories/[id] {name}`: 409 on a clash, 404 on a foreign id. */
export const renameTaskCategoryEndpoint = endpoint({
	auth: 'user',
	params: TaskRouteParams,
	body: TaskCategoryNameBody,
	bodyMode: 'lenient',
	handle: async ({ ctx, actor, body, params }) =>
		ok({
			category: await renameTaskCategory(ctx, actor, {
				categoryId: params.id,
				name: body.name
			})
		})
});

/** `DELETE /api/task-categories/[id]`: deletes and clears the caller's Tasks. */
export const deleteTaskCategoryEndpoint = endpoint({
	auth: 'user',
	params: TaskRouteParams,
	handle: async ({ ctx, actor, params }) => {
		await removeTaskCategory(ctx, actor, { categoryId: params.id });
		return ok({ success: true });
	}
});

// --- Stats --------------------------------------------------------------------

/** `GET /api/stats`: the counting path, streak, instants, today and the roster. */
export const taskStatsEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok(await getStatsPage(ctx, actor))
});

/**
 * `GET /calendar/stats`'s load: the `/api/stats` body verbatim — the page twin
 * this module owns, so the page and the phone cannot read two different counts.
 */
export const statsPageLoad = pageLoad({
	auth: 'user',
	handle: async ({ ctx, actor }) => await getStatsPage(ctx, actor)
});

// --- Page ----------------------------------------------------------------

/** The Done chip's window: the same seven days as "N completed this week". */
const RECENT_COMPLETIONS_MS = 7 * 86_400_000;

/**
 * `GET /calendar/tasks`'s load: the three queues, the viewer's categories, the
 * family roster, the stored zone the quick-add resolves dates in, and the
 * last seven days' recurring check-offs (the Done chip's recurring half; a
 * failed read degrades to none plus a load warning, never a 500). The group
 * layout still supplies `user`, `familyId` and the roster for other pages; this
 * page reads them here so its data comes from the module's own services.
 */
export const tasksPageLoad = pageLoad({
	auth: 'user',
	handle: async ({ ctx, actor }) => {
		const familyId = await resolveMembershipFamilyId(ctx, actor.id);
		const now = ctx.clock.now();
		const loadWarnings: string[] = [];
		const [sections, categories, roster, timeZone, recentCompletions, focus] = await Promise.all([
			listTaskSections(ctx, actor),
			listTaskCategories(ctx, actor),
			listFamilyRoster(ctx, actor, familyId),
			getTimeZone(ctx, actor.id),
			listRecurringCompletions(ctx, actor, {
				startIso: new Date(now.getTime() - RECENT_COMPLETIONS_MS).toISOString(),
				endIso: now.toISOString()
			}).catch((error: unknown) => {
				ctx.log.warn('tasks_recent_completions_failed', {
					message: error instanceof Error ? error.message : String(error)
				});
				loadWarnings.push('recent check-offs');
				return [];
			}),
			// #347: the caller's own focus sessions, so the web can show and stop them.
			getPhoneFocusOverlay(ctx, actor).catch((error: unknown) => {
				ctx.log.warn('tasks_focus_overlay_failed', {
					message: error instanceof Error ? error.message : String(error)
				});
				loadWarnings.push('focus sessions');
				return new Map<string, TaskPhoneFocus>();
			})
		]);
		const taskLists = {
			...sections,
			myTasks: sections.myTasks.map((row) => {
				const own = focus.get(row.id);
				return {
					...row,
					phoneFocusMinutes: own?.phoneFocusMinutes ?? 0,
					phoneFocusStartedAt: own?.phoneFocusStartedAt?.toISOString() ?? null,
					phoneFocusSessionId: own?.phoneFocusSessionId ?? null
				};
			})
		};
		return {
			user: { id: actor.id },
			userSettings: { timeZone: timeZone ?? 'UTC' },
			familyId,
			familyMembers: roster.members.map((member) => ({
				userId: member.userId,
				firstName: member.firstName ?? '',
				lastName: member.lastName ?? ''
			})),
			taskCategories: categories.map(({ id, name }) => ({ id, name })),
			taskLists,
			recentCompletions,
			loadWarnings
		};
	}
});

// --- Task lists (029) ---------------------------------------------------------

/** `GET /api/task-lists`: the caller's lists with their Tasks' ids and done/total counts. */
export const listTaskListsEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok({ lists: await listTaskLists(ctx, actor) })
});

/** `POST /api/task-lists {title, dueDate?, displayMode?, taskIds?}`. */
export const createTaskListEndpoint = endpoint({
	auth: 'user',
	body: TaskListCreateBody,
	handle: async ({ ctx, actor, body }) => created({ list: await createTaskList(ctx, actor, body) })
});

/** `PATCH /api/task-lists/[id]`: title, dueDate (cascades onto the Tasks), displayMode, add/remove Tasks. */
export const updateTaskListEndpoint = endpoint({
	auth: 'user',
	params: TaskRouteParams,
	body: TaskListPatchBody,
	handle: async ({ ctx, actor, body, params }) =>
		ok({ list: await updateTaskList(ctx, actor, { listId: params.id, patch: body }) })
});

/** `DELETE /api/task-lists/[id]`: frees its Tasks. */
export const deleteTaskListEndpoint = endpoint({
	auth: 'user',
	params: TaskRouteParams,
	handle: async ({ ctx, actor, params }) => {
		await removeTaskList(ctx, actor, { listId: params.id });
		return ok({ success: true });
	}
});

/** `POST /api/task-lists/[id]/done {done}`: check or uncheck every Task in the list. */
export const setTaskListDoneEndpoint = endpoint({
	auth: 'user',
	params: TaskRouteParams,
	body: TaskListDoneBody,
	handle: async ({ ctx, actor, body, params }) =>
		ok({ list: await setTaskListDone(ctx, actor, { listId: params.id, done: body.done }) })
});

/** `POST /api/task-lists/[id]/archive`: complete and archive the list and its Tasks. */
export const archiveTaskListEndpoint = endpoint({
	auth: 'user',
	params: TaskRouteParams,
	handle: async ({ ctx, actor, params }) =>
		ok(await archiveTaskList(ctx, actor, { listId: params.id }))
});
