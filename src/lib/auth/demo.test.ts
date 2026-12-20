import { describe, expect, it } from "vitest";

import { demoCredentials } from "./demo";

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
