/** One task list: PATCH edits it (a new due date is written onto its Tasks), DELETE frees its Tasks. */
import { deleteTaskListEndpoint, updateTaskListEndpoint } from '$lib/domains/tasks/index.server';

export const PATCH = updateTaskListEndpoint.handler;
export const DELETE = deleteTaskListEndpoint.handler;
