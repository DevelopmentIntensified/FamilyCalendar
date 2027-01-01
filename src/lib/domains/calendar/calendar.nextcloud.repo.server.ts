/**
 * calendar nextcloud repo: the one `nextcloud_connections` row per person.
 *
 * Same rules as calendar.repo.server.ts: `db` first, no authorization, no
 * clock (the caller passes `now`), "not found" is `null`.
 *
 * Doc: ./README.md#nextcloud
 */
import { eq } from 'drizzle-orm';
import type { Db } from '$lib/kernel/db/database.server';
import { nextcloudConnections, type NextcloudConnectionRecord } from '$lib/kernel/db/tables.server';

export async function findNextcloudConnection(
	db: Db,
	userId: string
): Promise<NextcloudConnectionRecord | null> {
	const [row] = await db
		.select()
		.from(nextcloudConnections)
		.where(eq(nextcloudConnections.userId, userId))
		.limit(1);
	return row ?? null;
}

/** Create or replace the person's connection; `checkedAt` stamps the successful check. */
export async function upsertNextcloudConnection(
	db: Db,
	values: {
		readonly userId: string;
		readonly baseUrl: string;
		readonly username: string;
		readonly passwordCiphertext: string;
		readonly checkedAt: string;
	}
): Promise<void> {
	const { checkedAt, ...columns } = values;
	await db
		.insert(nextcloudConnections)
		.values({ ...columns, lastCheckedAt: checkedAt })
		.onConflictDoUpdate({
			target: nextcloudConnections.userId,
			set: {
				baseUrl: columns.baseUrl,
				username: columns.username,
				passwordCiphertext: columns.passwordCiphertext,
				lastCheckedAt: checkedAt
			}
		});
}

export async function deleteNextcloudConnection(db: Db, userId: string): Promise<number> {
	const removed = await db
		.delete(nextcloudConnections)
		.where(eq(nextcloudConnections.userId, userId))
		.returning({ userId: nextcloudConnections.userId });
	return removed.length;
}

export async function markNextcloudChecked(db: Db, userId: string, at: string): Promise<void> {
	await db
		.update(nextcloudConnections)
		.set({ lastCheckedAt: at })
		.where(eq(nextcloudConnections.userId, userId));
}
