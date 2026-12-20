import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PROGRESS_NOTE_MAX,
  normaliseProgress,
  normaliseProgressNote,
  progressLabel,
} from "../../lib/taskProgress";

test("progress notes are trimmed and must not be empty or too long", () => {
  assert.equal(normaliseProgressNote("  Bought the paint  "), "Bought the paint");
  assert.equal(normaliseProgressNote("   "), null);
  assert.equal(normaliseProgressNote(null), null);
  assert.equal(normaliseProgressNote("x".repeat(PROGRESS_NOTE_MAX + 1)), null);
});

test("progress figures are whole numbers from 0 to 100", () => {
  assert.equal(normaliseProgress(undefined), null);
  assert.equal(normaliseProgress(null), null);
  assert.equal(normaliseProgress(49.6), 50);
  assert.equal(normaliseProgress(0), 0);
  assert.equal(normaliseProgress(100), 100);
  assert.equal(normaliseProgress(-1), undefined);
  assert.equal(normaliseProgress(101), undefined);
  assert.equal(normaliseProgress(Number.NaN), undefined);
});

test("progress labels name the preset steps", () => {
  assert.equal(progressLabel(50), "Halfway · 50%");
  assert.equal(progressLabel(60), "60%");
  assert.equal(progressLabel(null), null);
});
