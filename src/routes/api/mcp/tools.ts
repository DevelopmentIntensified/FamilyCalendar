import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { DateTime } from 'luxon';
import {
	callRoute,
	type JsonBody,
	type RouteCall,
	type RouteHandler,
	type RouteResult
} from '$lib/server/mcp/routeBridge';
import { getMutableTask, TASK_FREQUENCIES, TASK_VISIBILITIES } from '$lib/server/db/actions/tasks';
import { TASK_PRIORITIES } from '$lib/server/db/actions/taskPriority';
import { getEvent } from '$lib/server/db/actions/events';
import { resolveOccurrenceId } from '$lib/server/utils/eventIds';
import { MAX_RANGE_DAYS } from '$lib/server/services/eventRange';
import * as tasksRoute from '../tasks/+server';
import * as taskRoute from '../tasks/[id]/+server';
import * as eventsRoute from '../events/+server';
import * as eventRoute from '../events/[id]/+server';
import * as calendarsRoute from '../calendars/+server';
import * as groceriesRoute from '../groceries/+server';
import * as groceryRoute from '../groceries/[id]/+server';
import * as mealsRoute from '../meals/+server';
import * as dashboardRoute from '../dashboard/+server';

/**
 * FamilyPlanz MCP tools (docs/guides/mcp.md). Every tool is a thin adapter over the
 * matching /api/* REST handler, run in-process as the token owner through
 * callRoute — same validation, same permission checks, same side effects
 * (notifications, family mirroring, phone nudges). Zod here only shapes the
 * input for the model; the handler stays the authority.
 */

