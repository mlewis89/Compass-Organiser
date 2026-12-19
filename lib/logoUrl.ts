/**
 * A group's logo link must be a plain https address, so it can't be used to
 * load something over an insecure connection. Empty removes the logo.
 */
export function normaliseLogoUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) {
    return null;
  }
  if (value.length > 2000) {
    throw new Error("The logo link is too long.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("The logo link isn't a valid web address.");
  }
  if (url.protocol !== "https:") {
    throw new Error("The logo link must start with https://");
  }
  return url.toString();
}
