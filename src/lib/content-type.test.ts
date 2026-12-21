import { describe, expect, it } from "vitest";

import { isGenericContentType, resolveContentType } from "./content-type";

describe("resolveContentType", () => {
  it("keeps a useful stored type", () => {
    expect(resolveContentType("image/png", "photo.jpg")).toBe("image/png");
    expect(resolveContentType("text/plain; charset=utf-8", "a.md")).toBe("text/plain; charset=utf-8");
  });

  it("guesses from the extension when the stored type is missing or generic", () => {
    expect(resolveContentType("application/octet-stream", "Captura 2026.PNG")).toBe("image/png");
    expect(resolveContentType("", "clip.mp4")).toBe("video/mp4");
    expect(resolveContentType(null, "doc.pdf")).toBe("application/pdf");
    expect(resolveContentType("binary/octet-stream", "song.mp3")).toBe("audio/mpeg");
  });

  it("stays generic when the extension is unknown", () => {
    expect(resolveContentType("application/octet-stream", "data.bin")).toBe("application/octet-stream");
    expect(resolveContentType("", "README")).toBe("application/octet-stream");
    expect(resolveContentType("", ".png")).toBe("application/octet-stream");
  });
});

describe("isGenericContentType", () => {
  it("recognises types that say nothing", () => {
    expect(isGenericContentType("Application/Octet-Stream; x=1")).toBe(true);
    expect(isGenericContentType(undefined)).toBe(true);
    expect(isGenericContentType("image/png")).toBe(false);
  });
});
