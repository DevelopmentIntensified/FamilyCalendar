/**
 * The curated public content: the marketing nav, the changelog and the roadmap.
 * Hand-written, user-facing language only — no issue numbers, no jargon.
 *
 * Dates print through `changelogDateLabel`: the legacy `MMMM d, yyyy` output in
 * UTC, from the platform's `Intl` rather than luxon (ADR 0010 — the kernel
 * formatter used to put 21.5 KB of luxon in this page's first paint), and a
 * date-only string is that calendar day in UTC, so the printed day cannot shift.
 *
 * Doc: ./README.md#invariants
 */

// --- Nav --------------------------------------------------------------------

export type MarketingNavLink = {
	readonly href: string;
	readonly label: string;
};

/** The marketing navbar: the closed four, in this order. */
export const MARKETING_NAV: readonly MarketingNavLink[] = [
	{ href: '/features', label: 'Features' },
	{ href: '/pricing', label: 'Pricing' },
	{ href: '/about', label: 'About' },
	{ href: '/contact', label: 'Contact' }
];

/**
 * The header's active link: longest prefix wins, so `/pricing/compare` still
 * highlights Pricing; a prefix only counts at a segment boundary (`/pricingfoo`
 * matches nothing), and the query half of an href is ignored for the comparison
 * (#056). The full href is returned, so the caller compares hrefs.
 */
export function marketingActiveHref(
	pathname: string,
	items: readonly MarketingNavLink[]
): string | null {
	const matches = items.filter((item) => {
		const href = item.href.split('?')[0];
		return pathname === href || pathname.startsWith(`${href}/`);
	});
	if (matches.length === 0) return null;
	return matches.reduce((winner, item) =>
		item.href.split('?')[0].length > winner.href.split('?')[0].length ? item : winner
	).href;
}

// --- Changelog --------------------------------------------------------------

export type ChangelogEntry = {
	/** ISO date (YYYY-MM-DD) the change shipped. */
	readonly date: string;
	readonly title: string;
	readonly description: string;
	/** Short category label, e.g. "Tasks", "Calendar", "Bills". */
	readonly tag?: string;
};

