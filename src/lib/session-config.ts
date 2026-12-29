// Shared by proxy.ts (no server-only import allowed there) and the server session helpers.
export const SESSION_COOKIE = "kt_session";
export const USER_COOKIE = "kt_user";
/** Set on logout so the dev-only DEV_AUTH_TOKEN auto sign-in stays off until the next real sign-in. */
export const SIGNED_OUT_COOKIE = "kt_signed_out";

/**
 * Whether the proxy may answer a request with a redirect to the login page. Only page loads: a
 * Server Action (a POST with a `Next-Action` header, e.g. Log out) must reach its action, because the
 * client can't read a login page as an action reply ("An unexpected response was received from the
 * server"). Actions check the session themselves; Log out without one just clears the cookies.
 */
export function mayRedirectToLogin(method: string, headers: { has(name: string): boolean }): boolean {
  if (headers.has("next-action")) return false;
  return method === "GET" || method === "HEAD";
}

/** Dev-only fallback token from DEV_AUTH_TOKEN: never in production, and not after the user signed out. */
export function devAuthToken(signedOut: boolean): string | undefined {
  if (process.env.NODE_ENV === "production" || signedOut) return undefined;
  return process.env.DEV_AUTH_TOKEN || undefined;
}

/** The cookie half of a NextResponse (structural, so this file needs no next/server import). */
type ResponseCookieWriter = {
  delete(name: string): unknown;
  set(name: string, value: string, options: { httpOnly: boolean; secure: boolean; sameSite: "lax"; path: string }): unknown;
};

/**
 * The API answered "Unauthenticated." to a BFF route: drop the session cookies. When the rejected
 * token was the DEV_AUTH_TOKEN fallback (no session cookie), also turn the fallback off as Log out
 * does. Otherwise the proxy keeps treating the browser as signed in, sends /login straight back to
 * the page, which fails again: an endless reload loop whenever DEV_AUTH_TOKEN is stale.
 */
export function endRejectedSession(cookies: ResponseCookieWriter, hadSessionCookie: boolean): void {
  cookies.delete(SESSION_COOKIE);
  cookies.delete(USER_COOKIE);
  if (!hadSessionCookie && process.env.NODE_ENV !== "production") {
    cookies.set(SIGNED_OUT_COOKIE, "1", { httpOnly: true, secure: false, sameSite: "lax", path: "/" });
  }
}

// Google OAuth 2.0 PKCE & state cookies (temporary 10-minute lifetime during auth flow)
export const GOOGLE_OAUTH_STATE_COOKIE = "kt_google_state";
export const GOOGLE_OAUTH_VERIFIER_COOKIE = "kt_google_verifier";

// Klever tokens never expire server-side (api-alignment.md B4). The cookie lifetime caps how
// long a browser keeps one until a logout mutation and token expiry exist on the backend.
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

// "/track" is the public live-location page opened from a share link (no sign-in).
export const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset-password", "/track"] as const;

export function isPublicPath(pathWithoutLocale: string): boolean {
  return PUBLIC_PATHS.some((p) => pathWithoutLocale === p || pathWithoutLocale.startsWith(`${p}/`));
}
