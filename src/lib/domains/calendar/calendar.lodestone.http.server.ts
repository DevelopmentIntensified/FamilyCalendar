/**
 * calendar lodestone http: the four `/api/lodestone` handlers over the
 * two-way Lodestone link (#361). Signed-in people only; the token goes in,
 * never out.
 *
 * Doc: ./README.md#lodestone-link
 */
import { endpoint, ok } from '$lib/kernel/http/endpoint.server';
import { z } from '$lib/kernel/validation/validators';
import {
	getLodestoneLink,
	removeLodestoneLink,
	saveLodestoneLink,
	syncLodestone
} from './calendar.lodestone.service.server';
import {
	addPersonDocument,
	getEventPeople,
	listLodestonePeople,
	listPersonDocuments,
	removePersonDocument,
	setEventPeople
} from './calendar.lodestone.person.service.server';

const LodestoneLinkBody = z.object(
	{
		baseUrl: z.string().max(500).optional().default(''),
		token: z.string().max(500).nullable().optional(),
		calendarId: z.string().max(200).optional().default('')
	},
	{ error: 'Invalid JSON' }
);

/** `GET /api/lodestone`: the link (no token) and the calendars it may write into. */
export const getLodestoneLinkEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok(await getLodestoneLink(ctx, actor))
});

/** `PUT /api/lodestone`: link or relink after trying the token against Lodestone. */
export const saveLodestoneLinkEndpoint = endpoint({
	auth: 'user',
	body: LodestoneLinkBody,
	rateLimit: {
		scope: 'lodestone-link',
		limit: 10,
		windowMs: 60_000,
		message: 'Too many tries. Wait a minute.'
	},
	handle: async ({ ctx, actor, body }) =>
		ok(
			await saveLodestoneLink(ctx, actor, {
				baseUrl: body.baseUrl,
				token: body.token,
				calendarId: body.calendarId
			})
		)
});

/** `DELETE /api/lodestone`: unlink. Events already added stay. */
export const removeLodestoneLinkEndpoint = endpoint({
	auth: 'user',
	handle: async ({ ctx, actor }) => ok(await removeLodestoneLink(ctx, actor))
});

/** `POST /api/lodestone/sync`: one run both ways. */
export const syncLodestoneEndpoint = endpoint({
	auth: 'user',
	rateLimit: {
		scope: 'lodestone-sync',
		limit: 6,
		windowMs: 60_000,
		message: 'Syncing too often. Wait a minute.'
	},
	handle: async ({ ctx, actor }) => ok(await syncLodestone(ctx, actor))
});

// --- people on events and documents on a person (#366) ------------------------

const IdParams = z.object({ id: z.string().min(1).max(200) });
const PersonDocParams = z.object({
	id: z.string().min(1).max(200),
	docId: z.string().min(1).max(200)
});
const EventPeopleBody = z.object(
	{
		people: z
			.array(z.object({ contactId: z.string().min(1).max(200), name: z.string().max(200) }))
			.max(50)
	},
	{ error: 'Invalid JSON' }
);
const PersonDocumentBody = z.object(
	{ title: z.string().max(200).optional().default(''), url: z.string().max(2000) },
	{ error: 'Invalid JSON' }
);

/** `GET /api/lodestone/people`: everyone in Lodestone, for the tag picker. */
export const listLodestonePeopleEndpoint = endpoint({
	auth: 'user',
	rateLimit: { scope: 'lodestone-people', limit: 30, windowMs: 60_000, message: 'Too many tries.' },
	handle: async ({ ctx, actor }) => ok(await listLodestonePeople(ctx, actor))
});

/** `GET /api/lodestone/events/[id]/people`: who is tagged on an Event. */
export const getEventPeopleEndpoint = endpoint({
	auth: 'user',
	params: IdParams,
	handle: async ({ ctx, actor, params }) => ok(await getEventPeople(ctx, actor, params.id))
});

/** `PUT /api/lodestone/events/[id]/people`: replace the tags, then sync. */
export const setEventPeopleEndpoint = endpoint({
	auth: 'user',
	params: IdParams,
	body: EventPeopleBody,
	rateLimit: { scope: 'lodestone-tag', limit: 30, windowMs: 60_000, message: 'Too many tries.' },
	handle: async ({ ctx, actor, params, body }) =>
		ok(await setEventPeople(ctx, actor, params.id, { people: body.people }))
});

/** `GET /api/lodestone/people/[id]/documents`. */
export const listPersonDocumentsEndpoint = endpoint({
	auth: 'user',
	params: IdParams,
	handle: async ({ ctx, actor, params }) => ok(await listPersonDocuments(ctx, actor, params.id))
});

/** `POST /api/lodestone/people/[id]/documents`: link a document to a person. */
export const addPersonDocumentEndpoint = endpoint({
	auth: 'user',
	params: IdParams,
	body: PersonDocumentBody,
	rateLimit: { scope: 'lodestone-doc', limit: 30, windowMs: 60_000, message: 'Too many tries.' },
	handle: async ({ ctx, actor, params, body }) =>
		ok(await addPersonDocument(ctx, actor, params.id, body))
});

/** `DELETE /api/lodestone/people/[id]/documents/[docId]`. */
export const removePersonDocumentEndpoint = endpoint({
	auth: 'user',
	params: PersonDocParams,
	handle: async ({ ctx, actor, params }) =>
		ok(await removePersonDocument(ctx, actor, params.id, params.docId))
});
