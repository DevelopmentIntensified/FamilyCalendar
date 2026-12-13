/**
 * Birthday convention and the Lodestone mapping: plain input → output tables.
 *
 * Doc: ./README.md#lodestone-link
 */
import { describe, expect, it } from 'vitest';
import {
	birthdayNameIn,
	birthdayPersonOf,
	birthdayTitle,
	lodestoneEventDraft,
	matchLodestonePerson,
	nameMatchKey,
	normalizeLodestoneUrl,
	planLodestonePull,
	planLodestonePush,
	type LodestoneDate,
	type LodestonePerson
} from './calendar.birthday.rules';

describe('birthday titles', () => {
	it.each([
		["Sam's birthday", 'Sam'],
		['Sam Lee’s Birthday', 'Sam Lee'],
		["James' birthday", 'James'],
		["🎂 Grandma's bday!", 'Grandma'],
		['Birthday: Ana', 'Ana'],
		['Birthday - Ana', 'Ana'],
		['Mom birthday', 'Mom']
	])('%s names %s', (title, name) => {
		expect(birthdayNameIn(title)).toBe(name);
	});

	it.each([
		["Sam's birthday party"],
		['Birthday'],
		['My birthday'],
		['Happy birthday'],
		['Dentist'],
		['']
	])('%s is not one person’s birthday', (title) => {
		expect(birthdayNameIn(title)).toBeNull();
	});

	it('round-trips and compares loosely', () => {
		expect(birthdayNameIn(birthdayTitle('Zoë Smith'))).toBe('Zoë Smith');
		expect(nameMatchKey('zoe  SMITH')).toBe(nameMatchKey('Zoë Smith'));
	});

	it('needs a yearly all-day series', () => {
		const base = {
			title: "Sam's birthday",
			allDay: true,
			recurrenceFrequency: 'yearly',
			recurrenceInterval: 1
		};
		expect(birthdayPersonOf(base)).toBe('Sam');
		expect(birthdayPersonOf({ ...base, allDay: false })).toBeNull();
		expect(birthdayPersonOf({ ...base, recurrenceFrequency: null })).toBeNull();
		expect(birthdayPersonOf({ ...base, recurrenceInterval: 2 })).toBeNull();
		expect(birthdayPersonOf({ ...base, recurrenceInterval: null })).toBe('Sam');
	});
});

const sarah: LodestonePerson = { id: 'p_sarah', name: 'Sarah Chen', aliases: ['Sarah'] };
const dad: LodestonePerson = { id: 'p_dad', name: 'Dad', aliases: ['Robert Miles'] };
const mom: LodestonePerson = { id: 'p_mom', name: 'Mom', aliases: ['Ellen'] };

function date(partial: Partial<LodestoneDate> & { id: string }): LodestoneDate {
	return {
		title: 'Birthday',
		kind: 'birthday',
		date: '2027-03-14T12:00:00.000Z',
		recurring: true,
		contacts: [],
		...partial
	};
}

describe('Lodestone dates as Events', () => {
	it('a one-person birthday reads as that person’s birthday', () => {
		expect(
			lodestoneEventDraft(date({ id: 'e1', contacts: [sarah], notes: 'Loves coffee' }))
		).toEqual({
			title: "Sarah Chen's birthday",
			day: '2027-03-14',
			yearly: true,
			description: 'Loves coffee'
		});
	});

	it('other dates keep their title and gain the people it does not name', () => {
		expect(
			lodestoneEventDraft(
				date({ id: 'e2', kind: 'anniversary', title: 'Wedding anniversary', contacts: [dad, mom] })
			)
		).toMatchObject({ title: 'Wedding anniversary (Dad & Mom)', yearly: true });
		expect(
			lodestoneEventDraft(
				date({
					id: 'e3',
					kind: 'oneoff',
					title: "Sarah's mum's surgery",
					recurring: false,
					contacts: [sarah]
				})
			)
		).toMatchObject({ title: "Sarah's mum's surgery", yearly: false });
	});

	it('an unreadable date is null', () => {
		expect(lodestoneEventDraft(date({ id: 'e4', date: 'soon' }))).toBeNull();
	});
});

