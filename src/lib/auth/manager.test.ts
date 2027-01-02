import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES, AuthManager, AuthUnavailableError, appUrl, authErrorCode, createAuthManager } from "./manager";

const CONFIG = { baseUrl: "https://auth.test", appId: "tiny-bucket", appUrl: "https://bucket.test" };

type Call = { url: string; init: RequestInit };

/** An AuthManager whose fetch answers with `respond` and records every call. */
function manager(respond: (url: string, init: RequestInit) => Response) {
  const calls: Call[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push({ url, init: init ?? {} });
    return respond(url, init ?? {});
  };
  return { auth: new AuthManager({ ...CONFIG, fetch }), calls };
}

/** A fetch that never answers: only its abort signal can end it. */
const hangingFetch: typeof globalThis.fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });

const bodyOf = (call: Call) => JSON.parse(call.init.body as string) as Record<string, unknown>;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("signIn", () => {
  it("returns the bearer token Auth Manager sets, sending the app id and origin", async () => {
    const { auth, calls } = manager(() => json(200, { user: {} }, { "set-auth-token": "tok" }));

    expect(await auth.signIn({ email: "a@b.c", password: "secret-1" })).toEqual({ ok: true, data: { token: "tok" } });

    const [call] = calls;
    expect(call.url).toBe("https://auth.test/api/auth/sign-in/email");
    expect(call.init.method).toBe("POST");
    expect(call.init.headers).toMatchObject({ "x-app-id": "tiny-bucket", origin: "https://bucket.test" });
    expect(bodyOf(call)).toEqual({ email: "a@b.c", password: "secret-1" });
  });

  it("turns a wrong password into a plain message", async () => {
    const { auth } = manager(() =>
      json(401, { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }),
    );
    expect(await auth.signIn({ email: "a@b.c", password: "nope" })).toEqual({
      ok: false,
      code: "invalid_credentials",
      error: AUTH_MESSAGES.invalid_credentials,
    });
  });

  it("asks for verification when the email isn't verified yet", async () => {
    const { auth } = manager(() => json(403, { code: "EMAIL_NOT_VERIFIED" }));
    expect(await auth.signIn({ email: "a@b.c", password: "secret-1" })).toMatchObject({ code: "email_not_verified" });
  });

  it("fails softly when Auth Manager can't be reached or sends no token", async () => {
    const down = manager(() => {
      throw new Error("ECONNREFUSED");
    });
    expect(await down.auth.signIn({ email: "a@b.c", password: "secret-1" })).toMatchObject({ code: "unavailable" });

    const noToken = manager(() => json(200, { user: {} }));
    expect(await noToken.auth.signIn({ email: "a@b.c", password: "secret-1" })).toMatchObject({ ok: false });
  });
});

describe("signUp", () => {
  it("sends the verification link back to this app's login page", async () => {
    const { auth, calls } = manager(() => json(200, { token: null, user: {} }));

    expect(await auth.signUp({ name: "Ada", email: "a@b.c", password: "secret-1" })).toEqual({
      ok: true,
      data: { token: null },
    });
    expect(bodyOf(calls[0])).toMatchObject({ callbackURL: "https://bucket.test/login?verified=1" });
  });

  it("explains when the account already exists", async () => {
    const { auth } = manager(() => json(422, { code: "USER_ALREADY_EXISTS" }));
    expect(await auth.signUp({ name: "Ada", email: "a@b.c", password: "secret-1" })).toMatchObject({
      code: "user_exists",
      error: AUTH_MESSAGES.user_exists,
    });
  });
});

describe("getSession", () => {
  it("forwards the token as a bearer and returns the session", async () => {
    const session = { user: { id: "u1", email: "a@b.c", name: "Ada", emailVerified: true }, session: {}, app: null };
    const { auth, calls } = manager(() => json(200, session));

    expect(await auth.getSession("tok")).toEqual(session);
    expect(calls[0].init.headers).toMatchObject({ authorization: "Bearer tok", "x-app-id": "tiny-bucket" });
  });

  it("is null for a token Auth Manager doesn't accept", async () => {
    expect(await manager(() => json(401, { code: "UNAUTHORIZED" })).auth.getSession("x")).toBeNull();
    expect(await manager(() => json(403, { code: "BANNED_USER" })).auth.getSession("x")).toBeNull();
    expect(await manager(() => json(200, null)).auth.getSession("x")).toBeNull();
    expect(await manager(() => json(200, {})).auth.getSession("x")).toBeNull();
  });

  it.each([
    [
      "is down",
      () => {
        throw new Error("down");
      },
    ],
    ["answers 429", () => json(429, { code: "TOO_MANY_REQUESTS" })],
    ["answers 500", () => json(500, { code: "INTERNAL" })],
    ["answers 400", () => json(400, { code: "UNKNOWN_APP" })],
    ["sends something unreadable", () => new Response("<html>", { status: 200 })],
  ])("throws when Auth Manager %s", async (_name, respond) => {
    await expect(manager(respond).auth.getSession("x")).rejects.toThrow(AuthUnavailableError);
  });

  it("gives up on a check that hangs", async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    const auth = new AuthManager({ ...CONFIG, fetch: hangingFetch });

    const check = auth.getSession("tok");
    timeout.abort();

    await expect(check).rejects.toThrow(AuthUnavailableError);
    expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    timeoutSpy.mockRestore();
  });

  it("gives up on a sign-in that hangs", async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    const auth = new AuthManager({ ...CONFIG, fetch: hangingFetch });

    const attempt = auth.signIn({ email: "a@b.c", password: "secret-1" });
    timeout.abort();

    expect(await attempt).toMatchObject({ ok: false, code: "unavailable" });
    expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    timeoutSpy.mockRestore();
  });
});

describe("signOut", () => {
  it("says when sign-out fails", async () => {
    expect(await manager(() => json(200, { success: true })).auth.signOut("tok")).toBe(true);
    // The token is already dead.
    expect(await manager(() => json(401, { code: "UNAUTHORIZED" })).auth.signOut("tok")).toBe(true);
    expect(await manager(() => json(503, null)).auth.signOut("tok")).toBe(false);
    expect(
      await manager(() => {
        throw new Error("down");
      }).auth.signOut("tok"),
    ).toBe(false);

    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    const attempt = new AuthManager({ ...CONFIG, fetch: hangingFetch }).signOut("tok");
    timeout.abort();
    expect(await attempt).toBe(false);
    timeoutSpy.mockRestore();
  });
});

describe("authErrorCode", () => {
  it.each([
    [429, undefined, "rate_limited"],
    [400, "PASSWORD_TOO_SHORT", "weak_password"],
    [403, "BANNED_USER", "banned"],
    [401, "SOMETHING_NEW", "invalid_credentials"],
    [500, undefined, "unavailable"],
  ])("maps %i %s to %s", (status, code, expected) => {
    expect(authErrorCode(status, code)).toBe(expected);
  });
});

describe("configuration", () => {
  it("defaults to the deployed Auth Manager and this app's slug", () => {
    const auth = createAuthManager({});
    expect(auth.forgotPasswordUrl()).toBe("https://tiny-auth-manager.vercel.app/forgot-password");
  });

  it("knows its own URL from APP_URL, then Vercel, then localhost", () => {
    expect(appUrl({ APP_URL: "https://bucket.test/" })).toBe("https://bucket.test");
    expect(appUrl({ VERCEL_PROJECT_PRODUCTION_URL: "tiny-bucket.vercel.app" })).toBe("https://tiny-bucket.vercel.app");
    expect(appUrl({})).toBe("http://localhost:3000");
  });
});
