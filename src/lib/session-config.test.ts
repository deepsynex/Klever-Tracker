import { afterEach, describe, expect, it, vi } from "vitest";
import { endRejectedSession, mayRedirectToLogin } from "./session-config";

function cookieJar() {
  const deleted: string[] = [];
  const set: Record<string, string> = {};
  return {
    deleted,
    set,
    writer: {
      delete: (name: string) => deleted.push(name),
      set: (name: string, value: string) => {
        set[name] = value;
      },
    },
  };
}

describe("endRejectedSession", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("drops the session cookies of a rejected sign-in, leaving the dev fallback alone", () => {
    const jar = cookieJar();
    endRejectedSession(jar.writer, true);
    expect(jar.deleted).toEqual(["kt_session", "kt_user"]);
    expect(jar.set).toEqual({});
  });

  it("turns the dev fallback off when DEV_AUTH_TOKEN itself was rejected (no reload loop)", () => {
    vi.stubEnv("NODE_ENV", "development");
    const jar = cookieJar();
    endRejectedSession(jar.writer, false);
    expect(jar.deleted).toEqual(["kt_session", "kt_user"]);
    expect(jar.set).toEqual({ kt_signed_out: "1" });
  });

  it("never sets the dev sign-out cookie in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const jar = cookieJar();
    endRejectedSession(jar.writer, false);
    expect(jar.set).toEqual({});
  });
});

const headers = (names: string[]) => ({ has: (n: string) => names.includes(n.toLowerCase()) });

describe("mayRedirectToLogin", () => {
  it("redirects page loads", () => {
    expect(mayRedirectToLogin("GET", headers([]))).toBe(true);
    expect(mayRedirectToLogin("HEAD", headers([]))).toBe(true);
  });

  it("lets Server Actions (Log out) through, even when the session has already ended", () => {
    expect(mayRedirectToLogin("POST", headers(["next-action"]))).toBe(false);
    expect(mayRedirectToLogin("GET", headers(["next-action"]))).toBe(false);
  });

  it("never redirects other writes", () => {
    expect(mayRedirectToLogin("POST", headers([]))).toBe(false);
  });
});
