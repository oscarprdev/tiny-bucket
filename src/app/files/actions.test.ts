import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthUnavailableError } from "@/lib/auth/manager";
import { NO_ACCESS_MESSAGE } from "@/lib/auth/owner";
import type { BucketClient } from "@/lib/bucket/client";
import { DEMO_LIMITS, DemoQuota, UnlimitedQuota } from "@/lib/bucket/quota";
import type { Listing } from "@/lib/bucket/types";
import type { Snapshot } from "@/lib/bucket/usage";
import { getWorkspace, type Workspace } from "@/lib/bucket/workspace";

import { createFolder, deleteItem, listFolders, moveItem, renameItem } from "./actions";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/bucket/workspace", () => ({ getWorkspace: vi.fn() }));

const bucket = {
  move: vi.fn<BucketClient["move"]>(),
  createFolder: vi.fn<BucketClient["createFolder"]>(),
  list: vi.fn<BucketClient["list"]>(),
  deleteFile: vi.fn<BucketClient["deleteFile"]>(),
  deleteFolder: vi.fn<BucketClient["deleteFolder"]>(),
};

beforeEach(() => {
  vi.mocked(getWorkspace).mockResolvedValue(workspace(new UnlimitedQuota()));
  bucket.move.mockResolvedValue({ from: "", to: "", moved: 1 });
  bucket.createFolder.mockResolvedValue({ path: "", name: "" });
  bucket.deleteFile.mockResolvedValue();
  bucket.deleteFolder.mockResolvedValue(1);
});

function workspace(quota: Workspace["quota"], scope: Workspace["scope"] = "personal"): Workspace {
  return { scope, bucket: bucket as unknown as BucketClient, quota };
}

function demoWorkspace(snapshot: Partial<Snapshot>): Workspace {
  const full: Snapshot = { files: [], folders: [], complete: true, ...snapshot };
  return workspace(new DemoQuota(DEMO_LIMITS, async () => full), "demo");
}

function page(listing: Partial<Listing>): Listing {
  return { folder: "", folders: [], files: [], nextCursor: null, ...listing };
}

const signedOut = { ok: false, error: expect.stringMatching(/signed out/) };

describe("moveItem", () => {
  it("moves a file into a folder, keeping its name", async () => {
    expect(await moveItem("inbox/cat.png", "photos/2026")).toEqual({ ok: true });
    expect(bucket.move).toHaveBeenCalledWith({ from: "inbox/cat.png", to: "photos/2026/cat.png" });
  });

  it("moves a whole folder", async () => {
    await moveItem("inbox/trip/", "");
    expect(bucket.move).toHaveBeenCalledWith({ from: "inbox/trip/", to: "trip/" });
  });

  it("refuses signed-out callers", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    expect(await moveItem("cat.png", "photos")).toEqual(signedOut);
    expect(bucket.move).not.toHaveBeenCalled();
  });

  it("refuses to move a folder inside itself or to where it already is", async () => {
    expect(await moveItem("photos/", "photos/2026")).toMatchObject({ ok: false });
    expect(await moveItem("photos/cat.png", "photos")).toMatchObject({ ok: false });
    expect(bucket.move).not.toHaveBeenCalled();
  });

  it("refuses unsafe paths and non-string arguments", async () => {
    expect(await moveItem("cat.png", "../other")).toMatchObject({ ok: false });
    expect(await moveItem("../cat.png", "photos")).toMatchObject({ ok: false });
    expect(await moveItem(42 as unknown as string, "photos")).toMatchObject({ ok: false });
    expect(bucket.move).not.toHaveBeenCalled();
  });
});

describe("deleteItem", () => {
  it("deletes a file or a folder", async () => {
    await deleteItem("photos/cat.png");
    await deleteItem("photos/");
    expect(bucket.deleteFile).toHaveBeenCalledWith("photos/cat.png");
    expect(bucket.deleteFolder).toHaveBeenCalledWith("photos/");
  });

  it.each(["", "/", "photos/../"])("never deletes %j", async (path) => {
    expect(await deleteItem(path)).toMatchObject({ ok: false });
    expect(bucket.deleteFolder).not.toHaveBeenCalled();
    expect(bucket.deleteFile).not.toHaveBeenCalled();
  });
});

