/**
 * Which schema statements the build may apply on its own.
 *
 * Preview and production deployments share one database, so a build only
 * ever *adds* things (tables, columns, indexes, constraints, enum values).
 * Anything that drops, renames or rewrites existing data is left for a
 * person to run with `npm run db:push`.
 */
const ADDITIVE_PATTERNS: RegExp[] = [
  /^CREATE\s+SCHEMA\b/i,
  /^CREATE\s+TYPE\b/i,
  /^CREATE\s+SEQUENCE\b/i,
  /^CREATE\s+TABLE\b/i,
  /^CREATE\s+(UNIQUE\s+)?INDEX\b/i,
  /^ALTER\s+TYPE\s+\S+\s+ADD\s+VALUE\b/i,
  /^ALTER\s+TABLE\s+\S+\s+ADD\s+COLUMN\b/i,
  /^ALTER\s+TABLE\s+\S+\s+ADD\s+CONSTRAINT\b/i,
  /^DO\s+\$\$\s*BEGIN\s+ALTER\s+TABLE\s+\S+\s+ADD\s+CONSTRAINT\b/i,
];

const DESTRUCTIVE_WORDS = /\b(DROP|RENAME|TRUNCATE|DELETE|UPDATE)\b|\bALTER\s+COLUMN\b|\bSET\s+DATA\s+TYPE\b/i;

export function isAdditiveStatement(statement: string): boolean {
  const sql = statement.trim().replace(/\s+/g, " ");
  if (!ADDITIVE_PATTERNS.some((re) => re.test(sql))) return false;
  // Foreign keys legitimately say "ON DELETE"/"ON UPDATE"; nothing else may.
  const withoutFkActions = sql.replace(/\bON\s+(DELETE|UPDATE)\s+(CASCADE|RESTRICT|NO ACTION|SET NULL|SET DEFAULT)\b/gi, "");
  return !DESTRUCTIVE_WORDS.test(withoutFkActions);
}

export function splitStatements(statements: string[]) {
  const apply: string[] = [];
  const skipped: string[] = [];
  for (const s of statements) {
    (isAdditiveStatement(s) ? apply : skipped).push(s);
  }
  return { apply, skipped };
}

/** Postgres "already exists" codes: another build got there first. */
const ALREADY_EXISTS = new Set(["42P07", "42701", "42710", "42P06", "42723"]);

export function isAlreadyExistsError(error: unknown): boolean {
  // Drizzle wraps driver errors (DrizzleQueryError) and keeps the original on `cause`.
  let current: unknown = error;
  for (let depth = 0; current && depth < 4; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && ALREADY_EXISTS.has(code)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
