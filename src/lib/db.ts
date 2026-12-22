import { mkdir } from "node:fs/promises";
import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const databaseUrlDirect =
  process.env.DATABASE_URL_UNPOOLED?.trim() || databaseUrl;
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;
let postgresMigrations: Promise<void> | undefined;

async function ensurePostgresMigrations(): Promise<void> {
  if (databaseUrl === "") return;
  postgresMigrations ??= runPostgresMigrations();
  await postgresMigrations;
}

async function runPostgresMigrations(): Promise<void> {
  const migDir = await resolveMigrationsDir();
  if (!migDir) return;
  const files = await listMigrationFiles(migDir);
  if (files.length === 0) return;

  const client = new pg.Client({ connectionString: databaseUrlDirect });
  await client.connect();
  try {
    await client.query("set lock_timeout = '60s'");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("select name from schema_migrations"))
        .rows.map((r) => r.name),
    );
    for (const file of files.filter((f) => !done.has(f))) {
      const sqlText = await readFile(
        path.join(/* turbopackIgnore: true */ migDir, file),
        "utf8",
      );
      await client.query("begin");
      try {
        await client.query(sqlText);
        await client.query("insert into schema_migrations (name) values ($1)", [
          file,
        ]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    await ensurePostgresMigrations();
    pool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 5,
      connectionTimeoutMillis: 10_000,
    });
    return (await pool.query(text, params)).rows as T[];
  }
  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

export type TxQuery = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

/** Run several statements atomically on one connection. */
export async function withTransaction<T>(fn: (tx: TxQuery) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    await ensurePostgresMigrations();
    pool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 5,
      connectionTimeoutMillis: 10_000,
    });
    const client = await pool.connect();
    try {
      await client.query("begin");
      const result = await fn(async <R>(text: string, params: unknown[] = []) =>
        (await client.query(text, params)).rows as R[],
      );
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  const db = await (local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  }));
  await db.query("begin");
  try {
    const result = await fn(async <R>(text: string, params: unknown[] = []) =>
      (await db.query<R>(text, params)).rows,
    );
    await db.query("commit");
    return result;
  } catch (error) {
    await db.query("rollback").catch(() => {});
    throw error;
  }
}

async function resolveMigrationsDir(): Promise<string | null> {
  const root = process.env.LEDGER_ROOT?.trim() || process.cwd();
  const candidates = [
    path.join(root, "migrations"),
    path.join(process.cwd(), "migrations"),
    path.join(process.cwd(), "..", "migrations"),
  ];
  for (const dir of candidates) {
    try {
      await access(dir);
      return dir;
    } catch {
      /* try next */
    }
  }
  return null;
}

async function listMigrationFiles(migDir: string): Promise<string[]> {
  return (await readdir(migDir).catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

async function startLocal(): Promise<PGlite> {
  const dataDir = process.env.LEDGER_DATA_DIR?.trim();
  if (dataDir) {
    await mkdir(dataDir, { recursive: true });
  }
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  const migDir = await resolveMigrationsDir();
  const files = migDir ? await listMigrationFiles(migDir) : [];

  if (dataDir) {
    await db.exec(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (
        await db.query<{ name: string }>("select name from schema_migrations")
      ).rows.map((r) => r.name),
    );
    for (const file of files.filter((f) => !done.has(f))) {
      await db.exec(
        await readFile(
          path.join(/* turbopackIgnore: true */ migDir!, file),
          "utf8",
        ),
      );
      await db.query("insert into schema_migrations (name) values ($1)", [
        file,
      ]);
    }
  } else {
    for (const file of files) {
      await db.exec(
        await readFile(
          path.join(/* turbopackIgnore: true */ migDir!, file),
          "utf8",
        ),
      );
    }
  }
  return db;
}
