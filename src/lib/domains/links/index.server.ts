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
import { completeTasksOfCheckedItem } from './links.service.server';

export { addLink, completeTasksOfCheckedItem, listLinks, removeLink } from './links.service.server';
export { createLinkEndpoint, deleteLinkEndpoint, listLinksEndpoint } from './links.http.server';

/** A checked shopping item completes the Tasks whose linked shopping is all done. */
export const groceryLinksPort = {
	afterItemChecked: async (ctx: Ctx, actor: Actor, itemId: string): Promise<void> => {
		await completeTasksOfCheckedItem(ctx, actor, itemId);
	}
};
