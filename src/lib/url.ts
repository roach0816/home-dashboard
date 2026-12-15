export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

/**
 * A user-entered public web page as a safe link: https:// is assumed when no
 * scheme is given, and anything other than http(s) (e.g. "javascript:") is
 * refused rather than rendered as a link.
 */
export function publicPageHref(input: string | undefined): string | undefined {
  const trimmed = input?.trim();
  if (!trimmed) return undefined;
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function faviconUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(normalizeUrl(rawUrl));
    return `https://www.google.com/s2/favicons?sz=64&domain=${parsed.hostname}`;
  } catch {
    return null;
  }
}

export function hostnameOf(rawUrl: string): string {
  try {
    return new URL(normalizeUrl(rawUrl)).hostname;
  } catch {
    return rawUrl;
  }
}
