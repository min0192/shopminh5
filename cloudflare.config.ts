import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './server/worker.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'shopminh5',
    entrypoint,
    compatibilityDate: '2026-12-22',
    compatibilityFlags: ['nodejs_compat'],
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/functions/*'],
    },
    observability: {
      enabled: true,
      logs: { enabled: true },
      traces: { enabled: true, headSamplingRate: 0.05 },
      issues: { enabled: true },
    },
    env: {
      ASSETS: bindings.assets(),
      DATABASE_URL: bindings.secret(),
      APP_SECRET: bindings.secret(),
      CLOUDINARY_CLOUD_NAME: bindings.secret(),
      CLOUDINARY_API_KEY: bindings.secret(),
      CLOUDINARY_API_SECRET: bindings.secret(),
    },
  },
});
