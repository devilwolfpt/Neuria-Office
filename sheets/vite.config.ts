import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
	base: './',
	plugins: [
		tailwindcss(),
		svelte(),
		{
			name: 'github-pages-compat',
			closeBundle() {
				const dist = resolve(__dirname, 'dist');
				if (existsSync(resolve(dist, 'index.html'))) {
					copyFileSync(resolve(dist, 'index.html'), resolve(dist, '404.html'));
					writeFileSync(resolve(dist, '.nojekyll'), '');
				}
			}
		}
	],
	build: {
		outDir: 'dist',
		emptyOutDir: true
	}
});
