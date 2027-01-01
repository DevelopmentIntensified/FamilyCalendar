/** Test helper: seal a token the way the link does, without re-exporting the private key code. */
import type { Ctx } from '$lib/kernel/ctx/ctx.server';
import { sealToken } from './calendar.lodestoneClient.service.server';

export function sealTokenForTest(ctx: Ctx, token: string): string {
	return sealToken(ctx, token);
}
