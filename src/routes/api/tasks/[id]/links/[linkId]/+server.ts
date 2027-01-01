/** DELETE /api/tasks/[id]/links/[linkId]. */
import { removeTaskLinkEndpoint } from '$lib/domains/tasks/index.server';

export const DELETE = removeTaskLinkEndpoint.handler;
