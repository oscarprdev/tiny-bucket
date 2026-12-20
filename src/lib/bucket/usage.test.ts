import { describe, expect, it } from "vitest";

import { applyChange, measure, type Snapshot } from "./usage";

const base: Snapshot = {
  files: [
    { key: "root.txt", size: 10 },
    { key: "Trip/day1/a.jpg", size: 100 },
  ],
  folders: ["Empty/"],
  complete: true,
};

describe("measure", () => {
  it("counts files, bytes and every folder, including the ones files imply", () => {
    expect(measure(base)).toEqual({ files: 2, bytes: 110, folders: 3 });
  });

  it("doesn't count a folder twice", () => {
    expect(measure({ ...base, folders: ["Trip/", "Trip/day1/"] }).folders).toBe(2);
  });
});

describe("applyChange", () => {
  it("replaces a file uploaded over an existing key", () => {
    const next = applyChange(base, { type: "upload", key: "root.txt", size: 50 });
    expect(measure(next)).toEqual({ files: 2, bytes: 150, folders: 3 });
  });

  it("moves a file, and a folder with everything inside", () => {
    const file = applyChange(base, { type: "move", from: "root.txt", to: "Trip/root.txt" });
    expect(file.files.map((item) => item.key)).toContain("Trip/root.txt");

    const folder = applyChange(base, { type: "move", from: "Trip/", to: "Trip 2/" });
    expect(folder.files.map((item) => item.key)).toContain("Trip 2/day1/a.jpg");
    expect(measure(folder).folders).toBe(3);
  });

  it("doesn't touch the original", () => {
    applyChange(base, { type: "folder", path: "New/" });
    expect(base.folders).toEqual(["Empty/"]);
  });
});
