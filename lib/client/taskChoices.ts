/** Shared choices for task duration and priority, used by every task form. */

export const DURATION_CHOICES = [0.5, 1, 2, 3, 5, 8];

export const PRIORITY_CHOICES = [
  { label: "Low", value: 2 },
  { label: "Normal", value: 5 },
  { label: "High", value: 7 },
  { label: "Urgent", value: 9 },
];

export function priorityLabel(value?: number | null) {
  const n = Number(value ?? 0);
  if (n >= 8) {
    return "Urgent";
  }
  if (n >= 6) {
    return "High";
  }
  if (n >= 3) {
    return "Normal";
  }
  return "Low";
}

export function durationChoiceLabel(hours: number) {
  if (hours < 1) {
    return `${Math.round(hours * 60)} min`;
  }
  return hours === 1 ? "1 hr" : `${hours} hrs`;
}

/** An ISO timestamp as the value a datetime-local input expects, in local time. */
export function toLocalDateTimeInput(iso?: string | null) {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** An ISO timestamp as the value a date input expects, in local time. */
export function toLocalDateInput(iso?: string | null) {
  return toLocalDateTimeInput(iso).slice(0, 10);
}

/** A local datetime-local or date input value as an ISO timestamp, or undefined if empty. */
export function fromLocalInput(value: string, timeIfDateOnly = "00:00") {
  if (!value) {
    return undefined;
  }
  const local = value.length === 10 ? `${value}T${timeIfDateOnly}` : value;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
