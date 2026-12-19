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

function fail(client: string, times: number, at = now) {
  for (let attempt = 0; attempt < times; attempt += 1) limit.recordFailedLogin(client, at);
}

describe("login rate limit", () => {
  it("allows four failures and blocks the fifth for 15 minutes", () => {
    fail("1.1.1.1", 4);
    expect(limit.loginRetryAfter("1.1.1.1", now)).toBe(0);
    fail("1.1.1.1", 1);
    expect(limit.loginRetryAfter("1.1.1.1", now)).toBe(15 * MINUTE);
  });

  it("only blocks the client that failed", () => {
    fail("1.1.1.1", 5);
    expect(limit.loginRetryAfter("2.2.2.2", now)).toBe(0);
  });

  it("lets the client try again once the window ends", () => {
    fail("1.1.1.1", 5);
    expect(limit.loginRetryAfter("1.1.1.1", now + 15 * MINUTE)).toBe(0);
  });

  it("forgets a client's failures after it signs in", () => {
    fail("1.1.1.1", 4);
    limit.clearFailedLogins("1.1.1.1");
    fail("1.1.1.1", 4);
    expect(limit.loginRetryAfter("1.1.1.1", now)).toBe(0);
  });

  it("blocks everyone after 25 failures across clients", () => {
    for (let client = 0; client < 25; client += 1) fail(`10.0.0.${client}`, 1);
    expect(limit.loginRetryAfter("9.9.9.9", now)).toBe(15 * MINUTE);
  });
});
