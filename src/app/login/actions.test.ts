import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { login, loginAsDemo, logout, signUp } from "./actions";

const browser = vi.hoisted(() => ({ ip: "1.1.1.1" }));

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": browser.ip }),
  cookies: async () => ({ get: () => ({ value: "cookie-token" }), set: vi.fn(), delete: vi.fn() }),
}));

/** Stands in for Auth Manager: the real client runs against this fetch. */
const authFetch = vi.fn<typeof fetch>();
const lines: string[] = [];

const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const signedIn = async () => answer(200, { user: { id: "user-1" } }, { "set-auth-token": "secret-token" });
const wrongPassword = async () => answer(401, { code: "INVALID_EMAIL_OR_PASSWORD" });

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const credentials = { name: "Ada", email: "ada@example.com", password: "secret password" };

beforeEach(() => {
  vi.stubGlobal("fetch", authFetch);
  vi.stubEnv("DEMO_EMAIL", "demo@example.com");
  vi.stubEnv("DEMO_PASSWORD", "demo password");
  authFetch.mockReset();
  lines.length = 0;
  vi.spyOn(console, "info").mockImplementation((line: string) => lines.push(line));
  vi.spyOn(console, "warn").mockImplementation((line: string) => lines.push(line));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const events = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);

describe("rate limits", () => {
  it("stops the sixth parallel guess before Auth Manager", async () => {
    browser.ip = "2.2.2.2";
    authFetch.mockImplementation(wrongPassword);
    const results = await Promise.all(Array.from({ length: 6 }, () => login(null, form(credentials))));

    expect(authFetch).toHaveBeenCalledTimes(5);
    expect(results.at(-1)).toMatchObject({ error: expect.stringMatching(/Too many attempts/) });
  });

  it("doesn't count an outage as a wrong password", async () => {
    browser.ip = "3.3.3.3";
    authFetch.mockImplementation(async () => answer(503, null));
    for (let attempt = 0; attempt < 6; attempt += 1) await login(null, form(credentials));

    expect(authFetch).toHaveBeenCalledTimes(6);
  });

  it("limits demo sign-in and sign-up", async () => {
    browser.ip = "4.4.4.4";
    authFetch.mockImplementation(signedIn);
    for (let attempt = 0; attempt < 10; attempt += 1) await loginAsDemo("/files");
    expect(await loginAsDemo("/files")).toMatchObject({ error: expect.stringMatching(/Too many attempts/) });
    expect(authFetch).toHaveBeenCalledTimes(10);

    authFetch.mockClear();
    for (let attempt = 0; attempt < 5; attempt += 1) await signUp(null, form(credentials));
    expect(await signUp(null, form(credentials))).toMatchObject({ error: expect.stringMatching(/Too many attempts/) });
    expect(authFetch).toHaveBeenCalledTimes(5);
  });
});

/** The body of the last request to Auth Manager. */
const sent = () => JSON.parse(authFetch.mock.calls.at(-1)?.[1]?.body as string) as Record<string, unknown>;

describe("passwords", () => {
  it("sends spaces around a password unchanged", async () => {
    browser.ip = "6.6.6.6";
    authFetch.mockImplementation(signedIn);
    const spaced = { name: " Ada ", email: " Ada@Example.com ", password: "  secret password  " };

    await login(null, form(spaced));
    expect(sent()).toEqual({ email: "ada@example.com", password: "  secret password  " });

    await signUp(null, form(spaced));
    expect(sent()).toMatchObject({ name: "Ada", email: "ada@example.com", password: "  secret password  " });
  });

  it.each(["", "x".repeat(1025)])("refuses an empty or oversized password", async (password) => {
    browser.ip = "7.7.7.7";
    expect(await login(null, form({ ...credentials, password }))).toMatchObject({ error: expect.any(String) });
    expect(await signUp(null, form({ ...credentials, password }))).toMatchObject({ error: expect.any(String) });
    expect(authFetch).not.toHaveBeenCalled();
  });
});

describe("security events", () => {
  it("never logs the password, token or email", async () => {
    browser.ip = "5.5.5.5";
    authFetch.mockImplementationOnce(wrongPassword);
    await login(null, form(credentials));
    authFetch.mockImplementation(signedIn);
    await login(null, form(credentials));
    await loginAsDemo("/files");
    await signUp(null, form(credentials));
    authFetch.mockImplementation(async () => answer(503, null));
    await logout();

    expect(events()).toMatchObject([
      { event: "sign_in", outcome: "denied", code: "invalid_credentials" },
      { event: "sign_in", outcome: "ok", userId: "user-1" },
      { event: "demo_sign_in", outcome: "ok" },
      { event: "sign_up", outcome: "ok" },
      { event: "sign_out", outcome: "failed" },
    ]);
    for (const secret of ["secret password", "demo password", "secret-token", "cookie-token", "@example.com"]) {
      expect(lines.join("\n")).not.toContain(secret);
    }
  });
});
