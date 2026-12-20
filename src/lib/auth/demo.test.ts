import { describe, expect, it } from "vitest";

import { demoCredentials, isDemoSession } from "./demo";
import type { AppSession } from "./manager";

describe("demoCredentials", () => {
  it("returns the account when both variables are set", () => {
    expect(demoCredentials({ DEMO_EMAIL: " Demo@Example.com ", DEMO_PASSWORD: "secret-pass" })).toEqual({
      email: "demo@example.com",
      password: "secret-pass",
    });
  });

  it("returns null when either one is missing or empty", () => {
    expect(demoCredentials({})).toBeNull();
    expect(demoCredentials({ DEMO_EMAIL: "demo@example.com" })).toBeNull();
    expect(demoCredentials({ DEMO_EMAIL: "", DEMO_PASSWORD: "secret-pass" })).toBeNull();
  });
});

function session(email: string, role: string | null): AppSession {
  return {
    user: { id: "u1", email, name: "Someone", emailVerified: true },
    session: { id: "s1", expiresAt: "2030-01-01T00:00:00Z" },
    app: role ? { id: "a1", slug: "tiny-bucket", name: "Tiny Bucket", role, permissions: [] } : null,
  };
}

describe("isDemoSession", () => {
  const env = { DEMO_EMAIL: "demo@example.com", DEMO_PASSWORD: "secret-pass" };

  it("recognises the demo role", () => {
    expect(isDemoSession(session("anyone@example.com", "demo"), {})).toBe(true);
  });

  it("recognises the demo email even when its role was changed", () => {
    expect(isDemoSession(session("Demo@Example.com", "member"), env)).toBe(true);
    expect(isDemoSession(session("demo@example.com", null), env)).toBe(true);
  });

  it("leaves everyone else alone", () => {
    expect(isDemoSession(session("owner@example.com", "admin"), env)).toBe(false);
    expect(isDemoSession(session("owner@example.com", "member"), {})).toBe(false);
  });
});
