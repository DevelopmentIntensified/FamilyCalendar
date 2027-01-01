import adapterVercel from '@sveltejs/adapter-vercel';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// ADAPTER=node builds a standalone Node server (`build/`, run `node build`) for
// self-hosting (docs/guides/self-hosting.md). Anything else keeps the Vercel
// build that test and production use. The node adapter is imported lazily so a
// Vercel build never loads it.
const selfHosted = process.env.ADAPTER === 'node';
const adapter = selfHosted
	? (await import('@sveltejs/adapter-node')).default()
	: adapterVercel({ runtime: 'nodejs24.x' });

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),

	kit: {
		adapter
	}
};

export default config;
