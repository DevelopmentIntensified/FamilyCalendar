/**
 * identity person rules: the ONE Anonymous Account predicate (and its
 * "registered" complement), the email a client may see, the person label,
 * the guest row, the profile privilege drop, where an Anonymous Account may be
 * created, the hourly Inactivity Window touch.
 *
 * Isomorphic on purpose: client components share the exact definition the
 * server writes. "Now" is a parameter (R5). Luxon-free: the stored-zone
 * resolution (the one rule that needs it) lives in `identity.zone.rules.ts` so
 * the chrome does not ship Luxon (ADR 0010).
 *
 * Doc: ./README.md#invariants
 */
/**
 * Guests are user rows whose email is a generated placeholder at this
 * reserved domain (#196, the better-auth anonymous model).
 */
export const ANONYMOUS_EMAIL_DOMAIN = '@anonymous.placeholder.invalid';

/** The zone every sign-up path writes into the new settings row. */
export const SIGN_UP_TIME_ZONE = 'UTC';

/** `lastActiveAt` is written at most once per this interval. */
export const LAST_ACTIVE_TOUCH_MS = 60 * 60 * 1000;

type EmailHolder = { readonly email?: string | null };

/** True only for the placeholder domain, matched as a suffix. */
export function isAnonymousAccount(user: EmailHolder | null | undefined): boolean {
	return !!user?.email?.endsWith(ANONYMOUS_EMAIL_DOMAIN);
}

/**
 * Registered = a real (non-placeholder) email. Use this, never `user.email`
 * truthiness: since #196 a guest's email is always truthy.
 */
export function isRegisteredAccount<T extends EmailHolder>(
	user: T | null | undefined
): user is T & { readonly email: string } {
	return !!user?.email && !isAnonymousAccount(user);
}

/** The email a response may carry: a guest's placeholder (or no email) is `null`. */
export function guestSafeEmail(user: EmailHolder | null | undefined): string | null {
	return isRegisteredAccount(user) ? user.email : null;
}

/**
 * The person label: the names that are present, joined by one space, ends
 * trimmed; `null` when nothing is left (the caller picks its fallback).
 */
export function displayName(
	person:
		| { readonly firstName?: string | null; readonly lastName?: string | null }
		| null
		| undefined
): string | null {
	return [person?.firstName, person?.lastName].filter(Boolean).join(' ').trim() || null;
}

/** The `users` row fields a page load may put in page data (#324). */
export type PublicUser = {
	readonly id: string;
	readonly firstName: string;
	readonly lastName: string;
	readonly email: string | null;
	readonly emailVerified: boolean | null;
	readonly roles: string[];
	readonly lastActiveAt: Date | null;
};

/**
 * Whitelist a person row for page data (#324, hotfix `be915320`). The session
 * keeps the whole row server-side; a serialised load gets only these fields,
 * copied one by one — never a spread — so `passwordHash`,
 * `receiptIngestToken`, `phonenumber` or any column added later cannot reach
 * the browser by default. No person stays `null` (a signed-out page).
 */
export function toPublicUser(
	person:
		| {
				readonly id: string;
				readonly firstName: string;
				readonly lastName: string;
				readonly email: string | null;
				readonly emailVerified?: boolean | null;
				readonly roles: readonly string[];
				readonly lastActiveAt?: Date | null;
		  }
		| null
		| undefined
): PublicUser | null {
	if (!person) return null;
	return {
		id: person.id,
		firstName: person.firstName,
		lastName: person.lastName,
		email: person.email,
		emailVerified: person.emailVerified ?? null,
		roles: [...person.roles],
		lastActiveAt: person.lastActiveAt ?? null
	};
}

/**
 * The STORED full name, untrimmed: `first + ' ' + last`, the exact string the
 * legacy SQL's `first || ' ' || last` put on the stats wire — an empty last
 * name keeps its trailing space (`'Sam '`). `displayName` is the label rule and
 * trims; the two are not interchangeable, so this one keeps the row shape.
 */
export function personFullName(person: {
	readonly firstName: string;
	readonly lastName: string;
}): string {
	return `${person.firstName} ${person.lastName}`;
}

/** The users row a new guest gets: an id-derived placeholder email, no roles. */
export type AnonymousPersonValues = {
	readonly id: string;
	readonly firstName: string;
	readonly lastName: string;
	readonly email: string;
	readonly emailVerified: boolean;
	readonly roles: string[];
};

/** The users row `createAnonymousAccount` writes for a new guest (`users.ts:121-140`). */
export function anonymousPersonValues(id: string): AnonymousPersonValues {
	return {
		id,
		firstName: 'Guest',
		lastName: '',
		email: `${id}${ANONYMOUS_EMAIL_DOMAIN}`,
		emailVerified: false,
		roles: []
	};
}

/**
 * The sparse settings row a sign-up path inserts. Ads consent is written OFF
 * explicitly (#088 opt-in): legacy migrations 001/003 left the live column's
 * DEFAULT at `true`, so an omitted column would opt a new person IN.
 */
export function signUpSettingsValues(
	userId: string,
	extra: { readonly timeZone?: string; readonly color?: string }
): { userId: string; showAdsAsEvents: false; timeZone?: string; color?: string } {
	return { userId, showAdsAsEvents: false, ...extra };
}

/** The only users columns the generic profile write may touch. */
export type ProfilePatch = { firstName?: string; lastName?: string };

/**
 * Keeps `firstName`/`lastName` (when defined) and drops everything else (#168):
 * `email`, `emailVerified`, `passwordHash` and `roles` each have their own
 * write, so mass assignment cannot reach them even through a cast.
 */
export function profilePatch(data: {
	readonly firstName?: string;
	readonly lastName?: string;
}): ProfilePatch {
	const patch: ProfilePatch = {};
	if (data.firstName !== undefined) patch.firstName = data.firstName;
	if (data.lastName !== undefined) patch.lastName = data.lastName;
	return patch;
}

/**
 * Whether the session pipeline silently creates an Anonymous Account for this
 * request: a document navigation (`GET`, `Accept` includes `text/html`) on a
 * protected route (`src/hooks.server.ts:74-95`).
 *
 * Every other request skips creation — a prefetch, an API call or another
 * non-HTML request would otherwise race the document request, each creating a
 * user+session while only one cookie survives, orphaning the data created
 * under the lost session. The route half is the caller's, because the route
 * list belongs to `access` (rank 2; identity may not import it).
 */
export function shouldCreateAnonymousAccount(input: {
	readonly method: string;
	readonly accept: string | null;
	readonly isProtectedRoute: boolean;
}): boolean {
	return (
		input.isProtectedRoute &&
		input.method === 'GET' &&
		(input.accept ? input.accept.includes('text/html') : false)
	);
}

/**
 * Whether an authenticated request should write `lastActiveAt` (the
 * Inactivity Window input): strictly more than an hour since the last touch,
 * and always when there is none (`src/hooks.server.ts:106-112`).
 */
export function touchDue(lastActiveAt: Date | null | undefined, now: Date): boolean {
	const last = lastActiveAt ? lastActiveAt.getTime() : 0;
	return now.getTime() - last > LAST_ACTIVE_TOUCH_MS;
}
