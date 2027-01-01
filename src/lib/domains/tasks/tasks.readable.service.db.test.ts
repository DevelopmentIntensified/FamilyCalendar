/**
 * tasks readable service against real Postgres: which of a set of Tasks the
 * actor may see (own, assigned, family; never a stranger's private one).
 * Doc: ./README.md#how-to-test
 */
import { describe, expect } from 'vitest';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { addMember, seedTask, seedTaskFamily } from './tasks.fixtures.server';
import { listReadableTasks } from './tasks.readable.service.server';

describe('listReadableTasks', () => {
	rollbackTest('returns own and family Tasks, drops strangers` and private ones', async (db) => {
		const mia = await seedUser(db);
		const sam = await seedUser(db);
		const eve = await seedUser(db);
		const family = await seedTaskFamily(db);
		await addMember(db, mia.id, family.id);
		await addMember(db, sam.id, family.id);
		const own = await seedTask(db, { title: 'own', userId: mia.id });
		const shared = await seedTask(db, { title: 'shared', userId: sam.id, familyId: family.id });
		const priv = await seedTask(db, {
			title: 'priv',
			userId: sam.id,
			familyId: family.id,
			visibility: 'private'
		});
		const stranger = await seedTask(db, { title: 'stranger', userId: eve.id });
		const ctx = testCtx({ db });
		const rows = await listReadableTasks(ctx, actorFromUser(mia, 'session'), [
			own.id,
			shared.id,
			priv.id,
			stranger.id,
			'nope'
		]);
		expect(rows.map((r) => r.title).sort()).toEqual(['own', 'shared']);
	});
});
