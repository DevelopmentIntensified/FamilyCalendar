/**
 * calendar feeds rules: the pure parts of subscribing to an ICS feed (for
 * example the McKinney Ave leases app) and of attaching plain document links.
 *
 * - `normalizeFeedUrl`: which addresses a feed may be read from.
 * - `planFeedSync`: one fetched feed against what earlier syncs wrote: what to
 *   add, refresh in place, and remove.
 * - `normalizeDocumentUrl` / `documentTitleFor`: what a document link may be.
 *
 * Doc: ./README.md#ics-feeds-and-document-links
 */
import type { IcsEventDraft, IcsEventWithUid } from './calendar.ics.rules';

/** Hosts a server must never be made to read from (loopback, unspecified, link-local, metadata). */
function isBlockedHost(hostname: string): boolean {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
	if (host === 'localhost' || host.endsWith('.localhost')) return true;
	if (host === 'metadata.google.internal') return true;
	if (host === '::1' || host === '::' || host.startsWith('fe80:')) return true;
	if (host.startsWith('::ffff:')) return true;
	const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
	if (v4) {
		const a = Number(v4[1]);
		const b = Number(v4[2]);
		if (a === 127 || a === 0) return true;
		if (a === 169 && b === 254) return true;
	}
	return false;
}

/**
 * A feed address as it is stored: https (http only when [allowHttp], for local
 * development), `webcal://` read as https, no credentials, no loopback or
 * link-local host. The query stays: private feed URLs carry their token there.
 * Null when it is not such an address.
 */
export function normalizeFeedUrl(raw: string, allowHttp: boolean): string | null {
	const trimmed = raw.trim();
	if (trimmed.length === 0 || trimmed.length > 2000) return null;
	const text = trimmed.replace(/^webcals?:\/\//i, 'https://');
	let url: URL;
	try {
		url = new URL(text);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return null;
	if (url.username || url.password) return null;
	if (isBlockedHost(url.hostname)) return null;
	url.hash = '';
	return url.toString();
}

/** A default feed name from its address, for a person who left the name blank. */
export function feedNameFor(url: string, typed: string): string {
	const name = typed.trim().slice(0, 80);
	if (name) return name;
	try {
		return new URL(url).hostname.slice(0, 80);
	} catch {
		return 'Calendar feed';
	}
}

/** The UID a feed entry syncs under: its own, or one made from its title and start. */
export function feedEntryUid(entry: IcsEventWithUid): string {
	return entry.uid ?? `nouid:${entry.draft.title}|${entry.draft.startIso}`;
}

export interface FeedEntry {
	readonly uid: string;
	readonly draft: IcsEventDraft;
}

export interface FeedLink {
	readonly uid: string;
	/** Null once the Event was deleted here: that entry stays out. */
	readonly eventId: string | null;
}

export interface FeedSyncPlan {
	readonly add: readonly FeedEntry[];
	readonly refresh: readonly { readonly eventId: string; readonly entry: FeedEntry }[];
	/** Events whose entry the feed no longer has. */
	readonly remove: readonly string[];
	/** Links to forget: entries gone from the feed. */
	readonly forget: readonly string[];
	/** Entries that override one occurrence of a series; the series itself is kept. */
	readonly skipped: number;
}

/**
 * One fetched feed against the links earlier syncs left. The feed is the
 * source of truth: an entry it drops is removed here, an entry deleted here
 * stays out (its link keeps a null event) until the feed drops it too.
 */
export function planFeedSync(
	entries: readonly IcsEventWithUid[],
	links: readonly FeedLink[]
): FeedSyncPlan {
	const byUid = new Map(links.map((link) => [link.uid, link]));
	const seen = new Set<string>();
	const add: FeedEntry[] = [];
	const refresh: { eventId: string; entry: FeedEntry }[] = [];
	let skipped = 0;
	for (const raw of entries) {
		if (raw.isOverride) {
			skipped++;
			continue;
		}
		const uid = feedEntryUid(raw);
		if (seen.has(uid)) {
			skipped++;
			continue;
		}
		seen.add(uid);
		const entry = { uid, draft: raw.draft };
		const link = byUid.get(uid);
		if (!link) add.push(entry);
		else if (link.eventId !== null) refresh.push({ eventId: link.eventId, entry });
	}
	const gone = links.filter((link) => !seen.has(link.uid));
	return {
		add,
		refresh,
		remove: gone.flatMap((link) => (link.eventId === null ? [] : [link.eventId])),
		forget: gone.map((link) => link.uid),
		skipped
	};
}

/** A document link address: http(s) with a host, no credentials, at most 2000 characters. */
export function normalizeDocumentUrl(raw: string): string | null {
	const trimmed = raw.trim();
	if (trimmed.length === 0 || trimmed.length > 2000) return null;
	let url: URL;
	try {
		url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	if (url.username || url.password || !url.hostname.includes('.')) return null;
	return url.toString();
}

/** The title shown for a document link: what was typed, else the file name in the path, else the host. */
export function documentTitleFor(url: string, typed: string): string {
	const title = typed.trim().slice(0, 120);
	if (title) return title;
	try {
		const parsed = new URL(url);
		const last = parsed.pathname.split('/').filter(Boolean).pop();
		return (last ? decodeURIComponent(last) : parsed.hostname).slice(0, 120);
	} catch {
		return url.slice(0, 120);
	}
}
