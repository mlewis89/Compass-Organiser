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
  const everyRoute = groups.filter((group) => group.source === "/:path*");
  assert.equal(everyRoute.length, 1);

  const actual: Record<string, string> = Object.fromEntries(
    (everyRoute[0]?.headers ?? []).map((header) => [header.key, header.value]),
  );
  assert.deepEqual(actual, expected);
  assert.equal("Content-Security-Policy" in actual, false);

  // Other rules may only add caching hints for PWA assets, never loosen security headers.
  for (const group of groups.filter((g) => g.source !== "/:path*")) {
    assert.ok(["/sw.js", "/icons/:path*"].includes(group.source), group.source);
    for (const header of group.headers) {
      assert.ok(!(header.key in expected), `${group.source} overrides ${header.key}`);
    }
  }
});

test("service worker is never served stale", async () => {
  const groups = await nextConfig.headers!();
  const sw = groups.find((group) => group.source === "/sw.js");
  assert.ok(sw);
  const cache = sw.headers.find((header) => header.key === "Cache-Control")?.value ?? "";
  assert.match(cache, /no-cache/);
});
