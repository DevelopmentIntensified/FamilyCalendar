/** POST /api/mcp — the Family Planz MCP server (docs/guides/mcp.md); GET/DELETE answer 405. */
import { mcpEndpoint, mcpMethodNotAllowedEndpoint } from '$lib/app/appRoutes.server';

export const POST = mcpEndpoint.handler;
export const GET = mcpMethodNotAllowedEndpoint.handler;
export const DELETE = mcpMethodNotAllowedEndpoint.handler;
