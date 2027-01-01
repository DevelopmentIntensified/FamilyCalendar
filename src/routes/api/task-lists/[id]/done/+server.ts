/** Check or uncheck every Task in a list. */
import { setTaskListDoneEndpoint } from '$lib/domains/tasks/index.server';

export const POST = setTaskListDoneEndpoint.handler;
