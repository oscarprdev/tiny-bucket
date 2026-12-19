import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { isSignedIn } from "@/lib/auth/session";
import { createFileToken } from "@/lib/auth/token";
import { BucketError, getBucket, type BucketClient } from "@/lib/bucket/client";

import { GET } from "./route";

vi.mock("@/lib/auth/session", () => ({ isSignedIn: vi.fn() }));
vi.mock("@/lib/bucket/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bucket/client")>()),
  getBucket: vi.fn(),
}));

const download = vi.fn<BucketClient["download"]>();

beforeEach(() => {
  vi.stubEnv("APP_PASSWORD", "correct horse battery");
  vi.stubEnv("SESSION_SECRET", "s".repeat(32));
  vi.mocked(isSignedIn).mockResolvedValue(true);
  vi.mocked(getBucket).mockReturnValue({ download } as unknown as BucketClient);
  download.mockResolvedValue(new Response("hello", { headers: { "content-type": "text/plain" } }));
});

function get(key: string, query = "") {
  const request = new NextRequest(`http://localhost/api/files/${key}${query}`);
  return GET(request, { params: Promise.resolve({ key: key.split("/") }) });
}

describe("GET /api/files/[...key]", () => {
  it("refuses keys that could point somewhere else", async () => {
    const response = await get("photos/../secret.txt");
    expect(response.status).toBe(404);
    expect(download).not.toHaveBeenCalled();
  });

  it("refuses signed-out visitors without reaching the bucket", async () => {
    vi.mocked(isSignedIn).mockResolvedValue(false);
    const response = await get("notes.txt");
    expect(response.status).toBe(401);
    expect(download).not.toHaveBeenCalled();
  });

  it("accepts a file token for that file only", async () => {
    vi.mocked(isSignedIn).mockResolvedValue(false);
    const token = createFileToken("photos/cat.png");
    expect((await get("photos/cat.png", `?t=${token}`)).status).toBe(200);
    expect((await get("photos/dog.png", `?t=${token}`)).status).toBe(401);
  });

  it("sandboxes files and stops browsers sniffing their type", async () => {
    const response = await get("notes.txt");
    expect(response.headers.get("content-security-policy")).toBe("sandbox; frame-ancestors 'self'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("downloads HTML and SVG instead of opening them", async () => {
    download.mockResolvedValue(new Response("<script>", { headers: { "content-type": "image/svg+xml" } }));
    const response = await get("art/logo.svg");
    expect(response.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''logo.svg");
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("lets only real PDFs skip the sandbox", async () => {
    download.mockResolvedValue(new Response("%PDF", { headers: { "content-type": "application/pdf" } }));
    expect((await get("a.pdf")).headers.get("content-security-policy")).toBe("frame-ancestors 'self'");

    download.mockResolvedValue(new Response("<h1>", { headers: { "content-type": "application/pdf, text/html" } }));
    expect((await get("b.pdf")).headers.get("content-security-policy")).toContain("sandbox");
  });

  it("keeps thumbnails fetched with a token cached for a day at most", async () => {
    const token = createFileToken("cat.png");
    const response = await get("cat.png", `?v=etag&t=${token}`);
    expect(response.headers.get("cache-control")).toBe("private, max-age=86400");
  });

  it("passes the proxy's status through on errors", async () => {
    download.mockRejectedValue(new BucketError("missing", 404, "not_found"));
    const response = await get("gone.txt");
    expect(response.status).toBe(404);
    expect(await response.text()).toMatch(/no longer exists/);
  });
});
