import { describe, expect, it } from "vitest";

import { folderOptions } from "./folders";

const folders = ["docs/", "docs/2026/", "photos/", "photos/2026/", "photos/cats/"];
const paths = (options: { path: string }[]) => options.map((option) => option.path);

describe("folderOptions", () => {
  it("lists the root and every folder except the current one when nothing is typed", () => {
    expect(paths(folderOptions(folders, "", "docs/report.pdf"))).toEqual([
      "",
      "docs/2026/",
      "photos/",
      "photos/2026/",
      "photos/cats/",
    ]);
  });

  it("narrows the list to folders whose path contains the text", () => {
    expect(paths(folderOptions(folders, "cat", "notes.txt"))).toEqual(["photos/cats/"]);
  });

  it("ignores case", () => {
    expect(paths(folderOptions(folders, "CATS", "notes.txt"))).toEqual(["photos/cats/"]);
  });

  it("puts an exact match first, then folders whose name starts with the text", () => {
    expect(paths(folderOptions(folders, "photos", "notes.txt"))).toEqual(["photos/", "photos/2026/", "photos/cats/"]);
    expect(paths(folderOptions([...folders, "archive/old-2026-photos/"], "2026", "notes.txt"))).toEqual([
      "docs/2026/",
      "photos/2026/",
      "archive/old-2026-photos/",
    ]);
  });

  it("leaves out a folder and everything inside it when that folder is moving", () => {
    expect(paths(folderOptions(folders, "", "photos/"))).toEqual(["docs/", "docs/2026/"]);
    expect(folderOptions(folders, "photos/new", "photos/")).toEqual([]);
  });

  it("offers to create the typed path when nothing matches", () => {
    expect(folderOptions(folders, "music/live", "notes.txt")).toEqual([{ path: "music/live/", isNew: true }]);
  });

  it("never offers an unsafe path", () => {
    expect(folderOptions(folders, "music/../..", "notes.txt")).toEqual([]);
  });
});