/** Hand-curated changelog for the public `/changelog` page, written newest first. */
export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
	{
		date: '2026-11-30',
		title: 'Editing a recurring event keeps it intact',
		description:
			'Changing every occurrence from a later date no longer moves the whole event. Its repeat days, end date and reminder stay just as you set them, and changing the start time keeps the same length.',
		tag: 'Calendar'
	},
	{
		date: '2026-11-30',
		title: 'Easier to read, easier to navigate',
		description:
			'A full accessibility pass: stronger text and button contrast, a skip-to-content link, clearer headings and labels for screen readers, and a week view you can scroll with the keyboard.',
		tag: 'Accessibility'
	},
	{
		date: '2026-11-30',
		title: 'Family pages and invites, steadier',
		description:
			'The invitations page no longer crashes for someone without a family yet, a failed email invite now tells you so instead of half-working, and every page shows a proper title in your browser tab.',
		tag: 'Family'
	},
	{
		date: '2026-11-30',
		title: 'Sponsored events start switched off',
		description:
			'New accounts no longer see sponsored events unless they turn them on in their account. You can also now pick UTC as your time zone.',
		tag: 'Account'
	},
	{
		date: '2026-11-10',
		title: 'Family Planz for Android',
		description:
			'A native Android app, available from our own F-Droid repository: the dashboard, tasks, calendar, groceries and family pages, with sign-in by email code, password, or no account at all.',
		tag: 'Android'
	},
	{
		date: '2026-11-10',
		title: 'Quick-add and sharing on Android',
		description:
			'On your phone, type a phrase like "Family dinner on the 10th at 7" to create an event, share text from another app straight into Family Planz, or select text to turn it into an event.',
		tag: 'Android'
	},
	{
		date: '2026-11-10',
		title: 'Focus time on your tasks',
		description:
			'Using TaskFocus? Your focus time now shows on each task, and you can start a focus session right from the task.',
		tag: 'Tasks'
	},
	{
		date: '2026-11-10',
		title: 'A tidier Day Dashboard',
		description:
			"The dashboard cards now line up as one grid, and each item in the day's glance fits on a single line.",
		tag: 'Day Dashboard'
	},
	{
		date: '2026-11-04',
		title: 'A safer password reset',
		description:
			'Resetting your password now disconnects any apps linked with a personal API token, and signing up no longer reveals whether an email is already registered.',
		tag: 'Account'
	},
	{
		date: '2026-11-02',
		title: 'Recurring events show up on the right days',
		description:
			'Fixed recurring events landing on the wrong weekday or ending a day early in some time zones, and events that started before the day or month you are viewing now show up too.',
		tag: 'Calendar'
	},
	{
		date: '2026-11-02',
		title: 'The Day Dashboard follows the day you pick',
		description:
			'Choose another day and everything on the dashboard follows it, including events that run across midnight.',
		tag: 'Day Dashboard'
	},
	{
		date: '2026-11-02',
		title: 'Clearer feedback on tasks, groceries and family',
		description:
			'Saving a task now confirms it by name, groceries recover gracefully when your connection drops, a failed Undo tells you so, and family pages refresh right after you change a member.',
		tag: 'Tasks'
	},
	{
		date: '2026-11-02',
		title: 'Pick a category when adding family tasks',
		description:
			'The family task form and the Family Task Board quick-add now have a category field.',
		tag: 'Family'
	},
	{
		date: '2026-11-02',
		title: 'Sign-in links bring you back where you were',
		description:
			'Open a sign-in link from your email and you land on the page you were trying to reach, not the start page.',
		tag: 'Account'
	},
	{
		date: '2026-10-25',
		title: 'Quick-add reads more of the way you write',
		description:
			'Times like "8:00 p.m.", plain time ranges and relative times now parse correctly, and the time no longer ends up in the title.',
		tag: 'Quick Add'
	},
	{
		date: '2026-10-23',
		title: 'A calendar that fits your phone',
		description:
			'The month view loads faster, tap targets are bigger, and tapping a day opens its actions on a phone or the Day View on a larger screen. Long guest lists now fold away after eight people.',
		tag: 'Calendar'
	},
	{
		date: '2026-10-16',
		title: 'Download all your data',
		description:
			'From your account, download everything Family Planz holds about you in one file, whenever you like.',
		tag: 'Account'
	},
	{
		date: '2026-10-16',
		title: "Parental consent for children's accounts",
		description:
			"Adding a child now records a parent's consent, and the privacy policy explains how children's information is handled.",
		tag: 'Family'
	},
	{
		date: '2026-10-16',
		title: 'Stats that count every completion',
		description:
			'Your stats and streaks now count each time a task was finished, credited to the person who finished it.',
		tag: 'Tasks'
	},
	{
		date: '2026-10-16',
		title: 'Safer sign-up and sign-in',
		description:
			'New password accounts confirm their email first, and sign-in and email-change codes are better protected against guessing.',
		tag: 'Account'
	},
	{
		date: '2026-10-06',
		title: 'A fresh, consistent look across the app',
		description:
			'The calendar, tasks, family pages, dashboard, groceries, stats and account settings were all redesigned to share one clean, calm style.',
		tag: 'Design'
	},
	{
		date: '2026-10-05',
		title: 'Choose which alerts reach you',
		description:
			'New alert preferences in your account let you decide what you hear about, and the Alerts page now puts what needs your decision first.',
		tag: 'Alerts'
	},
	{
		date: '2026-09-30',
		title: 'Filter the calendar by person or calendar',
		description:
			'Show just one family member, or just one calendar, and the grid filters to match. Event shapes show what kind of item it is, and colours show which calendar it belongs to.',
		tag: 'Calendar'
	},
	{
		date: '2026-09-30',
		title: 'Preview a calendar import before it is saved',
		description:
			'Importing an .ics file now shows you what will be added first, and you can undo a whole import in one step.',
		tag: 'Calendar'
	},
	{
		date: '2026-09-30',
		title: 'One grocery list, with store colours',
		description:
			'Groceries now live in a single list grouped by store, and each store carries its own colour.',
		tag: 'Groceries'
	},
	{
		date: '2026-09-30',
		title: 'Sponsored events are always labelled',
		description:
			'A sponsored event says so in every calendar view, and your account has a clear switch to show or hide them.',
		tag: 'Calendar'
	},
	{
		date: '2026-09-28',
		title: "Kids' Schedule, child by child",
		description:
			"The Kids' Schedule on the dashboard now groups each child's day together, with their own colour.",
		tag: 'Day Dashboard'
	},
	{
		date: '2026-09-21',
		title: 'Personal API tokens',
		description:
			'Create a token in your account to connect other apps to your tasks and events. Deleting a family task from a connected app now syncs properly too.',
		tag: 'Account'
	},
	{
		date: '2026-09-20',
		title: 'Shared and personal grocery lists',
		description:
			'Keep a grocery list for the whole family or just for you. Family Planz remembers which store each item comes from, and Groceries now has its own spot in the top menu.',
		tag: 'Groceries'
	},
	{
		date: '2026-09-20',
		title: 'Paste a whole list of tasks',
		description:
			'Paste several lines at once and each one becomes its own task, with an @ picker to assign family members. You can also edit your own family tasks by clicking their title.',
		tag: 'Tasks'
	},
	{
		date: '2026-09-10',
		title: 'Select a range of days on your phone',
		description:
			'In Add mode, drag across days on a phone to pick a range, no long-press needed. Swiping now changes months only in the month view.',
		tag: 'Calendar'
	},
	{
		date: '2026-09-07',
		title: 'Multi-day events and attendee lists in quick-add',
		description:
			'Phrases like "camping trip Friday to Sunday with @mom and @dad" now create a single event spanning multiple days with everyone tagged.',
		tag: 'Quick Add'
	},
	{
		date: '2026-09-06',
		title: 'Add events to Google Calendar or download an .ics file',
		description:
			'Any family event can now be exported — one tap to add it to Google Calendar, or download an .ics file for any other calendar app.',
		tag: 'Calendar'
	},
	{
		date: '2026-09-06',
		title: 'Share straight into Family Planz',
		description:
			'Installed the app on your phone? Share any text — a message, an email, a note — to Family Planz and it opens a ready-to-go event with the details filled in.',
		tag: 'Mobile'
	},
	{
		date: '2026-09-06',
		title: 'See who created an event and who is going',
		description:
			'Calendar views now show a small creator badge and going indicators, so you always know who planned what and who is in.',
		tag: 'Calendar'
	},
	{
		date: '2026-09-06',
		title: 'Smarter quick-add, fewer misses',
		description:
			'Big accuracy improvements: multi-word @handles (like @aunt sally), street addresses, web links, and better wording for titles all parse correctly now.',
		tag: 'Quick Add'
	},
	{
		date: '2026-09-06',
		title: 'Task visibility: public, private, or family',
		description:
			'Choose who sees each task. Public tasks show everywhere, family tasks stay on the family page, and private tasks are yours alone.',
		tag: 'Tasks'
	},
	{
		date: '2026-09-06',
		title: 'Organize tasks with #tags',
		description:
			'Add #tags while typing a task — "#groceries milk and eggs" — and they become clickable labels you can filter by.',
		tag: 'Tasks'
	},
	{
		date: '2026-09-06',
		title: 'A fresh look for your family hub',
		description:
			'The family page got a full redesign: clear cards for members, invites, settings, and recent activity, all in one place.',
		tag: 'Family'
	},
	{
		date: '2026-09-06',
		title: 'Recurring events and tasks, more reliable',
		description:
			'Fixed a batch of edge cases around repeating items — series edits, moved occurrences, and undoing completions now behave the way you expect.',
		tag: 'Tasks'
	}
];

