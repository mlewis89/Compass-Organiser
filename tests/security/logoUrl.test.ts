import assert from "node:assert/strict";
import { test } from "node:test";
import { normaliseLogoUrl } from "../../lib/logoUrl";

test("logo links: https is kept, empty clears", () => {
  assert.equal(normaliseLogoUrl("  https://example.org/logo.png "), "https://example.org/logo.png");
  assert.equal(normaliseLogoUrl("   "), null);
});

test("logo links: other schemes and junk are refused", () => {
  for (const bad of [
    "http://example.org/logo.png",
    "javascript:alert(1)",
    "data:image/svg+xml,<svg/>",
    "not a url",
    `https://example.org/${"a".repeat(2001)}`,
  ]) {
    assert.throws(() => normaliseLogoUrl(bad), bad);
  }
});
