import { describe, expect, it } from "vitest";

import type { AppSession } from "./manager";
import { isOwnerSession, ownerEmail } from "./owner";

function session(email: string, emailVerified = true): AppSession {
  return {
    user: { id: "user-1", email, name: "Someone", emailVerified },
    session: { id: "session-1", expiresAt: "2030-01-01T00:00:00.000Z" },
    app: null,
  };
}

const env = { OWNER_EMAIL: "owner@example.com" };

describe("ownerEmail", () => {
  it("normalizes case and spaces", () => {
    expect(ownerEmail({ OWNER_EMAIL: "  Owner@Example.com " })).toBe("owner@example.com");
  });

  it.each([undefined, "", "  "])("is null for %j", (value) => {
    expect(ownerEmail({ OWNER_EMAIL: value })).toBeNull();
  });
});

describe("isOwnerSession", () => {
  it("accepts the verified owner, ignoring case and spaces", () => {
    expect(isOwnerSession(session("OWNER@example.com "), env)).toBe(true);
    expect(isOwnerSession(session("owner@example.com"), { OWNER_EMAIL: " Owner@Example.com " })).toBe(true);
  });

  it("refuses another account", () => {
    expect(isOwnerSession(session("other@example.com"), env)).toBe(false);
  });

  it("refuses an unverified email", () => {
    expect(isOwnerSession(session("owner@example.com", false), env)).toBe(false);
    const unknown = session("owner@example.com");
    delete (unknown.user as { emailVerified?: boolean }).emailVerified;
    expect(isOwnerSession(unknown, env)).toBe(false);
  });

  it.each([undefined, "", "  "])("refuses everyone when OWNER_EMAIL is %j", (value) => {
    expect(isOwnerSession(session("owner@example.com"), { OWNER_EMAIL: value })).toBe(false);
    expect(isOwnerSession(session(""), { OWNER_EMAIL: value })).toBe(false);
  });
});
