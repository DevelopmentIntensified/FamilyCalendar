/**
 * calendar nextcloud rules: the pure parts of the Nextcloud connection.
 *
 * - `normalizeNextcloudUrl`: which server addresses may be saved.
 * - `cleanNextcloudPath`: a folder path from the browser, made safe.
 * - `PROPFIND_BODY` / `parseNextcloudListing`: the WebDAV listing request and
 *   its answer as entries.
 * - `nextcloudEntryUrl`: the stable web address a picked file or folder links to.
 *
 * Doc: ./README.md#nextcloud
 */
import { isBlockedHost } from '$lib/kernel/http/networkPolicy';

export const MAX_NEXTCLOUD_ENTRIES = 500;

/** The properties a listing asks for: name, type, kind and the file id that makes a stable link. */
export const PROPFIND_BODY =
	'<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop>' +
	'<d:displayname/><d:getcontenttype/><d:resourcetype/><oc:fileid/></d:prop></d:propfind>';

/**
 * A server address as saved: https (http only when [allowHttp], for local
 * development), no credentials, query or hash, no trailing slash, a sub-folder
 * path kept (`https://host/nextcloud`), and a host the server may reach
 * (`networkPolicy.ts`). Null when it is not such an address.
 */
export function normalizeNextcloudUrl(
	raw: string,
	options: { readonly allowHttp: boolean; readonly allowPrivate: boolean }
): string | null {
	let url: URL;
	try {
		url = new URL(raw.trim());
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && !(options.allowHttp && url.protocol === 'http:')) return null;
	if (url.username || url.password) return null;
	if (isBlockedHost(url.hostname, { allowPrivate: options.allowPrivate })) return null;
	const path = url.pathname.replace(/\/+$/, '').replace(/\/remote\.php\/.*$/, '');
	return `${url.origin}${path}`;
}

/**
 * A folder path as `/A/B` (`''` for the root). Null when it could climb out of
 * the person's files or hold something that is not a name.
 */
export function cleanNextcloudPath(raw: string): string | null {
	if (raw.length > 500) return null;
	if (/[\u0000-\u001f\\]/.test(raw)) return null;
	const parts = raw.split('/').filter((part) => part.length > 0);
	if (parts.some((part) => part === '.' || part === '..')) return null;
	return parts.length === 0 ? '' : `/${parts.join('/')}`;
}

/** The parent folder of a cleaned path; null at the root. */
export function parentNextcloudPath(path: string): string | null {
	if (path === '') return null;
	const cut = path.lastIndexOf('/');
	return cut <= 0 ? '' : path.slice(0, cut);
}

/** A path as URL segments: each name encoded, the slashes kept. */
export function encodeNextcloudPath(path: string): string {
	return path
		.split('/')
		.map((part) => encodeURIComponent(part))
		.join('/');
}

export interface NextcloudEntry {
	readonly name: string;
	readonly path: string;
	readonly folder: boolean;
	readonly fileId: string | null;
	readonly mime: string | null;
	/** The web address a link to this entry uses. */
	readonly url: string;
}

function unescapeXml(text: string): string {
	return text
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, '&');
}

function tagText(block: string, tag: string): string | null {
	const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
	return match ? unescapeXml(match[1].trim()) : null;
}

/**
 * The stable address of a file (`/f/<fileid>`, which Nextcloud redirects to
 * the file in its Files app) or of a folder (its Files view). No file bytes
 * ever pass through this app.
 */
export function nextcloudEntryUrl(
	baseUrl: string,
	entry: { readonly path: string; readonly folder: boolean; readonly fileId: string | null }
): string {
	if (!entry.folder && entry.fileId) return `${baseUrl}/f/${encodeURIComponent(entry.fileId)}`;
	// A folder opens itself; a file without an id opens its folder.
	const dir = entry.folder ? entry.path : entry.path.replace(/\/[^/]*$/, '');
	return `${baseUrl}/apps/files/?dir=${encodeURIComponent(dir || '/')}`;
}

/**
 * A multistatus listing as entries, folders first then by name. [davRoot] is
 * the person's files root path on the server
 * (`/remote.php/dav/files/<user>`); [self] is the listed folder, which the
 * answer also contains and is left out.
 */
export function parseNextcloudListing(
	xml: string,
	input: { readonly baseUrl: string; readonly davRoot: string; readonly self: string }
): NextcloudEntry[] {
	const text = xml.replace(/<(\/?)[A-Za-z][\w-]*:/g, '<$1');
	const responses = text.match(/<response>[\s\S]*?<\/response>/g) ?? [];
	const out: NextcloudEntry[] = [];
	for (const block of responses) {
		const href = tagText(block, 'href');
		if (!href) continue;
		let decoded: string;
		try {
			decoded = decodeURIComponent(href.replace(/^https?:\/\/[^/]+/, ''));
		} catch {
			continue;
		}
		const at = decoded.indexOf(input.davRoot);
		if (at < 0) continue;
		const path = decoded.slice(at + input.davRoot.length).replace(/\/+$/, '');
		if (path === input.self) continue;
		const folder =
			/<collection\s*\/?>/.test(block) || /<resourcetype>[\s\S]*collection/.test(block);
		const name = tagText(block, 'displayname') || path.split('/').pop() || '';
		if (!name) continue;
		const fileId = tagText(block, 'fileid');
		out.push({
			name,
			path,
			folder,
			fileId,
			mime: folder ? null : tagText(block, 'getcontenttype'),
			url: nextcloudEntryUrl(input.baseUrl, { path, folder, fileId })
		});
		if (out.length >= MAX_NEXTCLOUD_ENTRIES) break;
	}
	return out.sort(
		(a, b) =>
			Number(b.folder) - Number(a.folder) ||
			a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
	);
}
