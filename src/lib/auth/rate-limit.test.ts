import { beforeEach, describe, expect, it, vi } from "vitest";

type RateLimit = typeof import("./rate-limit");

const MINUTE = 60 * 1000;
const now = Date.UTC(2026, 11, 19, 12);
let limit: RateLimit;

// Counts live in module state, so every test gets a fresh copy of the module.
beforeEach(async () => {
  vi.resetModules();
  limit = await import("./rate-limit");
});

const reserve = (client: string, at = now) => limit.reserveAttempt("sign_in", client, at);
const refused = (retryAfterMs: number) => ({ ok: false, retryAfterMs });

/** The attempts of 12 that one client gets through. */
const allowed = (kind: "demo_sign_in" | "sign_up") =>
  Array.from({ length: 12 }, () => limit.reserveAttempt(kind, "1.1.1.1", now)).filter((attempt) => attempt.ok);

/** A wrong password keeps the attempt it reserved. */
function fail(client: string, times: number, at = now) {
  for (let attempt = 0; attempt < times; attempt += 1) reserve(client, at);
}

/** A sign-in that works gives its attempt back. */
function succeed(client: string) {
  const attempt = reserve(client);
  if (attempt.ok) attempt.refund();
}

const delayFor = (client: string) => {
  const attempt = reserve(client);
  return attempt.ok ? attempt.delayMs : "refused";
};

describe("sign-in rate limit", () => {
  it("allows five failures and refuses the next for 15 minutes", () => {
    fail("1.1.1.1", 4);
    expect(reserve("1.1.1.1")).toMatchObject({ ok: true, delayMs: 0 });
    expect(reserve("1.1.1.1")).toEqual(refused(15 * MINUTE));
  });

  it("only refuses the client that failed", () => {
    fail("1.1.1.1", 5);
    expect(reserve("2.2.2.2")).toMatchObject({ ok: true });
  });

  it("lets the client try again once the window ends", () => {
    fail("1.1.1.1", 5);
    expect(reserve("1.1.1.1", now + 15 * MINUTE)).toMatchObject({ ok: true });
  });

  it("counts parallel attempts, before any of them has an answer", () => {
    const attempts = Array.from({ length: 6 }, () => reserve("1.1.1.1"));
    expect(attempts.map((attempt) => attempt.ok)).toEqual([true, true, true, true, true, false]);
  });

  it("keeps earlier failures after a success", () => {
    fail("1.1.1.1", 4);
    succeed("1.1.1.1");
    fail("1.1.1.1", 1);
    expect(reserve("1.1.1.1")).toEqual(refused(15 * MINUTE));
  });

  it("slows everyone down but blocks nobody after 25 failures elsewhere", () => {
    for (let client = 0; client < 25; client += 1) fail(`10.0.0.${client}`, 1);
    const delays = Array.from({ length: 6 }, (_, index) => delayFor(`9.9.9.${index}`));
    expect(delays).toEqual([250, 500, 1000, 2000, 3000, 3000]);
  });

  it("keeps the count across clients out of reach of a client named *", () => {
    fail("*", 5);
    for (let client = 0; client < 20; client += 1) fail(`10.0.0.${client}`, 1);
    expect(delayFor("9.9.9.9")).toBe(250);
  });

  it("never lets an old attempt's refund lower a newer window", () => {
    const old = reserve("1.1.1.1");
    fail("1.1.1.1", 5, now + 15 * MINUTE);
    if (old.ok) old.refund();
    expect(reserve("1.1.1.1", now + 15 * MINUTE)).toEqual(refused(15 * MINUTE));
  });

  it("forgets expired clients", () => {
    for (let client = 0; client < 3; client += 1) fail(`10.0.0.${client}`, 1);
    fail("1.1.1.1", 1, now + 15 * MINUTE);
    expect(limit.trackedClients()).toBe(1);
  });

  it("counts demo sign-ins and sign-ups on their own, up to 10 and 5", () => {
    expect(allowed("demo_sign_in")).toHaveLength(10);
    expect(allowed("sign_up")).toHaveLength(5);
    expect(reserve("1.1.1.1")).toMatchObject({ ok: true });
  });
});
