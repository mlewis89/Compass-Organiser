/**
 * Applies pending migrations from db/migrations before `next build` on Vercel.
 *
 * - Runs automatically when VERCEL=1, or locally with `npm run db:migrate`.
 * - Set SKIP_DB_MIGRATE=1 to skip it.
 * - Existing databases (made with `db:push` before migrations existed) have
 *   the baseline (0000) marked as applied instead of run.
 * - Preview builds share the production database, so they only apply
 *   additive migrations (new tables, columns, indexes). A migration that
 *   drops or changes something is applied by the production build once the
 *   PR is merged.
 * - Each migration is recorded as soon as it succeeds, and "already exists"
 *   errors are ignored, so a re-run or two builds at once are safe.
 * - Any other failure fails the build, so code never goes live without the
 *   schema it needs.
 */
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { runMigrations } from "../lib/build/runMigrations";

const MIGRATIONS_FOLDER = path.join(__dirname, "..", "db", "migrations");

async function main() {
  const forced = process.argv.includes("--force");
  if (process.env.SKIP_DB_MIGRATE === "1") {
    console.log("[migrate] SKIP_DB_MIGRATE=1, skipping.");
    return;
  }
  if (process.env.VERCEL !== "1" && !forced) {
    console.log("[migrate] Not a Vercel build, skipping (run `npm run db:migrate` locally).");
    return;
  }
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set.");
  }
  const db = drizzle(neon(url));
  const migrations = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
  const count = await runMigrations(db, migrations, { isPreview: process.env.VERCEL_ENV === "preview" });
  if (count > 0) console.log(`[migrate] Applied ${count} migration(s).`);
}

main().catch((error) => {
  console.error("[migrate] Failed:", error);
  process.exit(1);
});
