/** Rules for the task progress log, shared by the server and its tests. */

export const PROGRESS_NOTE_MAX = 1000;

/** Steps offered in the UI. Any whole number 0–100 is accepted by the server. */
export const PROGRESS_STEPS = [
  { value: 25, label: "Started" },
  { value: 50, label: "Halfway" },
  { value: 75, label: "Nearly there" },
] as const;

export function normaliseProgressNote(note: string | null | undefined): string | null {
  const trimmed = (note ?? "").trim();
  if (!trimmed || trimmed.length > PROGRESS_NOTE_MAX) {
    return null;
  }
  return trimmed;
}

/**
 * Returns a whole 0–100 figure, null when none was given, or undefined when the
 * value is unusable (so the caller can reject it).
 */
export function normaliseProgress(value: number | null | undefined): number | null | undefined {
  if (value === null || value === undefined) {
    return null;
  }
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    return undefined;
  }
  return Math.round(value);
}

export function progressLabel(value: number | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const step = PROGRESS_STEPS.find((item) => item.value === value);
  return step ? `${step.label} · ${value}%` : `${value}%`;
}
