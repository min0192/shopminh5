import http from 'node:http';
import { handleAsNodeRequest } from 'cloudflare:node';
import { app } from './index.ts';

const NODE_PORT = 3000;

const g = globalThis as typeof globalThis & {
  __shopminh5App?: typeof app;
  __shopminh5Listening?: boolean;
};

g.__shopminh5App = app;

if (!g.__shopminh5Listening) {
  const server = http.createServer((req, res) => g.__shopminh5App!(req, res));
  server.listen(NODE_PORT);
  g.__shopminh5Listening = true;
}

export default {
  async fetch(request: Request, env: Record<string, unknown>, ctx: ExecutionContext): Promise<Response> {
    for (const [k, v] of Object.entries(env || {})) {
      if (typeof v === 'string' && !process.env[k]) {
        process.env[k] = v;
      }
    }
    return handleAsNodeRequest(NODE_PORT, request, env, ctx);
  },
};
