import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

export default defineConfig({
  site: 'https://mohammedhanafy.github.io',
  integrations: [svelte()],
  devToolbar: { enabled: false },
});
