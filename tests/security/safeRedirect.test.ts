import { test } from "node:test";
import assert from "node:assert/strict";
import { safeRedirectPath } from "../../lib/safeRedirect";

const host = "compass-organiser-git-feature-x.vercel.app";

test("keeps same-deployment paths", () => {
  assert.equal(safeRedirectPath("/r/1st-scouts", host), "/r/1st-scouts");
  assert.equal(safeRedirectPath("/tasks?filter=open", host), "/tasks?filter=open");
  assert.equal(safeRedirectPath(`https://${host}/settings/qr`, host), "/settings/qr");
});

test("never sends a preview user to another host", () => {
  assert.equal(safeRedirectPath("https://compass-organiser.vercel.app/dashboard", host), "/dashboard");
  assert.equal(safeRedirectPath("https://evil.example/x", host), "/dashboard");
  assert.equal(safeRedirectPath("//evil.example/x", host), "/dashboard");
  assert.equal(safeRedirectPath("/\\evil.example", host), "/dashboard");
  assert.equal(safeRedirectPath("javascript:alert(1)", host), "/dashboard");
  assert.equal(safeRedirectPath(`https://${host}/x`, null), "/dashboard");
});

test("falls back for missing, odd or auth-page values", () => {
  assert.equal(safeRedirectPath(undefined, host), "/dashboard");
  assert.equal(safeRedirectPath(["/a", "/b"], host), "/dashboard");
  assert.equal(safeRedirectPath("dashboard", host), "/dashboard");
  assert.equal(safeRedirectPath("/sign-in", host), "/dashboard");
  assert.equal(safeRedirectPath("/sign-up?x=1", host), "/dashboard");
});
