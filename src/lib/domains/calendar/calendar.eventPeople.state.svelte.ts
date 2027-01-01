/**
 * The "People" block's client state (#366): who is tagged on an Event, the
 * picker over everyone in Lodestone, and each tagged person's linked
 * documents. Changes show at once and roll back with a worded line if the
 * server refuses (never a bare alert).
 *
 * Doc: ./README.md#lodestone-people
 */
import type { CalendarApi } from './calendar.api';
import type { CalendarPersonDocumentWire } from './calendar.contract';

export type EventPeopleApi = Pick<
	CalendarApi,
	| 'getEventPeople'
	| 'setEventPeople'
	| 'getLodestonePeople'
	| 'getPersonDocuments'
	| 'addPersonDocument'
	| 'removePersonDocument'
>;

export interface TaggedPerson {
	readonly contactId: string;
	readonly name: string;
}

/** Candidates for the picker: not already tagged, matching the typed text, best first, capped. */
export function pickerMatches(
	everyone: readonly { readonly id: string; readonly name: string }[],
	tagged: readonly TaggedPerson[],
	typed: string,
	limit = 8
): { readonly id: string; readonly name: string }[] {
	const taken = new Set(tagged.map((person) => person.contactId));
	const needle = typed.trim().toLowerCase();
	return everyone
		.filter((person) => !taken.has(person.id))
		.filter((person) => needle === '' || person.name.toLowerCase().includes(needle))
		.sort((a, b) => {
			const aStarts = a.name.toLowerCase().startsWith(needle) ? 0 : 1;
			const bStarts = b.name.toLowerCase().startsWith(needle) ? 0 : 1;
			return aStarts - bStarts || a.name.localeCompare(b.name);
		})
		.slice(0, limit);
}

export class CalendarEventPeopleState {
	loading = $state(true);
	linked = $state(true);
	people = $state<TaggedPerson[]>([]);
	everyone = $state<{ id: string; name: string }[]>([]);
	everyoneLoaded = $state(false);
	saving = $state(false);
	message = $state<string | null>(null);
	/** Documents by contact id, loaded when a person is opened. */
	documents = $state<Record<string, CalendarPersonDocumentWire[]>>({});
	documentsBusy = $state<string | null>(null);

	constructor(
		private readonly api: EventPeopleApi,
		private readonly eventId: string
	) {}

	async load(): Promise<void> {
		this.loading = true;
		const result = await this.api.getEventPeople(this.eventId);
		this.loading = false;
		if (!result.ok) {
			this.message = result.error;
			return;
		}
		this.linked = result.data.linked !== false;
		this.people = result.data.people.map((person) => ({ ...person }));
	}

	async loadEveryone(): Promise<void> {
		if (this.everyoneLoaded) return;
		const result = await this.api.getLodestonePeople();
		if (!result.ok) {
			this.message = result.error;
			return;
		}
		this.everyone = result.data.people.map((person) => ({ ...person }));
		this.everyoneLoaded = true;
	}

	private async save(next: TaggedPerson[]): Promise<void> {
		const before = this.people;
		this.people = next;
		this.saving = true;
		this.message = null;
		const result = await this.api.setEventPeople(this.eventId, { people: next });
		this.saving = false;
		if (!result.ok) {
			this.people = before;
			this.message = result.error;
			return;
		}
		this.people = result.data.people.map((person) => ({ ...person }));
		this.message =
			result.data.synced === false
				? 'Saved here. Lodestone could not be reached, so it will get this at the next sync.'
				: null;
	}

	async add(person: { id: string; name: string }): Promise<void> {
		if (this.saving || this.people.some((p) => p.contactId === person.id)) return;
		await this.save([...this.people, { contactId: person.id, name: person.name }]);
	}

	async remove(contactId: string): Promise<void> {
		if (this.saving) return;
		await this.save(this.people.filter((person) => person.contactId !== contactId));
	}

	async loadDocuments(contactId: string): Promise<void> {
		this.documentsBusy = contactId;
		const result = await this.api.getPersonDocuments(contactId);
		this.documentsBusy = null;
		if (!result.ok) {
			this.message = result.error;
			return;
		}
		this.documents = { ...this.documents, [contactId]: [...result.data.documents] };
	}

	async addDocument(contactId: string, title: string, url: string): Promise<boolean> {
		this.documentsBusy = contactId;
		this.message = null;
		const result = await this.api.addPersonDocument(contactId, { title, url });
		this.documentsBusy = null;
		if (!result.ok) {
			this.message = result.error;
			return false;
		}
		this.documents = { ...this.documents, [contactId]: [...result.data.documents] };
		return true;
	}

	async removeDocument(contactId: string, documentId: string): Promise<void> {
		const before = this.documents[contactId] ?? [];
		this.documents = {
			...this.documents,
			[contactId]: before.filter((doc) => doc.id !== documentId)
		};
		const result = await this.api.removePersonDocument(contactId, documentId);
		if (!result.ok) {
			this.documents = { ...this.documents, [contactId]: before };
			this.message = result.error;
		}
	}
}
