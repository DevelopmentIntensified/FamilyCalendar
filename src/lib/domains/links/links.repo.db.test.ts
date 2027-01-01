/**
 * links repo against real Postgres: the canonical-pair unique index, the
 * and the either-side read. Doc: ./README.md#how-to-test
 */
import { describe, expect } from 'vitest';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedTask } from '$lib/domains/tasks/tasks.fixtures.server';
import { canonicalPair } from './links.rules';
import { countLinksFor, findLinkByPair, insertLink, listLinkRowsFor } from './links.repo.server';

describe('links repo', () => {
	rollbackTest('stores a pair once and reads it from either end', async (db) => {
		const mia = await seedUser(db);
		const task = await seedTask(db, { title: 'T', userId: mia.id });
		const pair = canonicalPair({ kind: 'task', id: task.id }, { kind: 'event', id: 'e1' });
		const first = await insertLink(db, { pair, createdBy: mia.id });
		expect(first).not.toBeNull();
		expect(await insertLink(db, { pair, createdBy: mia.id })).toBeNull();
		expect((await findLinkByPair(db, pair))?.id).toBe(first?.id);
		expect(await listLinkRowsFor(db, { kind: 'event', id: 'e1' })).toHaveLength(1);
		expect(await countLinksFor(db, { kind: 'task', id: task.id })).toBe(1);
	});
});
