/**
 * calendar nextcloud repo: one connection per person, replaced on reconnect.
 *
 * Doc: ./README.md#nextcloud
 */
import { describe, expect } from 'vitest';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import {
	deleteNextcloudConnection,
	findNextcloudConnection,
	markNextcloudChecked,
	upsertNextcloudConnection
} from './calendar.nextcloud.repo.server';

describe('nextcloud connection', () => {
	rollbackTest('upserts one per person, stamps a check and deletes', async (db) => {
		const user = await seedUser(db);
		const base = {
			userId: user.id,
			baseUrl: 'https://c.example.com',
			username: 'sam',
			passwordCiphertext: 'v1.x',
			checkedAt: '2027-01-01T00:00:00.000Z'
		};
		await upsertNextcloudConnection(db, base);
		await upsertNextcloudConnection(db, { ...base, username: 'sam2', passwordCiphertext: 'v1.y' });
		const row = await findNextcloudConnection(db, user.id);
		expect(row).toMatchObject({ username: 'sam2', passwordCiphertext: 'v1.y' });
		await markNextcloudChecked(db, user.id, '2027-01-02T00:00:00.000Z');
		expect(
			new Date((await findNextcloudConnection(db, user.id))!.lastCheckedAt!).toISOString()
		).toBe('2027-01-02T00:00:00.000Z');
		expect(await deleteNextcloudConnection(db, user.id)).toBe(1);
		expect(await findNextcloudConnection(db, user.id)).toBeNull();
	});
});
