/**
 * calendar lodestone client: the sealed token, the status a refusal reads as,
 * and a date list that says when it did not reach its end (#366).
 *
 * Doc: ./README.md#lodestone-link
 */
import { describe, expect } from 'vitest';
import { createMemoryHttp } from '$lib/kernel/http/outboundHttp';
import { testCtx } from '$lib/kernel/testing/testCtx.server';
import { rollbackTest } from '$lib/kernel/testing/testDb.server';
import {
	LodestoneError,
	lodestoneClient,
	openToken,
	readAllDates,
	sealToken
} from './calendar.lodestoneClient.service.server';

const BASE = 'https://crm.example.com';

describe('lodestone client', () => {
	rollbackTest('seals a token so only this server secret opens it', async (db) => {
		const ctx = testCtx({ db, now: '2027-01-01T00:00:00.000Z' });
		const sealed = sealToken(ctx, 'tok');
		expect(sealed).not.toContain('tok');
		expect(openToken(ctx, sealed)).toBe('tok');
		expect(openToken(ctx, 'v1.bad.bad.bad')).toBeNull();
	});

	rollbackTest('reads 401 as a refused token and a down server as unreachable', async (db) => {
		const http = createMemoryHttp();
		const ctx = { ...testCtx({ db, now: '2027-01-01T00:00:00.000Z' }), http };
		const client = lodestoneClient(ctx, BASE, 'tok');
		http.reply(`${BASE}/api/agent/x`, { status: 401 });
		await expect(client.send('GET', '/x')).rejects.toMatchObject({ problem: 'tokenRefused' });
		await expect(client.send('GET', '/nothing')).rejects.toBeInstanceOf(LodestoneError);
		await expect(client.send('GET', '/nothing')).rejects.toMatchObject({ problem: 'unreachable' });
	});

	rollbackTest('says the list is incomplete when the pages never end', async (db) => {
		const http = createMemoryHttp();
		const ctx = { ...testCtx({ db, now: '2027-01-01T00:00:00.000Z' }), http };
		const client = lodestoneClient(ctx, BASE, 'tok');
		const page = { events: [], nextCursor: 'more' };
		http.reply(`${BASE}/api/agent/events?limit=500`, { body: JSON.stringify(page) });
		http.reply(`${BASE}/api/agent/events?limit=500&cursor=more`, { body: JSON.stringify(page) });
		expect((await readAllDates(client)).complete).toBe(false);

		http.reply(`${BASE}/api/agent/events?limit=500`, {
			body: JSON.stringify({ events: [], nextCursor: null })
		});
		expect((await readAllDates(client)).complete).toBe(true);
	});
});
