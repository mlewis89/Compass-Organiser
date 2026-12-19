import { test } from "node:test";
import assert from "node:assert/strict";
import { isAdditiveStatement, isAlreadyExistsError, splitStatements } from "../../lib/build/migrationPolicy";

test("additive statements are applied", () => {
  const ok = [
    'CREATE TABLE "reports" ("id" serial PRIMARY KEY NOT NULL);',
    'ALTER TABLE "groups" ADD COLUMN "public_reports_enabled" boolean DEFAULT true NOT NULL;',
    'CREATE INDEX "tasks_group_completed_idx" ON "tasks" USING btree ("group_id","completed_at");',
    'CREATE UNIQUE INDEX "x" ON "t" USING btree ("a");',
    'ALTER TABLE "reports" ADD CONSTRAINT "reports_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;',
    "ALTER TYPE \"public\".\"status\" ADD VALUE 'archived';",
  ];
  for (const s of ok) assert.equal(isAdditiveStatement(s), true, s);
});

test("destructive or rewriting statements are skipped", () => {
  const bad = [
    'ALTER TABLE "tasks" DROP COLUMN "origin";',
    'ALTER TABLE "tasks" ALTER COLUMN "origin" SET NOT NULL;',
    'ALTER TABLE "tasks" ALTER COLUMN "origin" SET DATA TYPE integer;',
    'DROP TABLE "reports" CASCADE;',
    'DROP INDEX "x";',
    'ALTER TABLE "a" RENAME COLUMN "x" TO "y";',
    'ALTER TABLE "a" DROP CONSTRAINT "fk";',
    'TRUNCATE "users";',
    'CREATE TABLE "x" AS SELECT 1; DROP TABLE "users";',
  ];
  for (const s of bad) assert.equal(isAdditiveStatement(s), false, s);
});

test("splitStatements separates the two", () => {
  const { apply, skipped } = splitStatements(['CREATE TABLE "a" ();', 'DROP TABLE "b";']);
  assert.deepEqual(apply, ['CREATE TABLE "a" ();']);
  assert.deepEqual(skipped, ['DROP TABLE "b";']);
});

test("already-exists errors are recognised", () => {
  assert.equal(isAlreadyExistsError({ code: "42701" }), true);
  assert.equal(isAlreadyExistsError({ code: "23505" }), false);
  assert.equal(isAlreadyExistsError(new Error("x")), false);
  assert.equal(isAlreadyExistsError(new Error("Failed query", { cause: { code: "42P07" } })), true);
});