describe("listFolders", () => {
  it("collects folders from markers and from every file's parents, across pages", async () => {
    bucket.list
      .mockResolvedValueOnce(
        page({
          folders: [{ path: "empty/", name: "empty" }],
          files: [{ folder: "photos/2026/trip/" } as Listing["files"][number]],
          nextCursor: "next",
        }),
      )
      .mockResolvedValueOnce(page({ files: [{ folder: "" } as Listing["files"][number]] }));

    expect(await listFolders()).toEqual({
      ok: true,
      folders: ["empty/", "photos/", "photos/2026/", "photos/2026/trip/"],
    });
    expect(bucket.list).toHaveBeenLastCalledWith("", { cursor: "next", recursive: true });
  });

  it("refuses signed-out callers", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    expect(await listFolders()).toEqual(signedOut);
    expect(bucket.list).not.toHaveBeenCalled();
  });
});

describe("with an account that isn't the owner or the demo", () => {
  it.each([
    ["listFolders", () => listFolders()],
    ["createFolder", () => createFolder("", "Trip")],
    ["renameItem", () => renameItem("a.txt", "b.txt")],
    ["moveItem", () => moveItem("a.txt", "photos")],
    ["deleteItem", () => deleteItem("a.txt")],
  ])("refuses %s without reaching the bucket", async (_name, call) => {
    vi.mocked(getWorkspace).mockResolvedValue("refused");
    for (const method of Object.values(bucket)) method.mockClear();
    expect(await call()).toEqual({ ok: false, error: NO_ACCESS_MESSAGE });
    for (const method of Object.values(bucket)) expect(method).not.toHaveBeenCalled();
  });
});

describe.each([
  ["createFolder", () => createFolder("", "Trip")],
  ["renameItem", () => renameItem("a.txt", "b.txt")],
  ["deleteItem", () => deleteItem("a.txt")],
])("%s without a checked session", (_name, call) => {
  beforeEach(() => {
    for (const method of Object.values(bucket)) method.mockClear();
  });

  it("refuses signed-out callers", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    expect(await call()).toEqual(signedOut);
    for (const method of Object.values(bucket)) expect(method).not.toHaveBeenCalled();
  });

  it("says the sign-in can't be checked during an outage", async () => {
    vi.mocked(getWorkspace).mockRejectedValue(new AuthUnavailableError());
    expect(await call()).toEqual({ ok: false, error: expect.stringMatching(/check your sign-in/) });
    for (const method of Object.values(bucket)) expect(method).not.toHaveBeenCalled();
  });
});

describe("security events", () => {
  it("logs the owner's paths but not the demo's", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const logged = () => JSON.parse(info.mock.calls.at(-1)?.[0] as string) as Record<string, unknown>;

    await deleteItem("private/cat.png");
    expect(logged()).toMatchObject({ event: "delete", outcome: "ok", path: "private/cat.png" });
    await moveItem("private/cat.png", "photos");
    expect(logged()).toMatchObject({ event: "move", path: "private/cat.png", to: "photos/cat.png" });
    await renameItem("private/cat.png", "dog.png");
    expect(logged()).toMatchObject({ event: "rename", to: "private/dog.png" });

    vi.mocked(getWorkspace).mockResolvedValue(demoWorkspace({}));
    await deleteItem("private/cat.png");
    expect(logged()).toMatchObject({ event: "delete", scope: "demo" });
    expect(logged()).not.toHaveProperty("path");
    info.mockRestore();
  });
});

describe("with the demo account", () => {
  it("creates its one folder, then points to it instead of making a second", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(demoWorkspace({}));
    expect(await createFolder("", "Trip")).toEqual({ ok: true });

    vi.mocked(getWorkspace).mockResolvedValue(demoWorkspace({ folders: ["Trip/"] }));
    bucket.createFolder.mockClear();
    expect(await createFolder("", "Other")).toEqual({
      ok: false,
      error: "Demo accounts can have 1 folder. Use the one you have or delete it first.",
    });
    expect(bucket.createFolder).not.toHaveBeenCalled();
  });

  it("won't move a file into a new folder when its folder already exists", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(
      demoWorkspace({ files: [{ key: "a.txt", size: 10 }], folders: ["Trip/"] }),
    );
    expect(await moveItem("a.txt", "Other")).toMatchObject({ ok: false, error: expect.stringMatching(/1 folder/) });
    expect(bucket.move).not.toHaveBeenCalled();

    expect(await moveItem("a.txt", "Trip")).toEqual({ ok: true });
  });

  it("still lets it delete when it is at the limit", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(demoWorkspace({ folders: ["Trip/"] }));
    expect(await deleteItem("Trip/")).toEqual({ ok: true });
  });
});
