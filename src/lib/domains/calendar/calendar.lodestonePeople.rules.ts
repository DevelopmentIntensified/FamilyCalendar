/**
 * calendar lodestone people rules: the pure half of "people on events" (#366).
 * An Event with Lodestone people tagged is sent to Lodestone as a date; later
 * edits and deletes follow it through a fingerprint of the date as both sides
 * last agreed on it. No I/O, no clock.
 *
 * Doc: ./README.md#lodestone-people
 */

/** The parts of a date both sides keep, in one shape. */
export interface PeopleDateState {
	readonly title: string;
	/** `YYYY-MM-DD`. */
	readonly day: string;
	readonly yearly: boolean;
	readonly notes: string | null;
	/** Lodestone contact ids. */
	readonly contactIds: readonly string[];
}

function normalize(state: PeopleDateState): string {
	return JSON.stringify([
		state.title.trim(),
		state.day,
		state.yearly,
		(state.notes ?? '').trim(),
		[...new Set(state.contactIds)].sort()
	]);
}

/** A short, stable hash of the date; two 32-bit FNV-1a runs so a chance clash is negligible. */
export function dateFingerprint(state: PeopleDateState): string {
	const text = normalize(state);
	let a = 0x811c9dc5;
	let b = 0x01000193;
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		a = Math.imul(a ^ code, 0x01000193) >>> 0;
		b = Math.imul(b + code, 0x85ebca6b) >>> 0;
		b ^= b >>> 13;
	}
	return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

export type ReconcileAction = 'noop' | 'push' | 'pull';

/**
 * What to do with one linked date. `base` is the fingerprint stored at the last
 * agreement. Lodestone's version wins when both sides moved (FamilyPlanz keeps
 * no edit time to compare, so "newest" cannot be told).
 */
export function decideReconcile(input: {
	readonly base: string;
	readonly local: string;
	readonly remote: string;
}): ReconcileAction {
	if (input.remote !== input.base) return input.remote === input.local ? 'noop' : 'pull';
	return input.local === input.base ? 'noop' : 'push';
}

/** The body Lodestone takes to create the date for an Event. */
export function lodestoneCreateParams(input: {
	readonly eventId: string;
	readonly state: PeopleDateState;
	readonly withSource: boolean;
}) {
	return {
		contactIds: [...new Set(input.state.contactIds)],
		title: input.state.title,
		kind: 'oneoff' as const,
		date: input.state.day,
		recurring: input.state.yearly,
		...(input.state.notes ? { notes: input.state.notes } : {}),
		...(input.withSource ? { source: 'familyplanz', externalId: input.eventId } : {})
	};
}

/** The body of a `PATCH /events/{id}`: every field, so the replace is whole (contacts replace the list). */
export function lodestonePatchBody(state: PeopleDateState) {
	return {
		title: state.title,
		date: state.day,
		recurring: state.yearly,
		notes: state.notes ?? '',
		contactIds: [...new Set(state.contactIds)]
	};
}

/** `start` moved to `day`, keeping the time of day; the end shifts by the same days. */
export function moveToDay(
	event: { readonly start: string; readonly end: string | null },
	currentDay: string,
	day: string
): { readonly start: string; readonly end: string | null } {
	const deltaMs = Date.parse(`${day}T00:00:00Z`) - Date.parse(`${currentDay}T00:00:00Z`);
	if (!Number.isFinite(deltaMs) || deltaMs === 0) return { start: event.start, end: event.end };
	const shift = (iso: string) => new Date(Date.parse(iso) + deltaMs).toISOString();
	return { start: shift(event.start), end: event.end ? shift(event.end) : null };
}
