/**
 * calendar nextcloud service: connect a person's Nextcloud with an app
 * password, browse their files, and hand back the web address a picked file
 * links to. Nothing is copied: only the address goes into a document link.
 *
 * - **App password, not the account password**: made in Nextcloud under
 *   Settings › Security, revocable there. Tried against the server before it
 *   is saved, stored AES-256-GCM sealed (key derived from the session secret)
 *   and never sent back.
 * - **Reach**: the address is typed by the person, so it goes through the
 *   network policy (`ctx.config.allowPrivateNetworks`): the public site never
 *   reaches loopback, link-local or home networks; a self-hosted copy may
 *   reach its home network. Redirects are not followed.
 * - **Swap-friendly**: everything Nextcloud-specific sits behind
 *   `NextcloudClient`, so OAuth sign-in can replace the Basic credential
 *   without touching the browse or picker.
 *
 * Doc: ./README.md#nextcloud
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Actor } from '$lib/kernel/ctx/actor';
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { invalid, notFound } from '$lib/kernel/errors/appError';
import type {
	CalendarNextcloudBrowseResponse,
	CalendarNextcloudResponse
} from './calendar.contract';
import {
	cleanNextcloudPath,
	encodeNextcloudPath,
	normalizeNextcloudUrl,
	parentNextcloudPath,
	parseNextcloudListing,
	PROPFIND_BODY
} from './calendar.nextcloud.rules';
import {
	deleteNextcloudConnection,
	findNextcloudConnection,
	markNextcloudChecked,
	upsertNextcloudConnection
} from './calendar.nextcloud.repo.server';

export const NEXTCLOUD_COPY = {
	needsAddress: 'Enter your Nextcloud address, like https://cloud.example.com.',
	needsLogin: 'Enter your Nextcloud username and an app password.',
	badLogin:
		'Nextcloud did not accept that username and app password. Make an app password in Nextcloud under Settings, Security, and paste it here.',
	unreachable:
		'Could not reach Nextcloud at that address. Check it opens in your browser. A server on a home network can only be reached from a self-hosted copy.',
	notNextcloud:
		'That address did not answer like Nextcloud. Use the address you open Nextcloud at.',
	redirected:
		'Nextcloud sent us to another address. Use its final address (the one your browser ends on).',
	notLinked: 'Nextcloud is not connected yet.',
	badPath: 'That folder is not valid.',
	folderGone: 'That folder was not found in Nextcloud.'
} as const;

const REQUEST_TIMEOUT_MS = 15_000;

// --- password at rest ----------------------------------------------------------

function secretKey(ctx: Ctx): Buffer {
	return createHash('sha256').update(`nextcloud-app-password:${ctx.config.sessionSecret}`).digest();
}

function seal(ctx: Ctx, secret: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', secretKey(ctx), iv);
	const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
	return [
		'v1',
		iv.toString('base64url'),
		cipher.getAuthTag().toString('base64url'),
		body.toString('base64url')
	].join('.');
}

/** Null when the stored password no longer opens (the session secret changed): the person connects again. */
function open(ctx: Ctx, sealed: string): string | null {
	const [version, iv, tag, body] = sealed.split('.');
	if (version !== 'v1' || !iv || !tag || !body) return null;
	try {
		const decipher = createDecipheriv('aes-256-gcm', secretKey(ctx), Buffer.from(iv, 'base64url'));
		decipher.setAuthTag(Buffer.from(tag, 'base64url'));
		return Buffer.concat([
			decipher.update(Buffer.from(body, 'base64url')),
			decipher.final()
		]).toString('utf8');
	} catch {
		return null;
	}
}

// --- Nextcloud client ----------------------------------------------------------

type NextcloudProblem = 'badLogin' | 'unreachable' | 'notNextcloud' | 'redirected' | 'folderGone';

class NextcloudError extends Error {
	constructor(readonly problem: NextcloudProblem) {
		super(NEXTCLOUD_COPY[problem]);
	}
}

/** What the service needs from Nextcloud; the credential is the client's own business. */
interface NextcloudClient {
	/** The listing XML of one folder (`''` is the root); throws a NextcloudError for every refusal. */
	readonly list: (path: string) => Promise<string>;
	/** The path that the server's listing hrefs start with. */
	readonly davRoot: string;
}

