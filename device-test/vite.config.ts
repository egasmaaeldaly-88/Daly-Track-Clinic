import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Static page only: no Cloudflare plugin, so the app's wrangler.jsonc is never read.
export default defineConfig({ root: fileURLToPath(new URL('.', import.meta.url)) });
