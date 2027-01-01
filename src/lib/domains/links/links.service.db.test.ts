/**
 * links services against real Postgres: link a Task to an Event, a Grocery
 * Item and a Bill, both directions, idempotency, the access rules, and the
 * delete triggers of migration 030. Every test runs in `rollbackTest`.
 *
 * Doc: ./README.md#how-to-test
 */
import { describe, expect } from 'vitest';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import { entityLinks, events, groceryItems, tasks } from '$lib/kernel/db/tables.server';
import { eq } from 'drizzle-orm';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import { seedGroceryItem } from '$lib/domains/groceries/groceries.fixtures.server';
import { connectBudget } from '$lib/domains/budget/index.server';
import { addMember, seedTask, seedTaskFamily } from '$lib/domains/tasks/tasks.fixtures.server';
import {
	addLink,
	completeTasksOfCheckedItem,
	listLinks,
	moveFollowingTasks,
	removeLink,
	setLinkFollowsDate
} from './links.service.server';

const NOW = '2026-03-01T09:00:00.000Z';

async function seedEvent(db: Parameters<typeof seedTask>[0], ownerId: string, title = 'Dentist') {
	const [row] = await db.insert(events).values({ ownerId, title, start: NOW }).returning();
	return row;
}

const BUDGET = 'https://budget.example.com';

/** Bills live in Budget: connect the user to a scripted Budget that knows one bill. */
async function seedBill(
	ctx: ReturnType<typeof testCtx>,
	userId: string,
	user: Parameters<typeof actorFromUser>[0],
	connect = true
) {
	const bill = {
		id: 'electric:2026-03',
		title: 'Electric',
		amount: 120,
		dueDate: '2026-03-10',
		category: 'Utilities',
		manual: false,
		paid: false,
		paidOn: null,
		paidAmount: null,
		overdue: false
	};
	void userId;
	ctx.http.reply(`${BUDGET}/api/integrations/bills`, { body: JSON.stringify({ bills: [bill] }) });
	ctx.http.reply(
		`${BUDGET}/api/integrations/bills?from=2026-03-01&to=2026-03-31&today=2026-03-01&includePaid=true`,
		{ body: JSON.stringify({ bills: [bill] }) }
	);
	if (connect) {
		await connectBudget(ctx, actorFromUser(user, 'session'), {
			baseUrl: BUDGET,
			token: 'lbt_abcdefghijklmnop'
		});
	}
	return bill;
}

