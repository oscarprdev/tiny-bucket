import { createHmac } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFileToken, isSigningConfigured, verifyFileToken } from "./token";

const SECRET = "s".repeat(32);
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("OWNER_EMAIL", "owner@example.com");
});

/** A token as it was signed before personal tokens were bound to the owner. */
function oldToken(key: string, scope: string) {
  const signing = createHmac("sha256", SECRET).update("tiny-bucket:files").digest();
  const expiresAt = (Math.floor(Date.now() / DAY_MS) + 2) * DAY_MS;
  const signature = createHmac("sha256", signing).update(`file:${scope}:${expiresAt}:${key}`).digest("base64url");
  return `${scope}.${expiresAt}.${signature}`;
}

describe("configuration", () => {
  it("needs a 32+ character secret", () => {
    expect(isSigningConfigured()).toBe(true);
    vi.stubEnv("SESSION_SECRET", "too-short");
    expect(isSigningConfigured()).toBe(false);
  });

  it("signs nothing, and accepts nothing, when it isn't configured", () => {
    const token = createFileToken("a.png", "personal");
    vi.stubEnv("SESSION_SECRET", "");
    expect(createFileToken("a.png", "personal")).toBe("");
    expect(verifyFileToken("a.png", token)).toBeNull();
  });
});

describe("file tokens", () => {
  it("grants access to one file only", () => {
    const token = createFileToken("photos/cat.png", "personal");
    expect(verifyFileToken("photos/cat.png", token)).toBe("personal");
    expect(verifyFileToken("photos/dog.png", token)).toBeNull();
  });

  it("opens the bucket it was made for, and can't be moved to the other one", () => {
    const token = createFileToken("a.png", "demo");
    expect(verifyFileToken("a.png", token)).toBe("demo");
    expect(verifyFileToken("a.png", token.replace(/^demo/, "personal"))).toBeNull();
    expect(verifyFileToken("a.png", token.replace(/^demo/, "other"))).toBeNull();
  });

  it("expires within a day", () => {
    const now = Date.UTC(2026, 11, 19, 12);
    const token = createFileToken("a.png", "personal", now);
    expect(verifyFileToken("a.png", token, now + 12 * HOUR_MS - 1)).toBe("personal");
    expect(verifyFileToken("a.png", token, now + DAY_MS)).toBeNull();
  });

  it("rejects a token with a changed expiry or signature", () => {
    const token = createFileToken("a.png", "personal");
    const [scope, expiresAt, signature] = token.split(".");
    expect(verifyFileToken("a.png", `${scope}.${Number(expiresAt) + 1}.${signature}`)).toBeNull();
    expect(verifyFileToken("a.png", `${scope}.${expiresAt}.${signature.slice(0, -1)}x`)).toBeNull();
  });

  it.each(["", "abc", "1.2.3", "..."])("rejects the malformed token %j", (token) => {
    expect(verifyFileToken("a.png", token)).toBeNull();
  });

  it("signs every thumbnail URL out when the secret changes", () => {
    const token = createFileToken("a.png", "personal");
    vi.stubEnv("SESSION_SECRET", "t".repeat(32));
    expect(verifyFileToken("a.png", token)).toBeNull();
  });
});

describe("the owner", () => {
  it("rejects personal tokens signed before they were bound to the owner", () => {
    expect(verifyFileToken("a.png", oldToken("a.png", "personal"))).toBeNull();
  });

  it("rejects personal tokens once the owner changes", () => {
    const token = createFileToken("a.png", "personal");
    vi.stubEnv("OWNER_EMAIL", "next@example.com");
    expect(verifyFileToken("a.png", token)).toBeNull();
  });

  it.each(["", "  "])("signs and accepts no personal token when OWNER_EMAIL is %j", (value) => {
    const token = createFileToken("a.png", "personal");
    vi.stubEnv("OWNER_EMAIL", value);
    expect(createFileToken("a.png", "personal")).toBe("");
    expect(verifyFileToken("a.png", token)).toBeNull();
  });

  it("ignores case and spaces in OWNER_EMAIL", () => {
    const token = createFileToken("a.png", "personal");
    vi.stubEnv("OWNER_EMAIL", " Owner@Example.com ");
    expect(verifyFileToken("a.png", token)).toBe("personal");
  });

  it("isn't needed for demo tokens, whose signatures haven't changed", () => {
    vi.stubEnv("OWNER_EMAIL", "");
    expect(verifyFileToken("a.png", createFileToken("a.png", "demo"))).toBe("demo");
    expect(verifyFileToken("a.png", oldToken("a.png", "demo"))).toBe("demo");
  });
});
