import { headers } from "next/headers";

/** Fallback only used outside a request (for example during prerendering). */
const DEFAULT_SITE_URL = "https://thesportsdigest.com";

/**
 * The site's public origin for the current request.
 *
 * On Vercel this is the deployment URL (`*.vercel.app`) until a custom domain
 * is connected, after which Vercel's host header becomes that domain. Using
 * the request host keeps canonical tags, structured data and email links
 * correct in both cases without changing code.
 */
export async function getSiteUrl(): Promise<string> {
  try {
    const requestHeaders = await headers();
    const host = (
      requestHeaders.get("x-forwarded-host") ||
      requestHeaders.get("host") ||
      ""
    )
      .split(",")[0]
      .trim();

    if (!host) return DEFAULT_SITE_URL;

    const protocol = (
      requestHeaders.get("x-forwarded-proto") ||
      (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https")
    )
      .split(",")[0]
      .trim();

    return `${protocol}://${host}`;
  } catch {
    return DEFAULT_SITE_URL;
  }
}
