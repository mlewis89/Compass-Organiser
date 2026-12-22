/**
 * Baseline response headers from next.config.
 * Content-Security-Policy-Report-Only is recorded so violations show up
 * without blocking Clerk or Next.js. The enforcing Content-Security-Policy
 * header stays absent.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../../next.config";

const expected = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy-Report-Only": [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline' https://*.clerk.accounts.dev https://*.clerk.com https://challenges.cloudflare.com",
    "connect-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://clerk-telemetry.com",
    "frame-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
  ].join("; "),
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
  assert.match(
    actual["Content-Security-Policy-Report-Only"] ?? "",
    /default-src 'self'/,
  );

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
