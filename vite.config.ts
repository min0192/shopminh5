import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflare } from '@cloudflare/vite-plugin';

const skipCloudflarePlugin = process.env.RENDER === 'true' || process.env.BUILD_TARGET === 'node';

export default defineConfig({
  plugins: skipCloudflarePlugin ? [react(), tailwindcss()] : [react(), tailwindcss(), cloudflare()],
});
