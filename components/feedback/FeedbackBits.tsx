export const FEEDBACK_KIND_LABEL: Record<string, string> = {
  bug: "Bug",
  feature: "Idea",
  other: "Other",
};

export const FEEDBACK_STATUS_LABEL: Record<string, string> = {
  new: "Received",
  planned: "Planned",
  done: "Done",
  declined: "Not planned",
};

export function FeedbackStatus({ status }: { status: string }) {
  return <span className={`fb-status is-${status}`}>{FEEDBACK_STATUS_LABEL[status] ?? status}</span>;
}

export function shortDate(value?: string | null) {
  return value
    ? new Date(value).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })
    : "";
}
