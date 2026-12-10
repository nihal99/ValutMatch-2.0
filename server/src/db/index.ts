import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../../../shared/schema.js';
import { APP_CONFIG } from '../config.js';
import {
  MemoryVaultRepository,
  PostgresVaultRepository,
  ensureSeeded,
  resetSeedGuardForTests,
  type VaultRepository,
} from './repository.js';

let activeRepo: VaultRepository | null = null;
let activeDbMode: 'postgres' | 'memory' = 'memory';
let activePool: Pool | null = null;

/**
 * Initializes the database connection (PostgreSQL via Drizzle ORM when reachable,
 * or synchronously pre-populated MemoryVaultRepository fallback) and runs single-flight seeding.
 */
export async function initDatabase(options?: { forceMemory?: boolean }): Promise<{
  repo: VaultRepository;
  mode: 'postgres' | 'memory';
}> {
  if (options?.forceMemory) {
    resetSeedGuardForTests();
    const memRepo = new MemoryVaultRepository();
    await ensureSeeded();
    activeRepo = memRepo;
    activeDbMode = 'memory';
    return { repo: memRepo, mode: 'memory' };
  }

  if (activeRepo) {
    return { repo: activeRepo, mode: activeDbMode };
  }

  const shouldTryPostgres =
    APP_CONFIG.nodeEnv !== 'test' &&
    Boolean(APP_CONFIG.databaseUrl);

  if (shouldTryPostgres) {
    try {
      const pool = new Pool({
        connectionString: APP_CONFIG.databaseUrl,
        connectionTimeoutMillis: 1500,
      });
      await pool.query('SELECT 1');
      const db = drizzle(pool, { schema });
      await ensureSeeded(db);
      const pgRepo = new PostgresVaultRepository(db);
      activePool = pool;
      activeRepo = pgRepo;
      activeDbMode = 'postgres';
      return { repo: pgRepo, mode: 'postgres' };
    } catch {
      // Gracefully fall back to pre-populated in-memory repository when Postgres isn't running
    }
  }

  const memRepo = new MemoryVaultRepository();
  await ensureSeeded();
  activeRepo = memRepo;
  activeDbMode = 'memory';
  return { repo: memRepo, mode: 'memory' };
}

/**
 * Returns the active VaultRepository instance, initializing a pre-populated in-memory
 * store synchronously if `initDatabase()` has not yet been called.
 */
export function getRepo(): VaultRepository {
  if (!activeRepo) {
    activeRepo = new MemoryVaultRepository();
    activeDbMode = 'memory';
  }
  return activeRepo;
}

/**
 * Returns the active storage backend mode (`postgres` or `memory`).
 */
export function getDbMode(): 'postgres' | 'memory' {
  return activeDbMode;
}

/**
 * Closes any active PostgreSQL connection pool cleanly.
 */
export async function closeDatabase(): Promise<void> {
  if (activePool) {
    await activePool.end();
    activePool = null;
  }
}
