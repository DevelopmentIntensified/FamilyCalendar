import { describe, expect, it, vi } from 'vitest';
import { CalendarEventPeopleState, pickerMatches } from './calendar.eventPeople.state.svelte';

const everyone = [
	{ id: 'a', name: 'Sam Lee' },
	{ id: 'b', name: 'Pat Kim' },
	{ id: 'c', name: 'Samantha Fox' }
];

describe('pickerMatches', () => {
	it('hides tagged people, filters by what is typed and puts prefix matches first', () => {
		const tagged = [{ contactId: 'b', name: 'Pat Kim' }];
		expect(pickerMatches(everyone, tagged, '').map((p) => p.id)).toEqual(['a', 'c']);
		expect(pickerMatches(everyone, tagged, 'sam').map((p) => p.id)).toEqual(['a', 'c']);
		expect(pickerMatches(everyone, [], 'kim').map((p) => p.id)).toEqual(['b']);
	});
});

function fakeApi(over: Record<string, unknown> = {}) {
	return {
		getEventPeople: vi.fn(async () => ({ ok: true as const, data: { people: [], linked: true } })),
		setEventPeople: vi.fn(async (_id: string, body: { people: unknown[] }) => ({
			ok: true as const,
			data: { people: body.people, synced: true }
		})),
		getLodestonePeople: vi.fn(async () => ({ ok: true as const, data: { people: everyone } })),
		getPersonDocuments: vi.fn(async () => ({ ok: true as const, data: { documents: [] } })),
		addPersonDocument: vi.fn(async () => ({
			ok: true as const,
			data: { documents: [{ id: 'd', title: 'Lease', url: 'https://x.example' }] }
		})),
		removePersonDocument: vi.fn(async () => ({ ok: true as const, data: { documents: [] } })),
		...over
	} as never;
}

describe('CalendarEventPeopleState', () => {
	it('tags at once and keeps the server answer', async () => {
		const model = new CalendarEventPeopleState(fakeApi(), 'e1');
		await model.load();
		const saving = model.add({ id: 'a', name: 'Sam Lee' });
		expect(model.people).toEqual([{ contactId: 'a', name: 'Sam Lee' }]);
		await saving;
		expect(model.saving).toBe(false);
		expect(model.message).toBeNull();
	});

	it('rolls back and words the refusal', async () => {
		const api = fakeApi({
			setEventPeople: vi.fn(async () => ({
				ok: false as const,
				error: 'Lodestone is not linked yet.'
			}))
		});
		const model = new CalendarEventPeopleState(api, 'e1');
		await model.add({ id: 'a', name: 'Sam Lee' });
		expect(model.people).toEqual([]);
		expect(model.message).toBe('Lodestone is not linked yet.');
	});

	it('says when Lodestone has not got the change yet', async () => {
		const api = fakeApi({
			setEventPeople: vi.fn(async (_id: string, body: { people: unknown[] }) => ({
				ok: true as const,
				data: { people: body.people, synced: false }
			}))
		});
		const model = new CalendarEventPeopleState(api, 'e1');
		await model.add({ id: 'a', name: 'Sam Lee' });
		expect(model.message).toContain('next sync');
		expect(model.people).toHaveLength(1);
	});

	it('adds and removes a document, rolling a failed remove back', async () => {
		const model = new CalendarEventPeopleState(fakeApi(), 'e1');
		expect(await model.addDocument('a', 'Lease', 'https://x.example')).toBe(true);
		expect(model.documents['a']).toHaveLength(1);
		const failing = new CalendarEventPeopleState(
			fakeApi({
				removePersonDocument: vi.fn(async () => ({ ok: false as const, error: 'nope' }))
			}),
			'e1'
		);
		await failing.addDocument('a', 'Lease', 'https://x.example');
		await failing.removeDocument('a', 'd');
		expect(failing.documents['a']).toHaveLength(1);
		expect(failing.message).toBe('nope');
	});
});
