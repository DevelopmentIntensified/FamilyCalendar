/** Task lists (029): GET the caller's lists, POST a new one. */
import { createTaskListEndpoint, listTaskListsEndpoint } from '$lib/domains/tasks/index.server';

export const GET = listTaskListsEndpoint.handler;
export const POST = createTaskListEndpoint.handler;
