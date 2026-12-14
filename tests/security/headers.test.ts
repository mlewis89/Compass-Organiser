/**
 * Baseline response headers from next.config. Enforcing CSP is intentionally
 * not part of this check.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../../next.config";

const expected = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

test("baseline security headers apply to every route", async () => {
  assert.equal(nextConfig.poweredByHeader, false);
  const headersFn = nextConfig.headers;
  assert.ok(headersFn);

  const groups = await headersFn();
  assert.equal(groups.length, 1);
  assert.equal(groups[0]?.source, "/:path*");

  const actual: Record<string, string> = Object.fromEntries(
    (groups[0]?.headers ?? []).map((header) => [header.key, header.value]),
  );
  assert.deepEqual(actual, expected);
  assert.equal("Content-Security-Policy" in actual, false);
});
