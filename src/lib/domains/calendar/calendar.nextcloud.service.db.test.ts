/**
 * calendar nextcloud service: connect tries the login first and stores the app
 * password sealed, browse lists a folder with link addresses, the refusals, and
 * the network policy. Nextcloud is scripted on the kernel `Http` port.
 *
 * Doc: ./README.md#nextcloud
 */
import { describe, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { actorFromUser } from '$lib/kernel/ctx/actor';
import type { Db } from '$lib/kernel/db/database.server';
import { nextcloudConnections } from '$lib/kernel/db/tables.server';
import { createMemoryHttp } from '$lib/kernel/http/outboundHttp';
import { seedUser } from '$lib/kernel/testing/seedRows.server';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import {
	browseNextcloud,
	getNextcloud,
	NEXTCLOUD_COPY,
	removeNextcloud,
	saveNextcloud
} from './calendar.nextcloud.service.server';

const BASE = 'https://cloud.example.com';
const ROOT = `${BASE}/remote.php/dav/files/sam`;
const SECRET = 'app-pass-word-123';

const listing = (hrefs: string[]) =>
	`<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">${hrefs
		.map(
			(href, i) =>
				`<d:response><d:href>${href}</d:href><d:propstat><d:prop>${
					href.endsWith('/')
						? '<d:resourcetype><d:collection/></d:resourcetype>'
						: '<d:resourcetype/><d:getcontenttype>application/pdf</d:getcontenttype>'
				}<oc:fileid>${100 + i}</oc:fileid></d:prop></d:propstat></d:response>`
		)
		.join('')}</d:multistatus>`;

async function setup(db: Db, overrides: { allowPrivateNetworks?: boolean } = {}) {
	const http = createMemoryHttp();
	const ctx = { ...testCtx({ db, now: '2027-01-01T12:00:00.000Z', ...overrides }), http };
	const user = await seedUser(db);
	return { http, ctx, user, actor: actorFromUser(user, 'session') };
}

describe('saveNextcloud', () => {
	rollbackTest('tries the login, stores the password sealed and never returns it', async (db) => {
		const { http, ctx, user, actor } = await setup(db);
		http.reply(`${ROOT}`, { status: 207, body: listing(['/remote.php/dav/files/sam/']) });

		const view = await saveNextcloud(ctx, actor, {
			baseUrl: `${BASE}/`,
			username: 'sam',
			appPassword: SECRET
		});

		expect(view).toMatchObject({
			linked: true,
			baseUrl: BASE,
			username: 'sam',
			needsNewPassword: false
		});
		expect(JSON.stringify(view)).not.toContain(SECRET);
		const call = http.calls[0];
		expect(call?.method).toBe('PROPFIND');
		expect(call?.network).toEqual({ allowPrivate: false });
		expect(call?.headers?.Authorization).toBe(
			`Basic ${Buffer.from(`sam:${SECRET}`).toString('base64')}`
		);
		const [row] = await db
			.select()
			.from(nextcloudConnections)
			.where(eq(nextcloudConnections.userId, user.id));
		expect(row?.passwordCiphertext).not.toContain(SECRET);
		expect(row?.passwordCiphertext.startsWith('v1.')).toBe(true);
	});

	rollbackTest(
		'refuses a bad login, a non-Nextcloud answer, an unreachable server and a redirect',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			const body = { baseUrl: BASE, username: 'sam', appPassword: SECRET };
			http.reply(ROOT, { status: 401 });
			await expect(saveNextcloud(ctx, actor, body)).rejects.toMatchObject({
				message: NEXTCLOUD_COPY.badLogin
			});
			http.reply(ROOT, { status: 200, body: '<html></html>' });
			await expect(saveNextcloud(ctx, actor, body)).rejects.toMatchObject({
				message: NEXTCLOUD_COPY.notNextcloud
			});
			http.reply(ROOT, { status: 302 });
			await expect(saveNextcloud(ctx, actor, body)).rejects.toMatchObject({
				message: NEXTCLOUD_COPY.redirected
			});
			await expect(
				saveNextcloud(ctx, actor, { ...body, baseUrl: 'https://down.example.com' })
			).rejects.toMatchObject({ message: NEXTCLOUD_COPY.unreachable });
			await expect(
				saveNextcloud(ctx, actor, { baseUrl: BASE, username: '', appPassword: SECRET })
			).rejects.toMatchObject({ message: NEXTCLOUD_COPY.needsLogin });
			expect((await getNextcloud(ctx, actor)).linked).toBe(false);
		}
	);

	rollbackTest(
		'the public site refuses a home address; a self-hosted copy allows it',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			const home = { baseUrl: 'https://192.168.1.20', username: 'sam', appPassword: SECRET };
			await expect(saveNextcloud(ctx, actor, home)).rejects.toMatchObject({
				message: NEXTCLOUD_COPY.needsAddress
			});
			expect(http.calls).toHaveLength(0);

			const hosted = await setup(db, { allowPrivateNetworks: true });
			hosted.http.reply('https://192.168.1.20/remote.php/dav/files/sam', {
				status: 207,
				body: listing(['/remote.php/dav/files/sam/'])
			});
			expect((await saveNextcloud(hosted.ctx, hosted.actor, home)).linked).toBe(true);
			expect(hosted.http.calls[0]?.network).toEqual({ allowPrivate: true });
		}
	);

	rollbackTest('a saved connection keeps its password when none is pasted', async (db) => {
		const { http, ctx, actor } = await setup(db);
		http.reply(ROOT, { status: 207, body: listing(['/remote.php/dav/files/sam/']) });
		await saveNextcloud(ctx, actor, { baseUrl: BASE, username: 'sam', appPassword: SECRET });
		await saveNextcloud(ctx, actor, { baseUrl: BASE, username: 'sam', appPassword: null });
		expect(http.calls[1]?.headers?.Authorization).toBe(http.calls[0]?.headers?.Authorization);
		expect(await removeNextcloud(ctx, actor)).toEqual({ removed: true });
		expect((await getNextcloud(ctx, actor)).linked).toBe(false);
	});
});

