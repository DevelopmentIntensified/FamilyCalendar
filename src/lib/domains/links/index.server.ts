/**
 * links — public server interface: the services, the `/api/links` handlers and
 * the adapter for groceries' `groceryLinks` port. Rank 11: it calls `family`,
 * `calendar`, `tasks` and `groceries` through their entries; the port type is
 * declared by groceries (rank 10) and wired in `src/lib/app/ports.server.ts`.
 *
 * Doc: ./README.md#public-interface
 */
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { completeTasksOfCheckedItem, moveFollowingTasks } from './links.service.server';

export {
	addLink,
	completeTasksOfCheckedItem,
	listLinks,
	moveFollowingTasks,
	removeLink,
	setLinkFollowsDate
} from './links.service.server';
export {
	createLinkEndpoint,
	deleteLinkEndpoint,
	listLinksEndpoint,
	patchLinkEndpoint
} from './links.http.server';

/** A checked shopping item completes the Tasks whose linked shopping is all done. */
export const groceryLinksPort = {
	afterItemChecked: async (ctx: Ctx, actor: Actor, itemId: string): Promise<void> => {
		await completeTasksOfCheckedItem(ctx, actor, itemId);
	}
};

/** An Event's start moved: the Tasks that follow it move their due date. */
export const eventLinksPort = {
	afterEventStartChanged: async (ctx: Ctx, eventId: string, startIso: string): Promise<void> => {
		await moveFollowingTasks(ctx, eventId, startIso);
	}
};