describe('addLink / listLinks', () => {
	rollbackTest(
		'links a Task to an Event, a Grocery Item and a Bill and lists them from both ends',
		async (db) => {
			const mia = await seedUser(db);
			const actor = actorFromUser(mia, 'session');
			const ctx = testCtx({ db, now: NOW });
			const task = await seedTask(db, { title: 'Party prep', userId: mia.id });
			const event = await seedEvent(db, mia.id, 'Birthday');
			const item = await seedGroceryItem(db, { userId: mia.id, name: 'Balloons' });
			const bill = await seedBill(ctx, mia.id, mia);

			const one = await addLink(ctx, actor, {
				x: { kind: 'task', id: task.id },
				y: { kind: 'event', id: event.id }
			});
			expect(one.created).toBe(true);
			expect(one.link.other).toMatchObject({ kind: 'event', title: 'Birthday' });
			await addLink(ctx, actor, {
				x: { kind: 'grocery_item', id: item.id },
				y: { kind: 'task', id: task.id }
			});
			await addLink(ctx, actor, {
				x: { kind: 'task', id: task.id },
				y: { kind: 'bill', id: bill.id }
			});

			const fromTask = await listLinks(ctx, actor, { kind: 'task', id: task.id });
			expect(fromTask.map((l) => l.other.kind).sort()).toEqual(['bill', 'event', 'grocery_item']);
			expect(fromTask.find((l) => l.other.kind === 'bill')?.other.amountCents).toBe(12000);

			const fromEvent = await listLinks(ctx, actor, { kind: 'event', id: event.id });
			expect(fromEvent).toHaveLength(1);
			expect(fromEvent[0].other).toMatchObject({
				kind: 'task',
				id: task.id,
				title: 'Party prep',
				done: false
			});
		}
	);

	rollbackTest('is idempotent in either direction', async (db) => {
		const mia = await seedUser(db);
		const actor = actorFromUser(mia, 'session');
		const ctx = testCtx({ db, now: NOW });
		const task = await seedTask(db, { title: 'T', userId: mia.id });
		const event = await seedEvent(db, mia.id);
		const first = await addLink(ctx, actor, {
			x: { kind: 'task', id: task.id },
			y: { kind: 'event', id: event.id }
		});
		const again = await addLink(ctx, actor, {
			x: { kind: 'event', id: event.id },
			y: { kind: 'task', id: task.id }
		});
		expect(again.created).toBe(false);
		expect(again.link.id).toBe(first.link.id);
		expect(await db.select().from(entityLinks)).toHaveLength(1);
	});

	rollbackTest('refuses a self link, two Tasks and a pair with no Task', async (db) => {
		const mia = await seedUser(db);
		const actor = actorFromUser(mia, 'session');
		const ctx = testCtx({ db, now: NOW });
		const a = await seedTask(db, { title: 'A', userId: mia.id });
		const b = await seedTask(db, { title: 'B', userId: mia.id });
		const event = await seedEvent(db, mia.id);
		const bill = await seedBill(ctx, mia.id, mia);
		await expect(
			addLink(ctx, actor, { x: { kind: 'task', id: a.id }, y: { kind: 'task', id: a.id } })
		).rejects.toMatchObject({ code: 'invalid' });
		await expect(
			addLink(ctx, actor, { x: { kind: 'task', id: a.id }, y: { kind: 'task', id: b.id } })
		).rejects.toMatchObject({ code: 'invalid' });
		await expect(
			addLink(ctx, actor, { x: { kind: 'event', id: event.id }, y: { kind: 'bill', id: bill.id } })
		).rejects.toMatchObject({ code: 'invalid' });
	});

	rollbackTest('keeps other people`s Tasks, Events, items and Bills out of reach', async (db) => {
		const mia = await seedUser(db);
		const eve = await seedUser(db);
		const actor = actorFromUser(mia, 'session');
		const ctx = testCtx({ db, now: NOW });
		const mine = await seedTask(db, { title: 'Mine', userId: mia.id });
		const hers = await seedTask(db, { title: 'Hers', userId: eve.id, visibility: 'private' });
		const herEvent = await seedEvent(db, eve.id);
		const herItem = await seedGroceryItem(db, { userId: eve.id });
		const herBill = await seedBill(ctx, eve.id, eve, false);

		await expect(
			addLink(ctx, actor, {
				x: { kind: 'task', id: hers.id },
				y: { kind: 'event', id: (await seedEvent(db, mia.id)).id }
			})
		).rejects.toMatchObject({ code: 'forbidden' });
		for (const other of [
			{ kind: 'event', id: herEvent.id },
			{ kind: 'grocery_item', id: herItem.id },
			{ kind: 'bill', id: herBill.id },
			{ kind: 'event', id: 'missing' }
		] as const) {
			await expect(
				addLink(ctx, actor, { x: { kind: 'task', id: mine.id }, y: other })
			).rejects.toMatchObject({
				code: expect.stringMatching(/notFound|forbidden/)
			});
		}
	});

	rollbackTest('a Bill is only visible through its owner`s own Budget', async (db) => {
		const mia = await seedUser(db);
		const sam = await seedUser(db);
		const family = await seedTaskFamily(db);
		await addMember(db, mia.id, family.id);
		await addMember(db, sam.id, family.id);
		const ctx = testCtx({ db, now: NOW });
		const task = await seedTask(db, { title: 'Pay rent', userId: mia.id, familyId: family.id });
		const bill = await seedBill(ctx, mia.id, mia);
		await addLink(ctx, actorFromUser(mia, 'session'), {
			x: { kind: 'task', id: task.id },
			y: { kind: 'bill', id: bill.id }
		});
		// A Bill is the person's own Budget: a family member without it sees nothing.
		await expect(
			listLinks(ctx, actorFromUser(sam, 'session'), { kind: 'bill', id: bill.id })
		).rejects.toMatchObject({ code: 'notFound' });
		const mine = await listLinks(ctx, actorFromUser(mia, 'session'), { kind: 'bill', id: bill.id });
		expect(mine.map((l) => l.other.title)).toEqual(['Pay rent']);
	});
});

describe('removeLink and the delete triggers', () => {
	rollbackTest('removing a link keeps both items; a stranger cannot remove it', async (db) => {
		const mia = await seedUser(db);
		const eve = await seedUser(db);
		const ctx = testCtx({ db, now: NOW });
		const task = await seedTask(db, { title: 'T', userId: mia.id });
		const event = await seedEvent(db, mia.id);
		const { link } = await addLink(ctx, actorFromUser(mia, 'session'), {
			x: { kind: 'task', id: task.id },
			y: { kind: 'event', id: event.id }
		});
		await expect(
			removeLink(ctx, actorFromUser(eve, 'session'), { linkId: link.id })
		).rejects.toMatchObject({ code: 'notFound' });
		await removeLink(ctx, actorFromUser(mia, 'session'), { linkId: link.id });
		expect(await db.select().from(entityLinks)).toHaveLength(0);
		expect(await db.select().from(tasks).where(eq(tasks.id, task.id))).toHaveLength(1);
		expect(await db.select().from(events).where(eq(events.id, event.id))).toHaveLength(1);
	});

	rollbackTest('deleting either side deletes the link and never the other side', async (db) => {
		const mia = await seedUser(db);
		const actor = actorFromUser(mia, 'session');
		const ctx = testCtx({ db, now: NOW });
		const task = await seedTask(db, { title: 'T', userId: mia.id });
		const task2 = await seedTask(db, { title: 'T2', userId: mia.id });
		const item = await seedGroceryItem(db, { userId: mia.id });
		const bill = await seedBill(ctx, mia.id, mia);
		await addLink(ctx, actor, {
			x: { kind: 'task', id: task.id },
			y: { kind: 'grocery_item', id: item.id }
		});
		await addLink(ctx, actor, {
			x: { kind: 'task', id: task2.id },
			y: { kind: 'bill', id: bill.id }
		});

		await db.delete(groceryItems).where(eq(groceryItems.id, item.id));
		await db.delete(tasks).where(eq(tasks.id, task2.id));
		expect(await db.select().from(entityLinks)).toHaveLength(0);
		expect(await db.select().from(tasks).where(eq(tasks.id, task.id))).toHaveLength(1);
	});
});

