import { describe, expect, it } from "vitest";

import { BucketRoot } from "./root";

describe("BucketRoot for the whole bucket", () => {
  const root = new BucketRoot();

  it("leaves every path as it is", () => {
    expect(root.toBucket("a/b.txt")).toBe("a/b.txt");
    expect(root.toBucket("")).toBe("");
    expect(root.fromBucket("a/b.txt")).toBe("a/b.txt");
  });
});

describe("BucketRoot for a folder", () => {
  const root = new BucketRoot("demo-bucket/");

  it("puts paths inside the folder", () => {
    expect(root.toBucket("a.txt")).toBe("demo-bucket/a.txt");
    expect(root.toBucket("Trip/")).toBe("demo-bucket/Trip/");
  });

  it("allows the folder itself only when asked", () => {
    expect(root.toBucket("")).toBeNull();
    expect(root.toBucket("", { allowRoot: true })).toBe("demo-bucket/");
  });

  it("refuses paths that could climb out of the folder", () => {
    for (const path of ["../a.txt", "a/../../b.txt", "./a.txt", "a//b.txt", "/a.txt", "a\u0000b"]) {
      expect(root.toBucket(path)).toBeNull();
    }
  });

  it("takes the folder off the paths it gives back", () => {
    expect(root.fromBucket("demo-bucket/Trip/a.txt")).toBe("Trip/a.txt");
    expect(root.fromBucket("demo-bucket/")).toBeNull();
    expect(root.fromBucket("demo-bucket/", { allowRoot: true })).toBe("");
  });

  it("hides paths outside the folder, including look-alike names", () => {
    expect(root.fromBucket("secret.txt")).toBeNull();
    expect(root.fromBucket("demo-bucket-2/a.txt")).toBeNull();
  });

  it("only accepts a folder path as its prefix", () => {
    expect(() => new BucketRoot("demo-bucket")).toThrow(/ending in "\/"/);
    expect(() => new BucketRoot("../")).toThrow(/ending in "\/"/);
  });
});