function nextcloudClient(
	ctx: Ctx,
	connection: { readonly baseUrl: string; readonly username: string },
	appPassword: string
): NextcloudClient {
	const davRoot = `${new URL(connection.baseUrl).pathname.replace(/\/+$/, '')}/remote.php/dav/files/${encodeURIComponent(connection.username)}`;
	const basic = Buffer.from(`${connection.username}:${appPassword}`, 'utf8').toString('base64');
	return {
		davRoot,
		async list(path) {
			let response;
			try {
				response = await ctx.http.request({
					url: `${connection.baseUrl}/remote.php/dav/files/${encodeURIComponent(connection.username)}${encodeNextcloudPath(path)}`,
					method: 'PROPFIND',
					headers: {
						Authorization: `Basic ${basic}`,
						Depth: '1',
						'Content-Type': 'application/xml',
						'User-Agent': ctx.config.userAgent
					},
					body: PROPFIND_BODY,
					timeoutMs: REQUEST_TIMEOUT_MS,
					network: { allowPrivate: ctx.config.allowPrivateNetworks }
				});
			} catch {
				throw new NextcloudError('unreachable');
			}
			if (response.status === 401 || response.status === 403) throw new NextcloudError('badLogin');
			if (response.status >= 300 && response.status < 400) throw new NextcloudError('redirected');
			if (response.status === 404)
				throw new NextcloudError(path === '' ? 'notNextcloud' : 'folderGone');
			if (response.status !== 207) throw new NextcloudError('notNextcloud');
			return response.body;
		}
	};
}

function problemToInvalid(error: unknown): never {
	if (error instanceof NextcloudError) throw invalid(error.message);
	throw error;
}

// --- connection ----------------------------------------------------------------

export async function getNextcloud(ctx: Ctx, actor: Actor): Promise<CalendarNextcloudResponse> {
	const row = await findNextcloudConnection(ctx.db, actor.id);
	if (!row) {
		return {
			linked: false,
			baseUrl: null,
			username: null,
			lastCheckedAt: null,
			needsNewPassword: false
		};
	}
	return {
		linked: true,
		baseUrl: row.baseUrl,
		username: row.username,
		lastCheckedAt: row.lastCheckedAt,
		needsNewPassword: open(ctx, row.passwordCiphertext) === null
	};
}

/**
 * Connect (or reconnect). The password is optional when a connection exists
 * (keep the stored one); either way it is tried against Nextcloud before
 * saving, so a wrong address or password is refused here.
 */
export async function saveNextcloud(
	ctx: Ctx,
	actor: Actor,
	input: {
		readonly baseUrl: string;
		readonly username: string;
		readonly appPassword?: string | null;
	}
): Promise<CalendarNextcloudResponse> {
	const baseUrl = normalizeNextcloudUrl(input.baseUrl ?? '', {
		allowHttp: !ctx.config.production,
		allowPrivate: ctx.config.allowPrivateNetworks
	});
	if (!baseUrl) throw invalid(NEXTCLOUD_COPY.needsAddress);
	const username = input.username?.trim() ?? '';
	if (!username || username.length > 200) throw invalid(NEXTCLOUD_COPY.needsLogin);
	const existing = await findNextcloudConnection(ctx.db, actor.id);
	const typed = input.appPassword?.trim() ?? '';
	const password = typed || (existing ? open(ctx, existing.passwordCiphertext) : null);
	if (!password) throw invalid(NEXTCLOUD_COPY.needsLogin);
	try {
		await nextcloudClient(ctx, { baseUrl, username }, password).list('');
	} catch (error) {
		problemToInvalid(error);
	}
	await upsertNextcloudConnection(ctx.db, {
		userId: actor.id,
		baseUrl,
		username,
		passwordCiphertext: seal(ctx, password),
		checkedAt: ctx.clock.now().toISOString()
	});
	return await getNextcloud(ctx, actor);
}

/** Disconnect. Links already added to events and tasks stay: they are plain addresses. */
export async function removeNextcloud(
	ctx: Ctx,
	actor: Actor
): Promise<{ readonly removed: boolean }> {
	return { removed: (await deleteNextcloudConnection(ctx.db, actor.id)) > 0 };
}

// --- browse --------------------------------------------------------------------

/** One folder of the person's files: folders first, each with the address a link to it uses. */
export async function browseNextcloud(
	ctx: Ctx,
	actor: Actor,
	rawPath: string
): Promise<CalendarNextcloudBrowseResponse> {
	const path = cleanNextcloudPath(rawPath ?? '');
	if (path === null) throw invalid(NEXTCLOUD_COPY.badPath);
	const row = await findNextcloudConnection(ctx.db, actor.id);
	if (!row) throw notFound(NEXTCLOUD_COPY.notLinked);
	const password = open(ctx, row.passwordCiphertext);
	if (!password) throw invalid(NEXTCLOUD_COPY.needsLogin);
	const client = nextcloudClient(ctx, row, password);
	let xml: string;
	try {
		xml = await client.list(path);
	} catch (error) {
		problemToInvalid(error);
	}
	await markNextcloudChecked(ctx.db, actor.id, ctx.clock.now().toISOString());
	const entries = parseNextcloudListing(xml, {
		baseUrl: row.baseUrl,
		davRoot: client.davRoot,
		self: path
	});
	return {
		path,
		parent: parentNextcloudPath(path),
		entries: entries.map(({ name, path: entryPath, folder, mime, url }) => ({
			name,
			path: entryPath,
			folder,
			mime,
			url
		}))
	};
}
