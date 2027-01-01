import { loginOidc } from '$lib/domains/access/index.server';

/** GET /login/oidc — 302 to the identity provider (404 unless OIDC sign-in is configured). */
export const GET = loginOidc.handler;
