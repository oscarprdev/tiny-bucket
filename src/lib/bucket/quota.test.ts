import { describe, expect, it, vi } from "vitest";

import { DEMO_LIMITS, DemoQuota, UnlimitedQuota, demoViolation } from "./quota";
import type { Snapshot } from "./usage";

const MB = 1024 * 1024;

function snapshot(partial: Partial<Snapshot> = {}): Snapshot {
  return { files: [], folders: [], complete: true, ...partial };
}

function files(count: number, size = 1): Snapshot["files"] {
  return Array.from({ length: count }, (_, index) => ({ key: `f${index}.txt`, size }));
}

describe("demoViolation: files", () => {
  it("allows up to 5 files and turns away the sixth", () => {
    expect(
      demoViolation(DEMO_LIMITS, snapshot({ files: files(4) }), { type: "upload", key: "new.txt", size: 1 }),
    ).toBeNull();
    expect(demoViolation(DEMO_LIMITS, snapshot({ files: files(5) }), { type: "upload", key: "new.txt", size: 1 })).toBe(
      "Demo accounts can keep up to 5 files. Delete one to add another.",
    );
  });

  it("lets a file be replaced when the bucket is full", () => {
    expect(
      demoViolation(DEMO_LIMITS, snapshot({ files: files(5) }), { type: "upload", key: "f0.txt", size: 1 }),
    ).toBeNull();
  });

  it("says the bucket is full when there are more items than one page", () => {
    expect(demoViolation(DEMO_LIMITS, snapshot({ complete: false }), { type: "folder", path: "a/" })).toMatch(
      /up to 5 files/,
    );
  });
});

describe("demoViolation: size", () => {
  it("turns away a file bigger than the whole allowance, saying how big it is", () => {
    expect(demoViolation(DEMO_LIMITS, snapshot(), { type: "upload", key: "big.bin", size: 3 * MB })).toBe(
      "That file is 3 MB. Demo accounts can store up to 2 MB in total.",
    );
  });

  it("counts what is already stored", () => {
    const stored = snapshot({ files: [{ key: "a.bin", size: 1.5 * MB }] });
    expect(demoViolation(DEMO_LIMITS, stored, { type: "upload", key: "b.bin", size: 0.4 * MB })).toBeNull();
    expect(demoViolation(DEMO_LIMITS, stored, { type: "upload", key: "b.bin", size: 0.6 * MB })).toBe(
      "Demo accounts can store up to 2 MB, and 1.5 MB is already used. Delete a file to make room.",
    );
  });

  it("asks to try again when the size is unknown", () => {
    expect(demoViolation(DEMO_LIMITS, snapshot(), { type: "upload", key: "a.txt", size: null })).toMatch(/size/);
  });
});

describe("demoViolation: folders", () => {
  it("allows one folder and turns away a second", () => {
    expect(demoViolation(DEMO_LIMITS, snapshot(), { type: "folder", path: "Trip/" })).toBeNull();
    expect(demoViolation(DEMO_LIMITS, snapshot({ folders: ["Trip/"] }), { type: "folder", path: "Other/" })).toBe(
      "Demo accounts can have 1 folder. Use the one you have or delete it first.",
    );
  });

  it("counts folders that only exist because a file lives in them", () => {
    const stored = snapshot({ files: [{ key: "Trip/a.txt", size: 1 }] });
    expect(demoViolation(DEMO_LIMITS, stored, { type: "folder", path: "Other/" })).toMatch(/1 folder/);
  });

  it("counts nested folders, so a subfolder is a second folder", () => {
    expect(
      demoViolation(DEMO_LIMITS, snapshot({ folders: ["Trip/"] }), { type: "folder", path: "Trip/Day 1/" }),
    ).toMatch(/1 folder/);
  });

  it("turns away an upload that would create a folder", () => {
    expect(demoViolation(DEMO_LIMITS, snapshot(), { type: "upload", key: "a/b/c.txt", size: 1 })).toMatch(/1 folder/);
  });

  it("turns away a move into a new folder, but not into the existing one or the root", () => {
    const stored = snapshot({ files: [{ key: "a.txt", size: 1 }], folders: ["Trip/"] });
    expect(demoViolation(DEMO_LIMITS, stored, { type: "move", from: "a.txt", to: "New/a.txt" })).toMatch(/1 folder/);
    expect(demoViolation(DEMO_LIMITS, stored, { type: "move", from: "a.txt", to: "Trip/a.txt" })).toBeNull();
    const inside = snapshot({ files: [{ key: "Trip/a.txt", size: 1 }], folders: ["Trip/"] });
    expect(demoViolation(DEMO_LIMITS, inside, { type: "move", from: "Trip/a.txt", to: "a.txt" })).toBeNull();
  });

  it("lets the one folder be moved inside another path only if that adds no folder", () => {
    const stored = snapshot({ folders: ["Trip/"] });
    expect(demoViolation(DEMO_LIMITS, stored, { type: "move", from: "Trip/", to: "Moved/" })).toBeNull();
    expect(demoViolation(DEMO_LIMITS, stored, { type: "move", from: "Trip/", to: "Outer/Trip/" })).toMatch(/1 folder/);
  });
});

describe("DemoQuota", () => {
  it("runs the task only when the change is allowed", async () => {
    const quota = new DemoQuota(DEMO_LIMITS, async () => snapshot({ folders: ["Trip/"] }));
    const task = vi.fn(async () => "done");

    expect(await quota.guard({ type: "folder", path: "Other/" }, task)).toEqual({
      ok: false,
      error: expect.stringMatching(/1 folder/),
    });
    expect(task).not.toHaveBeenCalled();

    expect(await quota.guard({ type: "upload", key: "a.txt", size: 1 }, task)).toEqual({ ok: true, value: "done" });
  });

  it("checks one change at a time, so parallel uploads can't all pass the same count", async () => {
    let stored = files(4);
    const quota = new DemoQuota(DEMO_LIMITS, async () => snapshot({ files: stored }));
    const upload = (key: string) =>
      quota.guard({ type: "upload", key, size: 1 }, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        stored = [...stored, { key, size: 1 }];
      });

    const results = await Promise.all([upload("a.txt"), upload("b.txt"), upload("c.txt")]);
    expect(results.map((result) => result.ok)).toEqual([true, false, false]);
  });

  it("keeps going after a task fails", async () => {
    const quota = new DemoQuota(DEMO_LIMITS, async () => snapshot());
    await expect(quota.guard({ type: "folder", path: "a/" }, () => Promise.reject(new Error("boom")))).rejects.toThrow(
      "boom",
    );
    expect(await quota.guard({ type: "folder", path: "a/" }, async () => 1)).toEqual({ ok: true, value: 1 });
  });

  it("tells the browser the biggest file it may send", () => {
    expect(new DemoQuota(DEMO_LIMITS, async () => snapshot()).maxFileBytes).toBe(2 * MB);
    expect(new UnlimitedQuota().maxFileBytes).toBeNull();
  });
});

describe("UnlimitedQuota", () => {
  it("always runs the task", async () => {
    expect(
      await new UnlimitedQuota().guard({ type: "upload", key: "a", size: 50 * MB * 1024 }, async () => "ok"),
    ).toEqual({
      ok: true,
      value: "ok",
    });
  });
});
