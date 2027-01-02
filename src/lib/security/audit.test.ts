import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { audit } from "./audit";

const info = vi.fn<typeof console.info>();
const warn = vi.fn<typeof console.warn>();

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(info);
  vi.spyOn(console, "warn").mockImplementation(warn);
  info.mockClear();
  warn.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const logged = (spy: typeof info) => JSON.parse(spy.mock.calls[0][0] as string) as Record<string, unknown>;

describe("audit", () => {
  it("writes one line of JSON, even with newlines in a path", () => {
    audit({ event: "delete", outcome: "ok", scope: "personal", userId: "user-1", path: 'a\n{"event":"x"}.txt' });

    expect(info).toHaveBeenCalledOnce();
    expect(info.mock.calls[0][0]).not.toContain("\n");
    expect(logged(info)).toMatchObject({ event: "delete", outcome: "ok", path: 'a\n{"event":"x"}.txt' });
    expect(logged(info).time).toEqual(expect.any(String));
  });

  it("warns about denials and turns unknown codes into internal", () => {
    audit({ event: "upload", outcome: "failed", code: "https://proxy.test/?key=secret" });

    expect(info).not.toHaveBeenCalled();
    expect(logged(warn).code).toBe("internal");
  });

  it("leaves out paths for any bucket but the owner's, and fields it doesn't know", () => {
    const entry = { event: "move", outcome: "ok", scope: "demo", path: "a", to: "b", email: "a@b.c" } as const;
    audit(entry);

    expect(Object.keys(logged(info)).toSorted()).toEqual(["event", "outcome", "scope", "time"]);
  });
});
