import { AsyncLocalStorage } from "node:async_hooks";
import pg, { Pool, type PoolClient, type QueryConfig, type QueryResult, type QueryResultRow } from "pg";
import { Pool as NeonPool, types as neonTypes } from "@neondatabase/serverless";
import "dotenv/config";

// Return DATE columns as plain "YYYY-MM-DD" strings. Otherwise pg builds a local-midnight JS Date
// that serializes to the previous day in UTC (off-by-one dates in the UI).
pg.types.setTypeParser(pg.types.builtins.DATE, (value: string) => value);
neonTypes.setTypeParser(1082, (value: string) => value);

interface RequestDbContext {
  connectionString: string;
  pool: NeonPool | null;
}

const requestDbStorage = new AsyncLocalStorage<RequestDbContext>();

/**
 * Runs an HTTP request inside Cloudflare Workers with an isolated per-request
 * Neon serverless Pool so WebSocket connections are never shared across requests.
 */
export async function runWithRequestDb<T>(
  connectionString: string,
  fn: () => Promise<T>
): Promise<T> {
  const ctx: RequestDbContext = { connectionString, pool: null };
  try {
    return await requestDbStorage.run(ctx, fn);
  } finally {
    if (ctx.pool) {
      await ctx.pool.end().catch(() => {});
    }
  }
}

let localPool: Pool | null = null;

function getLocalPool(): Pool {
  if (localPool) return localPool;

  const useConnectionString = Boolean(process.env.DATABASE_URL);
  const sslExplicit = process.env.DB_SSL?.toLowerCase();
  const isLocalDbUrl =
    useConnectionString &&
    /@(localhost|127\.0\.0\.1|db)(:|\/)/i.test(process.env.DATABASE_URL ?? "");
  const useSsl =
    sslExplicit === "true" || sslExplicit === "1"
      ? true
      : sslExplicit === "false" || sslExplicit === "0"
        ? false
        : useConnectionString && !isLocalDbUrl;

  localPool = new Pool(
    useConnectionString
      ? {
          connectionString: process.env.DATABASE_URL,
          ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
        }
      : {
          host: process.env.DB_HOST,
          port: Number(process.env.DB_PORT) || 5432,
          database: process.env.DB_NAME,
          user: process.env.DB_USER,
          password: process.env.DB_PASSWORD,
          ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
        }
  );

  localPool.on("connect", () => {
    console.log("PostgreSQL client connected");
  });

  localPool.on("error", (error) => {
    console.error("Unexpected PostgreSQL error:", error);
  });

  return localPool;
}

function getActivePool(): Pool | NeonPool {
  const ctx = requestDbStorage.getStore();
  if (ctx) {
    if (!ctx.pool) {
      if (!ctx.connectionString) {
        throw new Error("DATABASE_URL secret is not configured on the Cloudflare Worker.");
      }
      ctx.pool = new NeonPool({ connectionString: ctx.connectionString });
    }
    return ctx.pool;
  }
  return getLocalPool();
}

const pool = {
  query<R extends QueryResultRow = any>(
    queryTextOrConfig: string | QueryConfig,
    values?: any[]
  ): Promise<QueryResult<R>> {
    const active = getActivePool() as Pool;
    if (typeof queryTextOrConfig === "string") {
      return values !== undefined
        ? active.query<R>(queryTextOrConfig, values)
        : active.query<R>(queryTextOrConfig);
    }
    return active.query<R>(queryTextOrConfig);
  },
  connect(): Promise<PoolClient> {
    const active = getActivePool() as Pool;
    return active.connect();
  },
  end(): Promise<void> {
    if (localPool) {
      const p = localPool;
      localPool = null;
      return p.end();
    }
    return Promise.resolve();
  },
};

export default pool;
