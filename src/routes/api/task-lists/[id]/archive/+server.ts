/** Complete and archive a list and its Tasks. */
import { archiveTaskListEndpoint } from '$lib/domains/tasks/index.server';

export const POST = archiveTaskListEndpoint.handler;
