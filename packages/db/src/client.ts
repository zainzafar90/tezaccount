import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import * as schema from './schema/index.js';

export type TezAccountDb = NodePgDatabase<typeof schema>;
export type TezAccountTx = Parameters<Parameters<TezAccountDb['transaction']>[0]>[0];

export interface PgPoolOptions {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  statementTimeoutMs?: number;
  idleInTransactionTimeoutMs?: number;
  onError?: (error: Error) => void;
}

const DEFAULT_POOL_MAX = 25;

export function createPgPool(connectionString: string, options: PgPoolOptions = {}): Pool {
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured');
  }

  const pool = new Pool({
    connectionString,
    max: options.max ?? DEFAULT_POOL_MAX,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 10_000,
    statement_timeout: options.statementTimeoutMs ?? 60_000,
    idle_in_transaction_session_timeout: options.idleInTransactionTimeoutMs ?? 60_000,
  });

  /* Prevent unhandled idle disconnects crashing Node */
  pool.on('error', (err) => {
    if (options.onError) {
      options.onError(err);

      return;
    }

    process.stderr.write(`pg.pool_error: ${err.message}\n`);
  });

  return pool;
}

export function createDbWithPool(
  connectionString: string,
  options?: PgPoolOptions
): { db: TezAccountDb; pool: Pool } {
  const pool = createPgPool(connectionString, options);

  return { db: drizzle(pool, { schema }), pool };
}

export function createDb(connectionString: string, options?: PgPoolOptions): TezAccountDb {
  return createDbWithPool(connectionString, options).db;
}

export interface TenantTxOptions {
  isolationLevel?: 'read committed' | 'repeatable read' | 'serializable';
  accessMode?: 'read only' | 'read write';
}

/* Sets PostgreSQL transaction-local RLS tenant variable */
export async function withTenantTx<T>(
  db: TezAccountDb,
  organizationId: string,
  fn: (tx: TezAccountTx) => Promise<T>,
  options?: TenantTxOptions
): Promise<T> {
  return db.transaction(
    async (tx) => {
      await tx.execute(sql`SELECT set_config('app.current_org_id', ${organizationId}, true)`);

      return fn(tx);
    },
    options
  );
}