describe('browseNextcloud', () => {
	rollbackTest('lists a folder with link addresses and a parent', async (db) => {
		const { http, ctx, actor } = await setup(db);
		http.reply(ROOT, { status: 207, body: listing(['/remote.php/dav/files/sam/']) });
		await saveNextcloud(ctx, actor, { baseUrl: BASE, username: 'sam', appPassword: SECRET });
		http.reply(`${ROOT}/Leases%202027`, {
			status: 207,
			body: listing([
				'/remote.php/dav/files/sam/Leases%202027/',
				'/remote.php/dav/files/sam/Leases%202027/Signed.pdf',
				'/remote.php/dav/files/sam/Leases%202027/Old/'
			])
		});

		const page = await browseNextcloud(ctx, actor, '/Leases 2027/');

		expect(page.path).toBe('/Leases 2027');
		expect(page.parent).toBe('');
		expect(page.entries.map((e) => [e.name, e.folder, e.url])).toEqual([
			['Old', true, `${BASE}/apps/files/?dir=%2FLeases%202027%2FOld`],
			['Signed.pdf', false, `${BASE}/f/101`]
		]);
		expect(JSON.stringify(page)).not.toContain(SECRET);
	});

	rollbackTest(
		'refuses a path that climbs, a missing folder and a person who is not connected',
		async (db) => {
			const { http, ctx, actor } = await setup(db);
			await expect(browseNextcloud(ctx, actor, '')).rejects.toMatchObject({ status: 404 });
			http.reply(ROOT, { status: 207, body: listing(['/remote.php/dav/files/sam/']) });
			await saveNextcloud(ctx, actor, { baseUrl: BASE, username: 'sam', appPassword: SECRET });
			await expect(browseNextcloud(ctx, actor, '/a/../b')).rejects.toMatchObject({
				message: NEXTCLOUD_COPY.badPath
			});
			http.reply(`${ROOT}/Gone`, { status: 404 });
			await expect(browseNextcloud(ctx, actor, '/Gone')).rejects.toMatchObject({
				message: NEXTCLOUD_COPY.folderGone
			});
		}
	);
});
