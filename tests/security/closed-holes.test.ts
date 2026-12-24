/**
 * Regression tests for the production advisories patched in this upgrade.
 *
 * These call the installed libraries. They fail on the vulnerable versions
 * (next 15.5.23, proxy-addr 2.0.7, drizzle-orm 0.44.x, postcss <= 8.5.22)
 * and pass once the patched code is what Node resolves.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import postcss from "postcss";

const require = createRequire(path.join(process.cwd(), "package.json"));

type TrustFn = (address: string) => boolean;
type ProxyAddr = {
  compile(trust: string | string[]): TrustFn;
  (
    req: {
      connection: { remoteAddress: string };
      headers: Record<string, string>;
    },
    trust: string | string[],
  ): string;
};

type ImageOptimizer = {
  detectContentType(buffer: Buffer): Promise<string | null>;
  imageOptimizer(
    upstream: { buffer: Buffer; etag: string; cacheControl?: string },
    params: { href: string; quality: number; width: number; mimeType: string },
    nextConfig: {
      images: { minimumCacheTTL: number; dangerouslyAllowSVG?: boolean };
      experimental?: { imgOptConcurrency?: number };
    },
    opts: { silent?: boolean },
  ): Promise<{ contentType?: string; buffer: Buffer }>;
  isAvifDecodeSafe(heifVersion: string | null): boolean;
  canDecodeAvif(concurrency?: number): boolean;
};

function packageManifestPath(name: string): string {
  return path.join(process.cwd(), "node_modules", name, "package.json");
}

function installedVersion(name: string): string {
  // Read the manifest from disk. Some packages (sharp) do not export
  // `./package.json`, so require.resolve cannot see it.
  const manifest = JSON.parse(readFileSync(packageManifestPath(name), "utf8")) as {
    version: string;
  };
  return manifest.version;
}

function installedIfPresent(name: string): string | null {
  return existsSync(packageManifestPath(name)) ? installedVersion(name) : null;
}

function cmp(left: string, right: string): number {
  const a = left.split(".").map((part) => Number(part));
  const b = right.split(".").map((part) => Number(part));
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function atLeast(name: string, minimum: string): void {
  const version = installedVersion(name);
  assert.ok(
    cmp(version, minimum) >= 0,
    `${name}@${version} is below the patched minimum ${minimum}`,
  );
}

test("production audit reports no critical vulnerabilities", () => {
  let raw = "";
  try {
    raw = execFileSync("npm", ["audit", "--omit=dev", "--json"], {
      encoding: "utf8",
      cwd: process.cwd(),
    });
  } catch (error) {
    const failed = error as { stdout?: string | Buffer };
    raw = String(failed.stdout ?? "");
  }
  const report = JSON.parse(raw) as {
    metadata: { vulnerabilities: { critical: number } };
  };
  assert.equal(report.metadata.vulnerabilities.critical, 0);
});

test("patched production packages meet the advisory floors", () => {
  // Next 15.5.31 is the December 2026 security release. It includes the
  // 15.5.29 fixes (including the SVG rejection bypass) and the later
  // Server Action redirect, distDir, streaming HEAD, image optimizer,
  // cross-origin prefetch, duplicate query parameter, and Turbopack font
  // fetch advisories.
  atLeast("next", "15.5.31");
  // GHSA-jqcg-44mw-7w3h / CVE-2026-90711. Apollo Server 5 no longer depends
  // on Express, so proxy-addr may be absent; if it is installed it must
  // still be the patched release.
  const proxyAddrVersion = installedIfPresent("proxy-addr");
  if (proxyAddrVersion !== null) {
    atLeast("proxy-addr", "2.0.8");
  }
  // GHSA-2464-fhr4-w9xw: librsvg RCE via sharp on glibc. Next 15.5.29 still
  // accepts sharp 0.34.x, so the override has to be checked on its own.
  atLeast("sharp", "0.35.5");
  // GHSA-27r3-jxmh-p828. Apollo Server 5 depends on body-parser 2.x.
  atLeast("body-parser", "1.20.9");
  // GHSA-9q82-xgwf-vj6h
  atLeast("@apollo/server", "5.5.0");
  // GHSA-7mx3-vvmw-hjmv and GHSA-c4qx-w738-7hr3
  atLeast("@graphql-tools/utils", "12.0.2");
  // GHSA-mrhx-c7xc-m3w5
  atLeast("zod", "4.6.6");
  // GHSA-w5hq-g745-h8pq. uuid is gone with Apollo Server 5.5.1+; if a
  // later dependency reintroduces it, it must be the patched release.
  const uuidVersion = installedIfPresent("uuid");
  if (uuidVersion !== null) {
    atLeast("uuid", "11.1.1");
  }
  // PostCSS sourceMappingURL disclosure, fixed after 8.5.22.
  atLeast("postcss", "8.5.23");
  atLeast("source-map-js", "1.2.2");
  // GHSA-gpj5-g38j-94v9. No patched 0.44 release exists.
  atLeast("drizzle-orm", "0.45.2");
});

test("proxy-addr does not trust every IPv4 address for a short-prefix mapped subnet", (t) => {
  if (installedIfPresent("proxy-addr") === null) {
    t.skip("proxy-addr is not installed");
    return;
  }
  const proxyaddr = require("proxy-addr") as ProxyAddr;
  // `::ffff:10.0.0.0/8` used to compile as a subnet with zero leading bits
  // and match every IPv4 address. The correct spelling of that block is /104.
  const trust = proxyaddr.compile(["::ffff:10.0.0.0/8"]);
  assert.equal(trust("8.8.8.8"), false);
  assert.equal(trust("203.0.113.9"), false);
  assert.equal(trust("10.0.0.1"), false);
  assert.equal(trust("::ffff:8.8.8.8"), false);

  const spoofed = proxyaddr(
    {
      connection: { remoteAddress: "127.0.0.1" },
      headers: { "x-forwarded-for": "9.9.9.9" },
    },
    ["::ffff:10.0.0.0/8"],
  );
  assert.equal(spoofed, "127.0.0.1");

  const mappedPeer = proxyaddr(
    {
      connection: { remoteAddress: "::ffff:8.8.8.8" },
      headers: { "x-forwarded-for": "9.9.9.9" },
    },
    ["::ffff:10.0.0.0/8"],
  );
  assert.equal(mappedPeer, "::ffff:8.8.8.8");

  // The same block written correctly still trusts only 10.0.0.0/8.
  const intended = proxyaddr.compile(["::ffff:10.0.0.0/104"]);
  assert.equal(intended("10.0.0.1"), true);
  assert.equal(intended("8.8.8.8"), false);
});

test("image optimizer rejects an SVG disguised as an AVIF ftyp box", async () => {
  const optimizer = require("next/dist/server/image-optimizer") as ImageOptimizer;
  // Bytes 4-11 spell `ftypavif`, which older optimizers treated as AVIF
  // without checking that a real ISOBMFF box size preceded them.
  const disguised = Buffer.from(
    '<!--ftypavif--><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
  );
  const detected = await optimizer.detectContentType(disguised);
  assert.notEqual(detected, "image/avif");

  await assert.rejects(
    () =>
      optimizer.imageOptimizer(
        { buffer: disguised, etag: "disguised", cacheControl: "public, max-age=60" },
        {
          href: "/disguised.svg",
          quality: 75,
          width: 64,
          mimeType: "image/webp",
        },
        {
          images: { minimumCacheTTL: 60, dangerouslyAllowSVG: false },
          experimental: {},
        },
        { silent: true },
      ),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      const status = (error as { statusCode?: number }).statusCode;
      assert.equal(status, 400);
      return true;
    },
  );

  const plainSvg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
  );
  assert.equal(await optimizer.detectContentType(plainSvg), "image/svg+xml");
  await assert.rejects(
    () =>
      optimizer.imageOptimizer(
        { buffer: plainSvg, etag: "plain", cacheControl: "public, max-age=60" },
        { href: "/plain.svg", quality: 75, width: 64, mimeType: "image/webp" },
        { images: { minimumCacheTTL: 60, dangerouslyAllowSVG: false } },
        { silent: true },
      ),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 400);
      return true;
    },
  );
});

test("AVIF decoding stays disabled unless libheif is in the patched range", () => {
  const optimizer = require("next/dist/server/image-optimizer") as ImageOptimizer;
  assert.equal(optimizer.isAvifDecodeSafe(null), false);
  assert.equal(optimizer.isAvifDecodeSafe("1.23.1"), false);
  assert.equal(optimizer.isAvifDecodeSafe("1.23.2"), true);

  const sharp = require("sharp") as { versions?: { heif?: string } };
  const heif = sharp.versions?.heif ?? null;
  assert.equal(optimizer.canDecodeAvif(), optimizer.isAvifDecodeSafe(heif));
});

test("PostgreSQL identifiers escape embedded quotes", () => {
  const dialect = new PgDialect();
  const malicious = 'id"; DROP TABLE users; --';
  const escaped = dialect.escapeName(malicious);
  assert.equal(escaped, '"id""; DROP TABLE users; --"');
  assert.notEqual(escaped, `"${malicious}"`);

  const identified = dialect.sqlToQuery(sql`select ${sql.identifier(malicious)}`);
  assert.equal(identified.sql, 'select "id""; DROP TABLE users; --"');
  assert.deepEqual(identified.params, []);

  const aliased = dialect.sqlToQuery(sql`select ${sql`1`.as(malicious)}`);
  assert.match(aliased.sql, /"id""; DROP TABLE users; --"/);
  assert.doesNotMatch(aliased.sql, /"id"; DROP TABLE users; --"/);
});

test("postcss does not load a source map outside the CSS file directory", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "postcss-advisory-"));
  const cssDir = path.join(root, "css");
  mkdirSync(cssDir);
  const canary = "CANARY_SOURCE_MAP_SHOULD_NOT_LOAD";
  const outside = path.join(root, "secret.map");
  writeFileSync(
    outside,
    JSON.stringify({
      version: 3,
      file: "app.css",
      sources: ["app.css"],
      names: [],
      mappings: canary,
    }),
  );
  const cssFile = path.join(cssDir, "app.css");
  const css = "a{color:red}\n/*# sourceMappingURL=../secret.map */\n";
  writeFileSync(cssFile, css);

  const traversed = await postcss().process(css, {
    from: cssFile,
    map: { inline: false, annotation: false },
  });
  assert.equal(JSON.stringify(traversed.map).includes(canary), false);

  const absolute = await postcss().process(
    `a{color:red}\n/*# sourceMappingURL=${outside} */\n`,
    { from: undefined, map: { inline: false, annotation: false } },
  );
  assert.equal(JSON.stringify(absolute.map).includes(canary), false);
});
