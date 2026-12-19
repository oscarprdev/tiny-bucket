import { beforeEach, describe, expect, it, vi } from "vitest";

import { isSignedIn } from "@/lib/auth/session";
import { getBucket, type BucketClient } from "@/lib/bucket/client";
import type { Listing } from "@/lib/bucket/types";

import { deleteItem, listFolders, moveItem } from "./actions";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ isSignedIn: vi.fn() }));
vi.mock("@/lib/bucket/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bucket/client")>()),
  getBucket: vi.fn(),
}));

const bucket = {
  move: vi.fn<BucketClient["move"]>(),
  list: vi.fn<BucketClient["list"]>(),
  deleteFile: vi.fn<BucketClient["deleteFile"]>(),
  deleteFolder: vi.fn<BucketClient["deleteFolder"]>(),
};

beforeEach(() => {
  vi.mocked(isSignedIn).mockResolvedValue(true);
  vi.mocked(getBucket).mockReturnValue(bucket as unknown as BucketClient);
  bucket.move.mockResolvedValue({ from: "", to: "", moved: 1 });
  bucket.deleteFile.mockResolvedValue();
  bucket.deleteFolder.mockResolvedValue(1);
});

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
    vi.mocked(isSignedIn).mockResolvedValue(false);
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
    vi.mocked(isSignedIn).mockResolvedValue(false);
    expect(await listFolders()).toEqual(signedOut);
    expect(bucket.list).not.toHaveBeenCalled();
  });
});
