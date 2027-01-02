import { describe, expect, it } from "vitest";

import {
  baseName,
  encodePath,
  fileUrl,
  folderFromSegments,
  folderHref,
  isSafePath,
  parentFolder,
  toFolderPath,
  validateName,
} from "./paths";

describe("isSafePath", () => {
  it.each(["", "notes.txt", "photos/", "photos/2026/cat.png", "café/ñandú.png", "a b/c#d?.txt"])(
    "accepts %j",
    (path) => {
      expect(isSafePath(path)).toBe(true);
    },
  );

  it.each([
    ["a parent segment", "photos/../secret.txt"],
    ["a bare parent", "../"],
    ["a dot segment", "./photos/"],
    ["an empty segment", "photos//cat.png"],
    ["a leading slash", "/photos/"],
    ["a control character", "photos/\u0000.png"],
    ["a newline", "photos/a\nb.png"],
    ["a key over 1,024 bytes", "a".repeat(1025)],
  ])("rejects %s", (_, path) => {
    expect(isSafePath(path)).toBe(false);
  });
});

describe("validateName", () => {
  it("accepts a normal name", () => {
    expect(validateName("Report 2026.pdf")).toBeNull();
  });

  it.each([
    ["", "Enter a name."],
    ["   ", "Enter a name."],
    ["a/b", "Names can't contain “/”."],
    ["..", "Choose a different name."],
    ["bell\u0007", "Names can't contain control characters."],
    ["é".repeat(128), "That name is too long."],
  ])("rejects %j", (name, message) => {
    expect(validateName(name)).toBe(message);
  });
});

describe("folderFromSegments", () => {
  it("decodes the URL-encoded segments Next.js passes to pages", () => {
    expect(folderFromSegments(["my%20photos", "caf%C3%A9"])).toBe("my photos/café/");
    expect(folderFromSegments(undefined)).toBe("");
  });

  it("round-trips with folderHref", () => {
    const folder = "Archive 2026/100% done/";
    const segments = folderHref(folder).replace("/files/", "").split("/");
    expect(folderFromSegments(segments)).toBe(folder);
  });

  it("returns null for broken encoding", () => {
    expect(folderFromSegments(["bad%E0%A4%A"])).toBeNull();
  });
});

describe("folder paths", () => {
  it("normalizes a typed folder path", () => {
    expect(toFolderPath(" /photos/2026/ ")).toBe("photos/2026/");
    expect(toFolderPath("")).toBe("");
  });

  it("finds the parent folder and the name", () => {
    expect(parentFolder("photos/2026/cat.png")).toBe("photos/2026/");
    expect(parentFolder("photos/2026/")).toBe("photos/");
    expect(parentFolder("cat.png")).toBe("");
    expect(baseName("photos/2026/cat.png")).toBe("cat.png");
    expect(baseName("photos/2026/")).toBe("2026");
  });
});

describe("file URLs", () => {
  it("encodes each segment but keeps the slashes", () => {
    expect(encodePath("my photos/a#1.png")).toBe("my%20photos/a%231.png");
  });

  it("builds same-origin URLs with options", () => {
    expect(fileUrl("a b.png")).toBe("/api/files/a%20b.png");
    expect(fileUrl("a.png", { download: true, version: "abc", token: "t1" })).toBe(
      "/api/files/a.png?download=1&rev=abc&t=t1",
    );
  });
});
