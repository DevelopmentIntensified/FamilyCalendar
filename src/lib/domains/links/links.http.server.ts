/**
 * links http: `GET|POST /api/links` and `DELETE /api/links/[id]`. Auth mode,
 * statuses and bodies only; the service owns the rules.
 *
 * Doc: ./README.md#public-interface
 */
import { created, endpoint, ok } from '$lib/kernel/http/endpoint.server';
import { LinkCreateBody, LinkListQuery, LinkPatchBody, LinkRouteParams } from './links.contract';
import { addLink, listLinks, removeLink, setLinkFollowsDate } from './links.service.server';

/** `GET /api/links?kind=&id=` -> `{links}`: the other end of every link on that item. */
export const listLinksEndpoint = endpoint({
	auth: 'user',
	query: LinkListQuery,
	handle: async ({ ctx, actor, query }) =>
		ok({ links: await listLinks(ctx, actor, { kind: query.kind, id: query.id }) })
});

/** `POST /api/links {aKind,aId,bKind,bId}` -> 201 (or 200 when it already existed) `{link}`. */
export const createLinkEndpoint = endpoint({
	auth: 'user',
	body: LinkCreateBody,
	handle: async ({ ctx, actor, body }) => {
		const result = await addLink(ctx, actor, {
			x: { kind: body.aKind, id: body.aId },
			y: { kind: body.bKind, id: body.bId }
		});
		return result.created ? created({ link: result.link }) : ok({ link: result.link });
	}
});

/** `DELETE /api/links/[id]`. */
export const deleteLinkEndpoint = endpoint({
	auth: 'user',
	params: LinkRouteParams,
	handle: async ({ ctx, actor, params }) => {
		await removeLink(ctx, actor, { linkId: params.id });
		return ok({ success: true });
	}
});

/** `PATCH /api/links/[id] {followDate}` -> `{link}`: the Task's due date follows the Event start. */
export const patchLinkEndpoint = endpoint({
	auth: 'user',
	params: LinkRouteParams,
	body: LinkPatchBody,
	handle: async ({ ctx, actor, params, body }) =>
		ok({
			link: await setLinkFollowsDate(ctx, actor, { linkId: params.id, followDate: body.followDate })
		})
});
