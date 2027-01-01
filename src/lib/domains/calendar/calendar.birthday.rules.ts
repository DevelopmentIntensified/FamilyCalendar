/**
 * calendar birthday rules: what counts as a birthday in FamilyPlanz, and how
 * Lodestone dates map onto Events and back.
 *
 * A **birthday** is an Event that is all-day, repeats yearly (interval 1) and
 * is titled like one person's birthday ("Sam's birthday"). No column marks it:
 * the Android contacts sync (#360, `BirthdayModel.kt` — keep the two title
 * readers in step) and the Lodestone link (#361) both read this convention.
 *
 * Lodestone dates are `{id, title, kind, date, recurring, contacts}`; a
 * calendar day sits at 12:00 UTC there, so the UTC date is the day.
 *
 * Doc: ./README.md#lodestone-link
 */

/** Same shapes the Android reader accepts. */
const LEADING_SYMBOLS = /^[^\p{L}\p{N}]+/u;
const TRAILING_SYMBOLS = /[^\p{L}\p{N}.)]+$/u;
const BIRTHDAY_TITLE_PATTERNS: readonly RegExp[] = [
	// Sam's birthday, Sam’s bday, James' birthday
	/^(.+?)['’`]s?\s+(?:birthday|bday|b-day)$/iu,
	// Sam birthday
	/^(.+?)\s+(?:birthday|bday|b-day)$/iu,
	// Birthday: Sam, Birthday - Sam
	/^(?:birthday|bday|b-day)\s*[:\-–—]?\s+(.+)$/iu
];
const NOT_A_NAME = new Set([
	'my',
	'your',
	'his',
	'her',
	'their',
	'our',
	'happy',
	'the',
	'a',
	'family'
]);
const MAX_NAME = 120;

/** The title FamilyPlanz writes for one person's birthday. */
export function birthdayTitle(name: string): string {
	return `${name.trim().slice(0, MAX_NAME)}'s birthday`;
}

/** The person a birthday title names, or null when the title is not one person's birthday. */
export function birthdayNameIn(title: string | null | undefined): string | null {
	const text = (title ?? '')
		.trim()
		.replace(LEADING_SYMBOLS, '')
		.replace(TRAILING_SYMBOLS, '')
		.trim();
	if (!text) return null;
	for (const pattern of BIRTHDAY_TITLE_PATTERNS) {
		const match = pattern.exec(text);
		if (!match) continue;
		const name = (match[1] ?? '')
			.trim()
			.replace(/['’`]+$/u, '')
			.trim();
		if (!name || NOT_A_NAME.has(name.toLowerCase())) return null;
		return name;
	}
	return null;
}

/** How two names compare: case, accents, punctuation and spacing ignored. */
export function nameMatchKey(name: string): string {
	return name
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

/** The fields of an Event row the birthday test reads. */
export interface BirthdayCandidate {
	readonly title: string;
	readonly allDay: boolean;
	readonly recurrenceFrequency: string | null;
	readonly recurrenceInterval: number | null;
}

/** The person whose birthday this Event is, or null when it is not a birthday. */
export function birthdayPersonOf(event: BirthdayCandidate): string | null {
	if (!event.allDay || event.recurrenceFrequency !== 'yearly') return null;
	if ((event.recurrenceInterval ?? 1) !== 1) return null;
	return birthdayNameIn(event.title);
}

// --- Lodestone ---------------------------------------------------------------

export const LODESTONE_EVENT_KINDS = [
	'birthday',
	'anniversary',
	'milestone',
	'oneoff',
	'loss'
] as const;

export interface LodestonePerson {
	readonly id: string;
	readonly name: string;
	readonly aliases: readonly string[];
	readonly archived?: boolean;
}

export interface LodestoneDate {
	readonly id: string;
	readonly title: string;
	readonly kind: string;
	/** ISO date-time; calendar days sit at 12:00 UTC. */
	readonly date: string;
	readonly recurring: boolean;
	readonly notes?: string;
	readonly contacts: readonly LodestonePerson[];
	/** Who made the date (`familyplanz` for one this link sent); absent on an older Lodestone. */
	readonly source?: string;
	readonly externalId?: string;
}

/** The Event a Lodestone date becomes. */
export interface LodestoneEventDraft {
	readonly title: string;
	/** `YYYY-MM-DD`: the all-day Event's day. */
	readonly day: string;
	readonly yearly: boolean;
	readonly description: string | null;
}

/** The fallback title of an untitled Lodestone date, by its kind. */
function kindWord(kind: string): string {
	if (kind === 'anniversary') return 'Anniversary';
	if (kind === 'milestone') return 'Milestone';
	if (kind === 'loss') return 'Remembrance';
	return 'Date';
}

function joinNames(names: readonly string[]): string {
	if (names.length <= 1) return names[0] ?? '';
	return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

/**
 * A Lodestone date as an Event: a birthday with one person is "<Name>'s
 * birthday" (so the contacts sync and the push back read it); any other date
 * keeps its title, with the people added when the title does not name them.
 * Null when the date cannot be read.
 */
export function lodestoneEventDraft(date: LodestoneDate): LodestoneEventDraft | null {
	const day = /^(\d{4}-\d{2}-\d{2})/.exec(date.date.trim())?.[1];
	if (!day) return null;
	const people = date.contacts.filter((person) => !person.archived).map((person) => person.name);
	const notes = date.notes?.trim() ? date.notes.trim() : null;
	if (date.kind === 'birthday' && people.length === 1) {
		return { title: birthdayTitle(people[0] ?? ''), day, yearly: true, description: notes };
	}
	let title = date.title.trim() || kindWord(date.kind);
	const lowerTitle = title.toLowerCase();
	const named = people.some((name) =>
		lowerTitle.includes((name.split(/\s+/)[0] ?? name).toLowerCase())
	);
	if (people.length > 0 && !named) title = `${title} (${joinNames(people)})`;
	return { title, day, yearly: date.recurring, description: notes };
}

/** The Lodestone person a FamilyPlanz birthday belongs to: exact name or alias, one match only. */
export function matchLodestonePerson(
	name: string,
	people: readonly LodestonePerson[]
): LodestonePerson | null {
	const key = nameMatchKey(name);
	if (!key) return null;
	const live = people.filter((person) => !person.archived);
	const byName = live.filter((person) => nameMatchKey(person.name) === key);
	if (byName.length === 1) return byName[0] ?? null;
	if (byName.length > 1) return null;
	const byAlias = live.filter((person) =>
		person.aliases.some((alias) => nameMatchKey(alias) === key)
	);
	return byAlias.length === 1 ? (byAlias[0] ?? null) : null;
}

/** What one sync run will do; the service carries it out. */
export interface LodestonePullPlan {
	/** Lodestone dates not yet in FamilyPlanz. */
	readonly add: readonly { readonly lodestoneId: string; readonly draft: LodestoneEventDraft }[];
	/** Lodestone dates already linked to an Event, with their current shape (the service compares). */
	readonly refresh: readonly {
		readonly lodestoneId: string;
		readonly eventId: string;
		readonly draft: LodestoneEventDraft;
	}[];
	/** Already a birthday of that name in the calendar, removed in FamilyPlanz, or came from FamilyPlanz. */
	readonly skipped: number;
}

/** One stored link between a Lodestone date and an Event. */
export interface LodestoneLinkRow {
	readonly lodestoneEventId: string;
	/** Null once the Event was deleted in FamilyPlanz: the date is then left out for good. */
	readonly eventId: string | null;
	/** `in`: came from Lodestone. `out`: a FamilyPlanz birthday this link added to Lodestone. */
	readonly direction: 'in' | 'out';
	/** The date as both sides last agreed on it; null on a birthday sent before migration 034. */
	readonly fingerprint?: string | null;
}

export function planLodestonePull(input: {
	readonly dates: readonly LodestoneDate[];
	readonly links: readonly LodestoneLinkRow[];
	/** Name keys of birthdays already in the target calendar that no link made. */
	readonly calendarBirthdayKeys: ReadonlySet<string>;
}): LodestonePullPlan {
	const byLodestoneId = new Map(input.links.map((link) => [link.lodestoneEventId, link]));
	const add: { lodestoneId: string; draft: LodestoneEventDraft }[] = [];
	const refresh: { lodestoneId: string; eventId: string; draft: LodestoneEventDraft }[] = [];
	const seenBirthdays = new Set(input.calendarBirthdayKeys);
	let skipped = 0;
	for (const date of input.dates) {
		const draft = lodestoneEventDraft(date);
		const link = byLodestoneId.get(date.id);
		if (!draft) {
			skipped++;
			continue;
		}
		if (link) {
			if (link.direction === 'in' && link.eventId) {
				refresh.push({ lodestoneId: date.id, eventId: link.eventId, draft });
			} else {
				skipped++;
			}
			continue;
		}
		const person = draft.yearly ? birthdayNameIn(draft.title) : null;
		if (person !== null) {
			// The calendar may know the person by an alias ("Sarah" for Sarah Chen).
			const live = date.contacts.filter((p) => !p.archived);
			const names = live.length === 1 ? [person, ...(live[0]?.aliases ?? [])] : [person];
			const keys = names.map(nameMatchKey);
			if (keys.some((key) => seenBirthdays.has(key))) {
				skipped++;
				continue;
			}
			for (const key of keys) seenBirthdays.add(key);
		}
		add.push({ lodestoneId: date.id, draft });
	}
	return { add, refresh, skipped };
}

/** A FamilyPlanz birthday, as the push reads it. */
export interface FamilyPlanzBirthday {
	readonly eventId: string;
	readonly name: string;
	/** `YYYY-MM-DD`: the series start (the birth date, or a placeholder year). */
	readonly day: string;
}

export interface LodestonePushPlan {
	readonly create: readonly {
		readonly eventId: string;
		readonly personId: string;
		readonly name: string;
		readonly day: string;
	}[];
	/** Linked already, came from Lodestone, or the person already has a birthday there. */
	readonly skipped: number;
	/** Names with no single Lodestone person. */
	readonly unmatched: readonly string[];
}

export function planLodestonePush(input: {
	readonly birthdays: readonly FamilyPlanzBirthday[];
	readonly people: readonly LodestonePerson[];
	readonly dates: readonly LodestoneDate[];
	readonly links: readonly LodestoneLinkRow[];
}): LodestonePushPlan {
	const linkedEvents = new Set(input.links.map((link) => link.eventId).filter((id) => id !== null));
	const haveBirthday = new Set(
		input.dates
			.filter((date) => date.kind === 'birthday')
			.flatMap((date) => date.contacts.map((person) => person.id))
	);
	const create: { eventId: string; personId: string; name: string; day: string }[] = [];
	const unmatched: string[] = [];
	let skipped = 0;
	for (const birthday of input.birthdays) {
		if (linkedEvents.has(birthday.eventId)) {
			skipped++;
			continue;
		}
		const person = matchLodestonePerson(birthday.name, input.people);
		if (!person) {
			unmatched.push(birthday.name);
			continue;
		}
		if (haveBirthday.has(person.id)) {
			skipped++;
			continue;
		}
		haveBirthday.add(person.id);
		create.push({
			eventId: birthday.eventId,
			personId: person.id,
			name: birthday.name,
			day: birthday.day
		});
	}
	return { create, skipped, unmatched };
}

/**
 * A Lodestone address as the link stores it: https (http only when
 * [allowHttp], for a local dev server), no credentials, no query, no trailing
 * slash. Null when it is not such an address.
 */
export function normalizeLodestoneUrl(raw: string, allowHttp: boolean): string | null {
	let url: URL;
	try {
		url = new URL(raw.trim());
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return null;
	if (url.username || url.password) return null;
	return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}
