/** GET/POST /api/tasks/[id]/links — document links on a task (migration 031). */
import { addTaskLinkEndpoint, listTaskLinksEndpoint } from '$lib/domains/tasks/index.server';

export const GET = listTaskLinksEndpoint.handler;
export const POST = addTaskLinkEndpoint.handler;
