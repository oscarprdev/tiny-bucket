import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { endSession, redirectSignedIn } from "./session";

const browser = vi.hoisted(() => ({ token: undefined as string | undefined, delete: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (browser.token ? { value: browser.token } : undefined),
    delete: browser.delete,
  }),
}));

/** Stands in for Auth Manager: the real client runs against this fetch. */
const authFetch = vi.fn<typeof fetch>();

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const sessionFor = (email: string, role = "member") => ({
  user: { id: "user-1", email, name: "Someone", emailVerified: true },
  session: { id: "session-1", expiresAt: "2030-01-01T00:00:00.000Z" },
  app: { id: "app-1", slug: "tiny-bucket", name: "Tiny Bucket", role, permissions: [] },
});

beforeEach(() => {
  browser.token = "token";
  vi.stubGlobal("fetch", authFetch);
  authFetch.mockReset();
  browser.delete.mockReset();
  vi.mocked(redirect).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("endSession", () => {
  it("clears the cookie even when Auth Manager can't end the session", async () => {
    let clearedFirst = false;
    authFetch.mockImplementation(async () => {
      clearedFirst = browser.delete.mock.calls.length > 0;
      return answer(503, null);
    });

    expect(await endSession()).toBe(false);
    expect(browser.delete).toHaveBeenCalledWith("tb_session");
    expect(clearedFirst).toBe(true);
  });
});

describe("redirectSignedIn", () => {
  it.each([
    ["the owner", sessionFor("owner@example.com")],
    ["the demo", sessionFor("demo@example.com", "demo")],
    ["another account", sessionFor("other@example.com")],
  ])("sends a valid session of %s to the files", async (_name, session) => {
    authFetch.mockResolvedValue(answer(200, session));
    await redirectSignedIn();
    expect(redirect).toHaveBeenCalledWith("/files");
  });

  it.each([
    ["the token is unknown", () => Promise.resolve(answer(200, null))],
    ["the token is rejected", () => Promise.resolve(answer(401, { code: "UNAUTHORIZED" }))],
    ["Auth Manager rate limits", () => Promise.resolve(answer(429, { code: "TOO_MANY_REQUESTS" }))],
    ["Auth Manager fails", () => Promise.resolve(answer(500, { code: "INTERNAL" }))],
    ["Auth Manager is unreachable", () => Promise.reject(new Error("ECONNREFUSED"))],
    ["Auth Manager hangs", () => Promise.reject(new DOMException("timed out", "TimeoutError"))],
  ])("stays on the page when %s", async (_name, respond) => {
    authFetch.mockImplementation(respond);
    await redirectSignedIn();
    expect(authFetch).toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("doesn't ask Auth Manager without a cookie", async () => {
    browser.token = undefined;
    await redirectSignedIn();
    expect(authFetch).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
