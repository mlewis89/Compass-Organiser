import { sql, type SQL } from "drizzle-orm";
import type { MigrationMeta } from "drizzle-orm/migrator";
import { isAdditiveStatement, isAlreadyExistsError } from "./migrationPolicy";

/** Anything drizzle-shaped whose execute() returns { rows }. */
export type MigrationDb = { execute: (query: SQL) => Promise<{ rows: unknown[] }> };

function firstLine(statement: string) {
  return statement.trim().split("\n")[0].slice(0, 160);
}

/**
 * Applies pending migrations. See scripts/migrate.ts for the rules.
 * Returns the number of migrations applied.
 */
export async function runMigrations(
  db: MigrationDb,
  migrations: MigrationMeta[],
  { isPreview }: { isPreview: boolean },
): Promise<number> {
  await db.execute(sql`CREATE SCHEMA IF NOT EXISTS drizzle`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `);

  const applied = await db.execute(sql`SELECT max(created_at) AS last FROM drizzle.__drizzle_migrations`);
  let last = Number((applied.rows[0] as { last: string | null }).last ?? 0);

  if (last === 0 && migrations.length > 0) {
    const existing = await db.execute(sql`SELECT to_regclass('public.groups') IS NOT NULL AS present`);
    if ((existing.rows[0] as { present: boolean }).present) {
      const baseline = migrations[0];
      await db.execute(
        sql`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${baseline.hash}, ${baseline.folderMillis})`,
      );
      last = baseline.folderMillis;
      console.log("[migrate] Existing database: marked the baseline migration as applied.");
    }
  }

  const pending = migrations.filter((m) => m.folderMillis > last);
  if (pending.length === 0) {
    console.log("[migrate] Database is up to date.");
    return 0;
  }

  if (isPreview) {
    const blocked = pending.flatMap((m) => m.sql.filter((s) => s.trim() && !isAdditiveStatement(s)));
    if (blocked.length > 0) {
      console.error(
        "[migrate] This preview shares the production database, and a pending migration changes or removes " +
          "existing data. It will run when the production build deploys. Blocked statements:",
      );
      for (const s of blocked) console.error(`  - ${firstLine(s)}`);
      throw new Error("Non-additive migration on a preview build.");
    }
  }

  for (const migration of pending) {
    for (const statement of migration.sql) {
      if (!statement.trim()) continue;
      try {
        await db.execute(sql.raw(statement));
        console.log(`[migrate] applied: ${firstLine(statement)}`);
      } catch (error) {
        if (isAlreadyExistsError(error)) {
          console.log(`[migrate] already there: ${firstLine(statement)}`);
          continue;
        }
        throw error;
      }
    }
    await db.execute(
      sql`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${migration.hash}, ${migration.folderMillis})`,
    );
  }
  return pending.length;
}
