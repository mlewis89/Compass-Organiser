/**
 * Turns a `redirect_url` (relative, or absolute from Clerk) into a path on
 * this deployment. Anything pointing at another host falls back, so a
 * preview never hands the user to production (or anywhere else).
 */
export const DEFAULT_AFTER_AUTH = "/dashboard";

export function safeRedirectPath(value: unknown, currentHost?: string | null): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2000) return DEFAULT_AFTER_AUTH;
  let path = value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return DEFAULT_AFTER_AUTH;
    }
    if (!currentHost || url.host.toLowerCase() !== currentHost.toLowerCase()) return DEFAULT_AFTER_AUTH;
    if (url.protocol !== "https:" && url.protocol !== "http:") return DEFAULT_AFTER_AUTH;
    path = `${url.pathname}${url.search}${url.hash}`;
  }
  // Same-origin paths only: no protocol-relative (//host) or backslash tricks.
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return DEFAULT_AFTER_AUTH;
  // Don't bounce back into the auth pages themselves.
  if (/^\/(sign-in|sign-up)(\/|\?|#|$)/.test(path)) return DEFAULT_AFTER_AUTH;
  return path;
}
