import { loginOidcCallback } from '$lib/domains/access/index.server';

/** GET /login/oidc/callback — finishes the identity-provider sign-in. */
export const GET = loginOidcCallback.handler;
