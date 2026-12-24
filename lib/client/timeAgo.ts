/** "Just now", "5 min ago", "3 hrs ago", "Yesterday", then a date. */
export function postedWhen(iso: string) {
  const then = new Date(iso);
  const minutes = Math.floor((Date.now() - then.getTime()) / 60_000);
  if (Number.isNaN(minutes)) {
    return "";
  }
  if (minutes < 1) {
    return "Just now";
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} hr${hours === 1 ? "" : "s"} ago`;
  }
  if (hours < 48) {
    return "Yesterday";
  }
  return then.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}