describe('completeTasksOfCheckedItem', () => {
	rollbackTest('completes a Task only when every linked shopping item is checked', async (db) => {
		const mia = await seedUser(db);
		const actor = actorFromUser(mia, 'session');
		const ctx = testCtx({ db, now: NOW });
		const task = await seedTask(db, { title: 'Party prep', userId: mia.id });
		const a = await seedGroceryItem(db, { userId: mia.id, name: 'Balloons' });
		const b = await seedGroceryItem(db, { userId: mia.id, name: 'Cake' });
		for (const item of [a, b]) {
			await addLink(ctx, actor, {
				x: { kind: 'task', id: task.id },
				y: { kind: 'grocery_item', id: item.id }
			});
		}

		await db.update(groceryItems).set({ checkedAt: NOW }).where(eq(groceryItems.id, a.id));
		expect(await completeTasksOfCheckedItem(ctx, actor, a.id)).toEqual([]);

		await db.update(groceryItems).set({ checkedAt: NOW }).where(eq(groceryItems.id, b.id));
		expect(await completeTasksOfCheckedItem(ctx, actor, b.id)).toEqual([task.id]);
		const [row] = await db.select().from(tasks).where(eq(tasks.id, task.id));
		expect(row.completedAt).not.toBeNull();
		// A second check-off never toggles the Task back open.
		expect(await completeTasksOfCheckedItem(ctx, actor, b.id)).toEqual([]);
	});
});

describe('date follow', () => {
	rollbackTest(
		'a following Task takes the Event start now and when it moves; others do not',
		async (db) => {
			const mia = await seedUser(db);
			const actor = actorFromUser(mia, 'session');
			const ctx = testCtx({ db, now: NOW });
			const event = await seedEvent(db, mia.id, 'Recital');
			const follower = await seedTask(db, { title: 'Bring flowers', userId: mia.id });
			const bystander = await seedTask(db, { title: 'Stretch', userId: mia.id });
			const item = await seedGroceryItem(db, { userId: mia.id });
			const a = await addLink(ctx, actor, {
				x: { kind: 'task', id: follower.id },
				y: { kind: 'event', id: event.id }
			});
			await addLink(ctx, actor, {
				x: { kind: 'task', id: bystander.id },
				y: { kind: 'event', id: event.id }
			});
			const groceryLink = await addLink(ctx, actor, {
				x: { kind: 'task', id: follower.id },
				y: { kind: 'grocery_item', id: item.id }
			});

			await expect(
				setLinkFollowsDate(ctx, actor, { linkId: groceryLink.link.id, followDate: true })
			).rejects.toMatchObject({ code: 'invalid' });

			const wire = await setLinkFollowsDate(ctx, actor, { linkId: a.link.id, followDate: true });
			expect(wire.followDate).toBe(true);
			const due = async (id: string) =>
				(await db.select().from(tasks).where(eq(tasks.id, id)))[0].dueDate;
			expect(new Date((await due(follower.id)) as string).toISOString()).toBe(NOW);

			const moved = '2026-03-05T15:00:00.000Z';
			expect(await moveFollowingTasks(ctx, event.id, moved)).toEqual([follower.id]);
			expect(new Date((await due(follower.id)) as string).toISOString()).toBe(moved);
			expect(await due(bystander.id)).toBeNull();

			await setLinkFollowsDate(ctx, actor, { linkId: a.link.id, followDate: false });
			expect(await moveFollowingTasks(ctx, event.id, NOW)).toEqual([]);
		}
	);

	rollbackTest(
		'a stranger cannot switch a link, and a completed Task keeps its date',
		async (db) => {
			const mia = await seedUser(db);
			const eve = await seedUser(db);
			const ctx = testCtx({ db, now: NOW });
			const event = await seedEvent(db, mia.id);
			const task = await seedTask(db, {
				title: 'T',
				userId: mia.id,
				completedAt: NOW,
				dueDate: '2026-01-01T00:00:00.000Z'
			});
			const { link } = await addLink(ctx, actorFromUser(mia, 'session'), {
				x: { kind: 'task', id: task.id },
				y: { kind: 'event', id: event.id }
			});
			await expect(
				setLinkFollowsDate(ctx, actorFromUser(eve, 'session'), {
					linkId: link.id,
					followDate: true
				})
			).rejects.toMatchObject({ code: 'notFound' });
			await setLinkFollowsDate(ctx, actorFromUser(mia, 'session'), {
				linkId: link.id,
				followDate: true
			});
			expect(await moveFollowingTasks(ctx, event.id, '2026-05-01T00:00:00.000Z')).toEqual([]);
		}
	);
});