export type McpContext = {
	user: NonNullable<App.Locals['user']>;
	origin: string;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (what: string) => z.string().regex(DAY, 'Use YYYY-MM-DD').describe(what);
const isoDateTime = (what: string) =>
	z
		.string()
		.refine((v) => DateTime.fromISO(v).isValid, 'Use an ISO 8601 date or date-time')
		.describe(what);
const id = (what: string) => z.string().min(1).max(200).describe(what);
const groceryScope = z
	.enum(['mine', 'family'])
	.describe("'mine' = your personal list, 'family' = the shared family list");

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

/** The house REST error body: `{ error: string }`. */
const restError = z.object({ error: z.string() });

function toResult(out: RouteResult): CallToolResult {
	if (out.status >= 400) {
		const parsed = restError.safeParse(out.body);
		const message = parsed.success ? parsed.data.error : `Request failed (${out.status})`;
		return { isError: true, content: [{ type: 'text', text: `${out.status}: ${message}` }] };
	}
	return { content: [{ type: 'text', text: JSON.stringify(out.body) }] };
}

function fail(message: string): CallToolResult {
	return { isError: true, content: [{ type: 'text', text: message }] };
}

const taskFields = {
	notes: z.string().max(5000).nullable().optional().describe('Free-text notes'),
	dueDate: isoDateTime('Due date (YYYY-MM-DD) or date-time; null clears it').nullable().optional(),
	priority: z.enum(TASK_PRIORITIES).optional(),
	visibility: z
		.enum(TASK_VISIBILITIES)
		.optional()
		.describe('Who can see the task (only the owner may change it)'),
	assignedTo: z
		.string()
		.nullable()
		.optional()
		.describe('User id of a family member to assign (they must accept); null unassigns'),
	recurrenceFrequency: z.enum(TASK_FREQUENCIES).nullable().optional(),
	recurrenceInterval: z.number().int().min(1).max(365).optional().describe('Every N periods'),
	tags: z.array(z.string().max(50)).max(20).optional(),
	category: z.string().max(100).nullable().optional().describe('Category name; null clears')
};

const eventFields = {
	end: isoDateTime('End (ISO 8601)').nullable().optional(),
	allDay: z.boolean().optional(),
	description: z.string().max(10000).nullable().optional(),
	location: z.string().max(500).nullable().optional(),
	calendarId: z
		.string()
		.optional()
		.describe('Target calendar id from list_calendars (default: your personal calendar)'),
	reminderMinutes: z.number().int().min(0).max(40320).nullable().optional(),
	recurrenceFrequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']).nullable().optional(),
	recurrenceInterval: z.number().int().min(1).max(365).optional(),
	recurrenceByDay: z
		.array(z.enum(['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']))
		.optional()
		.describe('Weekdays for weekly recurrence'),
	recurrenceCount: z.number().int().min(1).max(1000).optional(),
	recurrenceUntil: isoDateTime('Last occurrence date').optional()
};

const RECURRENCE_KEYS = [
	'recurrenceFrequency',
	'recurrenceInterval',
	'recurrenceByDay',
	'recurrenceCount',
	'recurrenceUntil'
] as const;

/**
 * PUT /api/events/[id] rewrites the whole recurrence from the body, so a
 * partial edit with no recurrence keys would turn a series into a one-off.
 * Carry the stored rule unless the caller sent one. The PUT still decides
 * access; nothing read here is returned.
 */
async function withStoredRecurrence(eventId: string, body: JsonBody): Promise<JsonBody> {
	if (RECURRENCE_KEYS.some((k) => k in body)) return body;
	const masterId = resolveOccurrenceId(eventId)?.masterId;
	const stored = masterId ? await getEvent(masterId) : undefined;
	if (!stored?.recurrenceFrequency) return body;
	return {
		...body,
		recurrenceFrequency: stored.recurrenceFrequency,
		recurrenceInterval: stored.recurrenceInterval,
		recurrenceByDay: stored.recurrenceByDay,
		recurrenceCount: stored.recurrenceCount,
		recurrenceUntil: stored.recurrenceUntil
	};
}

export function createMcpServer(ctx: McpContext): McpServer {
	const server = new McpServer(
		{ name: 'familyplanz', title: 'FamilyPlanz', version: '1.0.0' },
		{
			instructions:
				'FamilyPlanz family calendar: tasks, events, calendars, groceries, meals and the day dashboard ' +
				'of the signed-in user (scoped to them and their family). Dates are YYYY-MM-DD; times ISO 8601.'
		}
	);
	const run = (handler: RouteHandler, call: Omit<RouteCall, 'user' | 'origin'>) =>
		callRoute(handler, { ...call, user: ctx.user, origin: ctx.origin }).then(toResult);

	// ---- Tasks -------------------------------------------------------------

	server.registerTool(
		'list_tasks',
		{
			title: 'List tasks',
			description:
				"List the user's open and recently completed tasks (own, assigned, and visible family tasks), " +
				'or only the tasks attached to one event when eventId is given.',
			inputSchema: { eventId: id('Only tasks attached to this event').optional() },
			annotations: READ
		},
		({ eventId }) => run(tasksRoute.GET, { path: '/api/tasks', query: { eventId } })
	);

	server.registerTool(
		'create_task',
		{
			title: 'Create task',
			description:
				'Create a task. Defaults: assigned to the caller, public within the family, normal priority, ' +
				"in the caller's family (if any). Assigning someone else sends them a pending request.",
			inputSchema: {
				title: z.string().trim().min(1).max(500).describe('Task title'),
				...taskFields,
				eventId: id('Attach to this event').optional()
			},
			annotations: WRITE
		},
		(args) => run(tasksRoute.POST, { method: 'POST', path: '/api/tasks', body: args })
	);

	server.registerTool(
		'update_task',
		{
			title: 'Update task',
			description:
				'Edit a task. Only the fields you pass change. Owners, live assignees and family members may edit; ' +
				"only the owner may change visibility or reassign. assignmentStatus answers the caller's own " +
				'pending assignment. Use complete_task to check a task off.',
			inputSchema: {
				taskId: id('Task id from list_tasks'),
				title: z.string().trim().min(1).max(500).optional(),
				...taskFields,
				assignmentStatus: z.enum(['accepted', 'declined']).optional()
			},
			annotations: { ...WRITE, idempotentHint: true }
		},
		({ taskId, ...patch }) =>
			run(taskRoute.PUT, {
				method: 'PUT',
				path: ['/api/tasks', taskId],
				params: { id: taskId },
				body: patch
			})
	);

	server.registerTool(
		'complete_task',
		{
			title: 'Complete task',
			description:
				'Mark a task done. For a recurring task this completes the current occurrence and moves it to ' +
				'the next due date. Never un-completes: an already-completed one-off task is left as is.',
			inputSchema: { taskId: id('Task id from list_tasks') },
			annotations: { ...WRITE, idempotentHint: true }
		},
		async ({ taskId }) => {
			const task = await getMutableTask(taskId, ctx.user.id);
			if (!task) return fail('404: Task not found');
			if (!task.recurrenceFrequency && task.completedAt) {
				return {
					content: [{ type: 'text', text: JSON.stringify({ alreadyCompleted: true, task }) }]
				};
			}
			return run(taskRoute.PUT, {
				method: 'PUT',
				path: ['/api/tasks', taskId],
				params: { id: taskId },
				body: { toggleComplete: true }
			});
		}
	);

	// ---- Events & calendars --------------------------------------------------

	server.registerTool(
		'list_events',
		{
			title: 'List events',
			description: `List calendar events from every calendar the user can see between two dates (inclusive, at most ${MAX_RANGE_DAYS} days). Recurring events are expanded into occurrences; an occurrence id looks like "masterId~ISO".`,
			inputSchema: { from: day('First day (YYYY-MM-DD)'), to: day('Last day (YYYY-MM-DD)') },
			annotations: READ
		},
		({ from, to }) => run(eventsRoute.GET, { path: '/api/events', query: { from, to } })
	);

	server.registerTool(
		'create_event',
		{
			title: 'Create event',
			description:
				'Create an event on a calendar the user can write to (default: their personal calendar). ' +
				'All-day events: pass allDay true and a YYYY-MM-DD start.',
			inputSchema: {
				title: z.string().trim().min(1).max(500),
				start: isoDateTime('Start (ISO 8601, include the UTC offset for timed events)'),
				...eventFields
			},
			annotations: WRITE
		},
		(args) => run(eventsRoute.POST, { method: 'POST', path: '/api/events', body: args })
	);

	server.registerTool(
		'update_event',
		{
			title: 'Update event',
			description:
				'Edit an event; only the fields you pass change (a recurring rule is kept unless you send one). ' +
				"scope 'this' edits only the given occurrence of a recurring event (pass the occurrence id from " +
				"list_events); 'all' (default) edits the whole series.",
			inputSchema: {
				eventId: id('Event or occurrence id from list_events'),
				scope: z.enum(['all', 'this']).optional(),
				title: z.string().trim().min(1).max(500).optional(),
				start: isoDateTime('Start (ISO 8601)').optional(),
				...eventFields
			},
			annotations: { ...WRITE, idempotentHint: true }
		},
		async ({ eventId, ...patch }) =>
			run(eventRoute.PUT, {
				method: 'PUT',
				path: ['/api/events', eventId],
				params: { id: eventId },
				body: patch.scope === 'this' ? patch : await withStoredRecurrence(eventId, patch)
			})
	);

	server.registerTool(
		'delete_event',
		{
			title: 'Delete event',
			description:
				"Delete an event. scope 'this' cancels only the given occurrence of a recurring event; " +
				"'all' (default) deletes the whole series. Cannot be undone.",
			inputSchema: {
				eventId: id('Event or occurrence id from list_events'),
				scope: z.enum(['all', 'this']).optional()
			},
			annotations: {
				readOnlyHint: false,
				destructiveHint: true,
				idempotentHint: true,
				openWorldHint: false
			}
		},
		({ eventId, scope }) =>
			run(eventRoute.DELETE, {
				method: 'DELETE',
				path: ['/api/events', eventId],
				params: { id: eventId },
				body: { scope: scope ?? 'all' }
			})
	);

	server.registerTool(
		'list_calendars',
		{
			title: 'List calendars',
			description:
				'List the calendars the user can see (personal first, then family), with ids and colours.',
			inputSchema: {},
			annotations: READ
		},
		() => run(calendarsRoute.GET, { path: '/api/calendars' })
	);

	// ---- Groceries & meals ----------------------------------------------------

	server.registerTool(
		'list_groceries',
		{
			title: 'List groceries',
			description: 'List open (unchecked) grocery items on the personal or family list.',
			inputSchema: { scope: groceryScope },
			annotations: READ
		},
		({ scope }) => run(groceriesRoute.GET, { path: '/api/groceries', query: { scope } })
	);

	server.registerTool(
		'add_grocery',
		{
			title: 'Add grocery',
			description:
				'Add an item to a grocery list. input is quick-add text: "milk", "2 milk" or "eggs 12" ' +
				'(a leading or trailing number is the quantity).',
			inputSchema: {
				scope: groceryScope,
				input: z.string().trim().min(1).max(200),
				stores: z
					.array(z.string().max(100))
					.max(10)
					.optional()
					.describe('Store names to file it under')
			},
			annotations: WRITE
		},
		(args) => run(groceriesRoute.POST, { method: 'POST', path: '/api/groceries', body: args })
	);

	server.registerTool(
		'toggle_grocery',
		{
			title: 'Check / uncheck grocery',
			description: 'Check off (checked: true) or restore (checked: false) a grocery item.',
			inputSchema: {
				itemId: id('Item id from list_groceries'),
				scope: groceryScope,
				checked: z.boolean().describe('true = bought / checked off')
			},
			annotations: { ...WRITE, idempotentHint: true }
		},
		({ itemId, scope, checked }) =>
			run(groceryRoute.PATCH, {
				method: 'PATCH',
				path: ['/api/groceries', itemId],
				params: { id: itemId },
				body: { scope, op: checked ? 'check' : 'uncheck' }
			})
	);

	server.registerTool(
		'list_meals',
		{
			title: 'List meals',
			description: "List the family's planned meals for one day.",
			inputSchema: { date: day('Day (YYYY-MM-DD)') },
			annotations: READ
		},
		({ date }) => run(mealsRoute.GET, { path: '/api/meals', query: { date } })
	);

	// ---- Day dashboard -----------------------------------------------------------

	server.registerTool(
		'get_today',
		{
			title: 'Get day dashboard',
			description:
				"The user's Day Dashboard: today's (or the given day's) events, due tasks, meals, groceries " +
				'and daily verse, in their time zone.',
			inputSchema: { date: day('Day (YYYY-MM-DD); default today in the user zone').optional() },
			annotations: READ
		},
		({ date }) => run(dashboardRoute.GET, { path: '/api/dashboard', query: { date } })
	);

	return server;
}