describe('matching a Lodestone person', () => {
	const people = [
		sarah,
		dad,
		mom,
		{ id: 'p_x', name: 'Sam', aliases: [] },
		{ id: 'p_y', name: 'Sam', aliases: [] }
	];
	it.each([
		['sarah chen', 'p_sarah'],
		['Sarah', 'p_sarah'],
		['Robert Miles', 'p_dad'],
		['Sam', null],
		['Sar', null]
	])('%s → %s', (name, id) => {
		expect(matchLodestonePerson(name, people)?.id ?? null).toBe(id);
	});

	it('ignores archived people', () => {
		expect(matchLodestonePerson('Dad', [{ ...dad, archived: true }])).toBeNull();
	});
});

describe('planLodestonePull', () => {
	it('adds new dates, refreshes linked ones and skips the rest', () => {
		const plan = planLodestonePull({
			dates: [
				date({ id: 'e1', contacts: [sarah] }),
				date({ id: 'e2', contacts: [dad] }),
				date({ id: 'e3', contacts: [mom] }),
				date({ id: 'e4', contacts: [mom] }),
				date({ id: 'e5', kind: 'anniversary', title: 'Anniversary', contacts: [dad, mom] }),
				date({ id: 'e6', contacts: [sarah] }),
				date({ id: 'e7', date: '???' })
			],
			links: [
				{ lodestoneEventId: 'e2', eventId: 'ev2', direction: 'in' },
				{ lodestoneEventId: 'e3', eventId: null, direction: 'in' },
				{ lodestoneEventId: 'e4', eventId: 'ev4', direction: 'out' }
			],
			calendarBirthdayKeys: new Set()
		});
		expect(plan.add.map((row) => row.lodestoneId)).toEqual(['e1', 'e5']);
		expect(plan.refresh).toEqual([
			{
				lodestoneId: 'e2',
				eventId: 'ev2',
				draft: expect.objectContaining({ title: "Dad's birthday" })
			}
		]);
		// e3 deleted in FamilyPlanz, e4 came from FamilyPlanz, e6 a second Sarah birthday, e7 unreadable
		expect(plan.skipped).toBe(4);
	});

	it('leaves a birthday the calendar already has by name', () => {
		const plan = planLodestonePull({
			dates: [date({ id: 'e1', contacts: [sarah] })],
			links: [],
			calendarBirthdayKeys: new Set([nameMatchKey('sarah chen')])
		});
		expect(plan.add).toEqual([]);
		expect(plan.skipped).toBe(1);
		const byAlias = planLodestonePull({
			dates: [date({ id: 'e1', contacts: [sarah] })],
			links: [],
			calendarBirthdayKeys: new Set([nameMatchKey('Sarah')])
		});
		expect(byAlias.add).toEqual([]);
	});
});

describe('planLodestonePush', () => {
	it('adds a birthday to the matching person who has none', () => {
		const plan = planLodestonePush({
			birthdays: [
				{ eventId: 'b1', name: 'Mom', day: '1960-05-02' },
				{ eventId: 'b2', name: 'Sarah', day: '2000-03-14' },
				{ eventId: 'b3', name: 'Nobody', day: '2000-01-01' },
				{ eventId: 'b4', name: 'Dad', day: '2000-07-07' },
				{ eventId: 'b5', name: 'Ellen', day: '1960-05-02' }
			],
			people: [sarah, dad, mom],
			dates: [date({ id: 'e1', contacts: [sarah] })],
			links: [{ lodestoneEventId: 'e9', eventId: 'b4', direction: 'in' }]
		});
		expect(plan.create).toEqual([
			{ eventId: 'b1', personId: 'p_mom', name: 'Mom', day: '1960-05-02' }
		]);
		expect(plan.unmatched).toEqual(['Nobody']);
		// Sarah has one, Dad's came from Lodestone, Ellen is Mom (already added this run)
		expect(plan.skipped).toBe(3);
	});
});

describe('normalizeLodestoneUrl', () => {
	it.each([
		['https://crm.example.com/', false, 'https://crm.example.com'],
		['https://crm.example.com/lodestone/', false, 'https://crm.example.com/lodestone'],
		['http://localhost:4321', true, 'http://localhost:4321'],
		['http://crm.example.com', false, null],
		['https://user:pw@crm.example.com', false, null],
		['not a url', false, null]
	])('%s (http %s) → %s', (raw, allowHttp, out) => {
		expect(normalizeLodestoneUrl(raw, allowHttp)).toBe(out);
	});
});
