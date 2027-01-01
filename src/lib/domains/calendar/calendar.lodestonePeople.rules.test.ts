import { describe, expect, it } from 'vitest';
import {
	dateFingerprint,
	decideReconcile,
	lodestoneCreateParams,
	lodestonePatchBody,
	moveToDay,
	type PeopleDateState
} from './calendar.lodestonePeople.rules';

const base: PeopleDateState = {
	title: 'Dinner with Sam',
	day: '2027-02-01',
	yearly: false,
	notes: null,
	contactIds: ['b', 'a']
};

describe('dateFingerprint', () => {
	it('ignores people order, repeats and padding', () => {
		const same = { ...base, title: '  Dinner with Sam ', contactIds: ['a', 'b', 'a'], notes: '' };
		expect(dateFingerprint(same)).toBe(dateFingerprint(base));
	});

	it.each([
		['title', { title: 'Lunch' }],
		['day', { day: '2027-02-02' }],
		['yearly', { yearly: true }],
		['notes', { notes: 'bring wine' }],
		['people', { contactIds: ['a'] }]
	])('changes when the %s changes', (_name, change) => {
		expect(dateFingerprint({ ...base, ...change })).not.toBe(dateFingerprint(base));
	});
});

describe('decideReconcile', () => {
	it('does nothing when neither side moved', () => {
		expect(decideReconcile({ base: 'x', local: 'x', remote: 'x' })).toBe('noop');
	});
	it('pushes a local edit', () => {
		expect(decideReconcile({ base: 'x', local: 'y', remote: 'x' })).toBe('push');
	});
	it('pulls a Lodestone edit', () => {
		expect(decideReconcile({ base: 'x', local: 'x', remote: 'z' })).toBe('pull');
	});
	it('lets Lodestone win when both moved', () => {
		expect(decideReconcile({ base: 'x', local: 'y', remote: 'z' })).toBe('pull');
	});
	it('does nothing when both moved to the same place', () => {
		expect(decideReconcile({ base: 'x', local: 'y', remote: 'y' })).toBe('noop');
	});
});

describe('Lodestone bodies', () => {
	it('creates with the source and external id when the server keeps them', () => {
		expect(lodestoneCreateParams({ eventId: 'e1', state: base, withSource: true })).toEqual({
			contactIds: ['b', 'a'],
			title: 'Dinner with Sam',
			kind: 'oneoff',
			date: '2027-02-01',
			recurring: false,
			source: 'familyplanz',
			externalId: 'e1'
		});
	});
	it('leaves source out for an older server', () => {
		const body = lodestoneCreateParams({ eventId: 'e1', state: base, withSource: false });
		expect(body).not.toHaveProperty('source');
		expect(body).not.toHaveProperty('externalId');
	});
	it('patches every field so cleared notes and removed people reach Lodestone', () => {
		expect(lodestonePatchBody({ ...base, contactIds: [] })).toEqual({
			title: 'Dinner with Sam',
			date: '2027-02-01',
			recurring: false,
			notes: '',
			contactIds: []
		});
	});
});

describe('moveToDay', () => {
	it('keeps the time of day and shifts the end the same days', () => {
		expect(
			moveToDay(
				{ start: '2027-02-01T18:30:00.000Z', end: '2027-02-01T20:00:00.000Z' },
				'2027-02-01',
				'2027-02-03'
			)
		).toEqual({ start: '2027-02-03T18:30:00.000Z', end: '2027-02-03T20:00:00.000Z' });
	});
	it('leaves an unmoved day alone', () => {
		const event = { start: '2027-02-01T18:30:00.000Z', end: null };
		expect(moveToDay(event, '2027-02-01', '2027-02-01')).toEqual(event);
	});
});
