import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkPassword,
  createFileToken,
  createSessionToken,
  isAuthConfigured,
  verifyFileToken,
  verifySessionToken,
} from "./token";

const PASSWORD = "correct horse battery";
const SECRET = "s".repeat(32);
const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.stubEnv("APP_PASSWORD", PASSWORD);
  vi.stubEnv("SESSION_SECRET", SECRET);
});

describe("configuration", () => {
  it("is configured with a 12+ character password and a 32+ character secret", () => {
    expect(isAuthConfigured()).toBe(true);
  });

  it("refuses a short password or secret", () => {
    vi.stubEnv("APP_PASSWORD", "short");
    expect(isAuthConfigured()).toBe(false);
    vi.stubEnv("APP_PASSWORD", PASSWORD);
    vi.stubEnv("SESSION_SECRET", "too-short");
    expect(isAuthConfigured()).toBe(false);
  });

  it("can't sign anyone in when it isn't configured", () => {
    vi.stubEnv("SESSION_SECRET", "");
    expect(checkPassword(PASSWORD)).toBe(false);
    expect(() => createSessionToken()).toThrow("Login isn't configured");
    expect(createFileToken("a.png")).toBe("");
  });
});

describe("checkPassword", () => {
  it("accepts only the exact password", () => {
    expect(checkPassword(PASSWORD)).toBe(true);
    expect(checkPassword(`${PASSWORD} `)).toBe(false);
    expect(checkPassword("")).toBe(false);
  });
});

describe("session tokens", () => {
  it("verifies a fresh token", () => {
    const { token } = createSessionToken();
    expect(verifySessionToken(token)).toBe(true);
  });

  it("rejects an expired token", () => {
    const { token, expires } = createSessionToken();
    expect(verifySessionToken(token, expires.getTime() + 1)).toBe(false);
  });

  it("rejects a token with a changed expiry or signature", () => {
    const { token } = createSessionToken();
    const [expiresAt, signature] = token.split(".");
    expect(verifySessionToken(`${Number(expiresAt) + 1}.${signature}`)).toBe(false);
    expect(verifySessionToken(`${expiresAt}.${signature.slice(0, -1)}x`)).toBe(false);
  });

  it.each(["", "abc", "1.2.3", "..."])("rejects the malformed token %j", (token) => {
    expect(verifySessionToken(token)).toBe(false);
  });

  it("signs everyone out when the password changes", () => {
    const { token } = createSessionToken();
    vi.stubEnv("APP_PASSWORD", "a brand new password");
    expect(verifySessionToken(token)).toBe(false);
  });
});

describe("file tokens", () => {
  it("grants access to one file only", () => {
    const token = createFileToken("photos/cat.png");
    expect(verifyFileToken("photos/cat.png", token)).toBe(true);
    expect(verifyFileToken("photos/dog.png", token)).toBe(false);
  });

  it("expires within two days", () => {
    const now = Date.UTC(2026, 11, 19, 12);
    const token = createFileToken("a.png", now);
    expect(verifyFileToken("a.png", token, now + DAY_MS)).toBe(true);
    expect(verifyFileToken("a.png", token, now + 2 * DAY_MS)).toBe(false);
  });

  it("can't be used as a session, and a session can't be used as a file token", () => {
    expect(verifySessionToken(createFileToken("a.png"))).toBe(false);
    expect(verifyFileToken("a.png", createSessionToken().token)).toBe(false);
  });
});