/**
 * The entries newest first. A new array; entries that share a date keep the
 * order they were written in (the sort is stable), so a day's list reads as
 * authored.
 */
export function changelogNewestFirst(entries: readonly ChangelogEntry[]): ChangelogEntry[] {
	return [...entries].sort((a, b) => b.date.localeCompare(a.date));
}

/** One `MMMM d, yyyy` formatter, in UTC — the legacy output, from the platform's own `Intl`. */
const LONG_DATE = new Intl.DateTimeFormat('en-US', {
	timeZone: 'UTC',
	month: 'long',
	day: 'numeric',
	year: 'numeric'
});

/**
 * The printed changelog date (`MMMM d, yyyy`, UTC): the legacy
 * `formatLongDate(date, 'UTC')` output for a `YYYY-MM-DD` entry, without luxon
 * in the client (ADR 0010). Only the date-only shape the `ChangelogEntry` type
 * documents is accepted (a date-time is not a changelog date), and a day that
 * does not exist prints `''`, the legacy formatter's answer for an unparseable
 * input. `marketing.content.rules.test.ts` pins every output against that
 * formatter.
 */
export function changelogDateLabel(date: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	if (!match) return '';
	const [year, month, day] = match.slice(1).map(Number);
	const millis = Date.UTC(year, month - 1, day);
	const printed = new Date(millis);
	if (
		printed.getUTCFullYear() !== year ||
		printed.getUTCMonth() !== month - 1 ||
		printed.getUTCDate() !== day
	) {
		return '';
	}
	return LONG_DATE.format(printed);
}

// --- Roadmap ----------------------------------------------------------------

export type RoadmapItem = {
	readonly title: string;
	readonly description: string;
};

export type RoadmapSectionId = 'shipped' | 'in-progress' | 'coming-next';

export type RoadmapSection = {
	readonly id: RoadmapSectionId;
	readonly heading: string;
	readonly blurb: string;
	readonly items: readonly RoadmapItem[];
};

/** Hand-curated roadmap for the public `/roadmap` page: no dates, no promises. */
export const ROADMAP_SECTIONS: readonly RoadmapSection[] = [
	{
		id: 'shipped',
		heading: 'Shipped',
		blurb: 'Live in the app today.',
		items: [
			{
				title: 'Quick-add for events',
				description:
					'Type a plain sentence and Family Planz turns it into an event, complete with dates, times, and people.'
			},
			{
				title: 'Task visibility',
				description: 'Every task can be public, family-only, or private — you decide who sees what.'
			},
			{
				title: 'Family hub redesign',
				description: 'Members, invites, settings, and activity in one clear, card-based page.'
			},
			{
				title: 'Grocery lists',
				description:
					'A shared list with store sections, per-person "Mine" filtering, and check-off as you shop.'
			}
		]
	},
	{
		id: 'in-progress',
		heading: 'In progress',
		blurb: 'Being built and refined right now.',
		items: [
			{
				title: 'Privacy hardening',
				description:
					"Ongoing work to keep your family's data yours — tighter access rules and clearer controls."
			}
		]
	},
	{
		id: 'coming-next',
		heading: 'Coming next',
		blurb: 'On our list, in rough priority order.',
		items: [
			{
				title: 'Calendar sync',
				description:
					'Bring your Google, Outlook, or Apple calendar events into Family Planz — research is underway.'
			}
		]
	}
];
