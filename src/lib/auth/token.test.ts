import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFileToken, isSigningConfigured, verifyFileToken } from "./token";

const SECRET = "s".repeat(32);
const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", SECRET);
});

describe("configuration", () => {
  it("needs a 32+ character secret", () => {
    expect(isSigningConfigured()).toBe(true);
    vi.stubEnv("SESSION_SECRET", "too-short");
    expect(isSigningConfigured()).toBe(false);
  });

  it("signs nothing, and accepts nothing, when it isn't configured", () => {
    const token = createFileToken("a.png");
    vi.stubEnv("SESSION_SECRET", "");
    expect(createFileToken("a.png")).toBe("");
    expect(verifyFileToken("a.png", token)).toBe(false);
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

  it("rejects a token with a changed expiry or signature", () => {
    const token = createFileToken("a.png");
    const [expiresAt, signature] = token.split(".");
    expect(verifyFileToken("a.png", `${Number(expiresAt) + 1}.${signature}`)).toBe(false);
    expect(verifyFileToken("a.png", `${expiresAt}.${signature.slice(0, -1)}x`)).toBe(false);
  });

  it.each(["", "abc", "1.2.3", "..."])("rejects the malformed token %j", (token) => {
    expect(verifyFileToken("a.png", token)).toBe(false);
  });

  it("signs every thumbnail URL out when the secret changes", () => {
    const token = createFileToken("a.png");
    vi.stubEnv("SESSION_SECRET", "t".repeat(32));
    expect(verifyFileToken("a.png", token)).toBe(false);
  });
});
