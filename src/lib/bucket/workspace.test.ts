import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthUnavailableError, type AppSession } from "@/lib/auth/manager";
import { getSession } from "@/lib/auth/session";

import { getBucket, type BucketClient } from "./client";
import { getWorkspace, requireWorkspace, workspaceFor } from "./workspace";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("./client", () => ({ getBucket: vi.fn() }));

function signedInAs(email: string, { emailVerified = true, role = "member" } = {}) {
  const session: AppSession = {
    user: { id: "user-1", email, name: "Someone", emailVerified },
    session: { id: "session-1", expiresAt: "2030-01-01T00:00:00.000Z" },
    app: { id: "app-1", slug: "tiny-bucket", name: "Tiny Bucket", role, permissions: [] },
  };
  vi.mocked(getSession).mockResolvedValue(session);
}

beforeEach(() => {
  vi.stubEnv("OWNER_EMAIL", "owner@example.com");
  vi.stubEnv("DEMO_EMAIL", "demo@example.com");
  vi.stubEnv("DEMO_PASSWORD", "demo password");
  vi.mocked(getBucket).mockReturnValue({} as unknown as BucketClient);
  vi.mocked(getBucket).mockClear();
  vi.mocked(redirect).mockClear();
});

async function scopeOf() {
  const workspace = await getWorkspace();
  return typeof workspace === "string" || !workspace ? workspace : workspace.scope;
}

describe("getWorkspace", () => {
  it("is null when signed out", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect(await getWorkspace()).toBeNull();
  });

  it("gives no workspace when the session can't be checked", async () => {
    vi.mocked(getSession).mockRejectedValue(new AuthUnavailableError());
    await expect(getWorkspace()).rejects.toThrow(AuthUnavailableError);
    expect(getBucket).not.toHaveBeenCalled();
  });

  // The refusals run first, so no cached workspace can hide a call to getBucket.
  it("refuses another account", async () => {
    signedInAs("other@example.com");
    expect(await scopeOf()).toBe("refused");
    expect(getBucket).not.toHaveBeenCalled();
  });

  it("refuses the owner's email while it is unverified", async () => {
    signedInAs("owner@example.com", { emailVerified: false });
    expect(await scopeOf()).toBe("refused");
    expect(getBucket).not.toHaveBeenCalled();
  });

  it.each(["", "  "])("refuses everyone but the demo when OWNER_EMAIL is %j", async (value) => {
    vi.stubEnv("OWNER_EMAIL", value);
    signedInAs("owner@example.com");
    expect(await scopeOf()).toBe("refused");
    expect(getBucket).not.toHaveBeenCalled();
  });

  it("gives the owner the personal bucket", async () => {
    signedInAs("Owner@Example.com");
    expect(await scopeOf()).toBe("personal");
  });

  it("gives the demo account its folder, by role or by email", async () => {
    signedInAs("someone@example.com", { role: "demo" });
    expect(await scopeOf()).toBe("demo");
    signedInAs("demo@example.com");
    expect(await scopeOf()).toBe("demo");
  });

  it("keeps the demo account a demo when it is also named as owner", async () => {
    vi.stubEnv("OWNER_EMAIL", "demo@example.com");
    signedInAs("demo@example.com");
    expect(await scopeOf()).toBe("demo");
  });

  it("doesn't need OWNER_EMAIL for the demo", async () => {
    vi.stubEnv("OWNER_EMAIL", "");
    signedInAs("demo@example.com");
    expect(await scopeOf()).toBe("demo");
  });
});

describe("security events", () => {
  it("logs a refused account", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    signedInAs("other@example.com");
    await getWorkspace();
    const line = warn.mock.calls.at(-1)?.[0] as string;
    expect(JSON.parse(line)).toMatchObject({ event: "access", outcome: "denied", code: "refused", userId: "user-1" });
    expect(line).not.toContain("@example.com");
    warn.mockRestore();
  });

  it("never keeps a user ID on the shared workspace", async () => {
    signedInAs("owner@example.com");
    const workspace = await getWorkspace();
    expect(workspace).toMatchObject({ scope: "personal", userId: "user-1" });
    expect(workspaceFor("personal")).not.toHaveProperty("userId");
  });
});

describe("requireWorkspace", () => {
  it("passes a refusal through without redirecting", async () => {
    signedInAs("other@example.com");
    expect(await requireWorkspace()).toBe("refused");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends signed-out visitors to the login page", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    await requireWorkspace();
    expect(redirect).toHaveBeenCalledWith("/login");
  });
});
