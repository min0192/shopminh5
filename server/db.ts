import { Client, neon, neonConfig } from '@neondatabase/serverless';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
}

// Enable native WebSocket in both Cloudflare Workers and Node.js 22+
if (typeof WebSocket !== 'undefined') {
  neonConfig.webSocketConstructor = WebSocket;
}

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error('DATABASE_URL environment variable is required (Neon PostgreSQL).');
  }
  return url;
}

export const db = {
  async init(): Promise<void> {
    await this.query('SELECT 1');
  },

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const sqlClient = neon(getDatabaseUrl(), { fullResults: true });
    const res = await sqlClient.query(sql, params);
    const rows = (res.rows ?? []) as T[];
    return { rows, rowCount: res.rowCount ?? rows.length };
  },

  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const res = await this.query<T>(sql, params);
    return res.rows[0] ?? null;
  },

  async withTransaction<R>(fn: (tx: DbExecutor) => Promise<R>): Promise<R> {
    const client = new Client(getDatabaseUrl());
    await client.connect();
    try {
      await client.query('BEGIN');
      const exec: DbExecutor = {
        async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
          const res = await client.query(sql, params);
          const rows = (res.rows ?? []) as T[];
          return { rows, rowCount: res.rowCount ?? rows.length };
        },
        async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
          const res = await client.query(sql, params);
          return ((res.rows?.[0] as T) ?? null);
        },
      };
      const result = await fn(exec);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      await client.end().catch(() => {});
    }
  },
};
