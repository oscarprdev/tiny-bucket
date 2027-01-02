import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthUnavailableError } from "@/lib/auth/manager";
import { NO_ACCESS_MESSAGE } from "@/lib/auth/owner";
import { createFileToken } from "@/lib/auth/token";
import { BucketError, type BucketClient } from "@/lib/bucket/client";
import { DEMO_LIMITS, DemoQuota, UnlimitedQuota } from "@/lib/bucket/quota";
import { getWorkspace, workspaceFor, type Workspace } from "@/lib/bucket/workspace";

import { GET, PUT } from "./route";

vi.mock("@/lib/bucket/workspace", () => ({ getWorkspace: vi.fn(), workspaceFor: vi.fn() }));

const download = vi.fn<BucketClient["download"]>();
const upload = vi.fn<BucketClient["upload"]>();
const demoFiles = vi.fn<() => { key: string; size: number }[]>();

function workspace(scope: Workspace["scope"]): Workspace {
  const bucket = { download, upload } as unknown as BucketClient;
  const quota =
    scope === "demo"
      ? new DemoQuota(DEMO_LIMITS, async () => ({ files: demoFiles(), folders: [], complete: true }))
      : new UnlimitedQuota();
  return { scope, bucket, quota };
}

beforeEach(() => {
  vi.stubEnv("APP_PASSWORD", "correct horse battery");
  vi.stubEnv("SESSION_SECRET", "s".repeat(32));
  vi.stubEnv("OWNER_EMAIL", "owner@example.com");
  vi.mocked(getWorkspace).mockResolvedValue(workspace("personal"));
  vi.mocked(workspaceFor).mockImplementation(workspace);
  demoFiles.mockReturnValue([]);
  upload.mockResolvedValue({ key: "a.txt" } as Awaited<ReturnType<BucketClient["upload"]>>);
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
    vi.mocked(getWorkspace).mockResolvedValue(null);
    const response = await get("notes.txt");
    expect(response.status).toBe(401);
    expect(download).not.toHaveBeenCalled();
  });

  it("refuses an account that isn't the owner or the demo", async () => {
    vi.mocked(getWorkspace).mockResolvedValue("refused");
    download.mockClear();
    const response = await get("notes.txt");
    expect(response.status).toBe(403);
    expect(await response.text()).toBe(NO_ACCESS_MESSAGE);
    expect(download).not.toHaveBeenCalled();
  });

  it("answers 503, not 401, when the session can't be checked", async () => {
    vi.mocked(getWorkspace).mockRejectedValue(new AuthUnavailableError());
    download.mockClear();
    const response = await get("notes.txt");
    expect(response.status).toBe(503);
    expect(await response.text()).toMatch(/check your sign-in/);
    expect(download).not.toHaveBeenCalled();
  });

  it("guesses the type from the name when the bucket's is generic", async () => {
    download.mockResolvedValue(new Response("png", { headers: { "content-type": "application/octet-stream" } }));
    expect((await get("photos/cat.png")).headers.get("content-type")).toBe("image/png");

    download.mockResolvedValue(new Response("x", { headers: { "content-type": "application/octet-stream" } }));
    expect((await get("photos/data.bin")).headers.get("content-type")).toBe("application/octet-stream");
  });

  it("accepts a file token for that file only", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    download.mockImplementation(async () => new Response("png", { headers: { "content-type": "image/png" } }));
    const token = createFileToken("photos/cat.png", "personal");
    expect((await get("photos/cat.png", `?t=${token}`)).status).toBe(200);
    expect((await get("photos/dog.png", `?t=${token}`)).status).toBe(401);
  });

  it.each(["", "next@example.com"])("drops a personal token when OWNER_EMAIL becomes %j", async (owner) => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    const token = createFileToken("cat.png", "personal");
    vi.stubEnv("OWNER_EMAIL", owner);
    download.mockClear();
    expect((await get("cat.png", `?t=${token}`)).status).toBe(401);
    expect(download).not.toHaveBeenCalled();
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

  it("keeps thumbnails fetched with a token cached for 12 hours at most", async () => {
    download.mockResolvedValue(new Response("png", { headers: { "content-type": "image/png" } }));
    const token = createFileToken("cat.png", "personal");
    const response = await get("cat.png", `?rev=etag&t=${token}`);
    expect(response.headers.get("cache-control")).toBe("private, max-age=43200");
  });

  it.each(["?rev=etag", "?rev=etag&t=junk", "?v=etag", ""])(
    "makes the browser check a file again before reusing it (%j)",
    async (query) => {
      download.mockResolvedValue(new Response("png", { headers: { "content-type": "image/png" } }));
      expect((await get("cat.png", query)).headers.get("cache-control")).toBe("private, no-cache");
    },
  );

  it("keeps a 304 free of type and sandbox headers", async () => {
    download.mockResolvedValue(
      new Response(null, { status: 304, headers: { "content-type": "application/octet-stream", etag: '"a"' } }),
    );
    const response = await get("scan", "?rev=a");
    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('"a"');
    expect(response.headers.get("content-type")).toBeNull();
    expect(response.headers.get("content-security-policy")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-cache");
  });

  it.each(["application/pdf", "text/plain"])("refuses a token for a file that isn't an image (%s)", async (type) => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    const cancel = vi.fn();
    download.mockResolvedValue(new Response(new ReadableStream({ cancel }), { headers: { "content-type": type } }));
    const response = await get("cat.png", `?t=${createFileToken("cat.png", "personal")}`);
    expect(response.status).toBe(403);
    expect(cancel).toHaveBeenCalled();
  });

  it("ignores download=1 with a token", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    download.mockResolvedValue(new Response("png", { headers: { "content-type": "image/png" } }));
    await get("cat.png", `?download=1&t=${createFileToken("cat.png", "personal")}`);
    expect(download).toHaveBeenLastCalledWith("cat.png", expect.objectContaining({ download: false }));
  });

  it("passes a 304 through for a token", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    download.mockResolvedValue(new Response(null, { status: 304 }));
    // No name to guess an image type from.
    const response = await get("photo", `?t=${createFileToken("photo", "personal")}`);
    expect(response.status).toBe(304);
  });

  it("passes the proxy's status through on errors", async () => {
    download.mockRejectedValue(new BucketError("missing", 404, "not_found"));
    const response = await get("gone.txt");
    expect(response.status).toBe(404);
    expect(await response.text()).toMatch(/no longer exists/);
  });
});

describe("buckets", () => {
  it("opens a file from the bucket named in its token", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    const token = createFileToken("cat.png", "demo");
    await get("cat.png", `?t=${token}`);
    expect(workspaceFor).toHaveBeenCalledWith("demo");
  });

  it("never lets a thumbnail token open another bucket", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    const token = createFileToken("cat.png", "demo");
    const forged = token.replace(/^demo/, "personal");
    expect((await get("cat.png", `?t=${forged}`)).status).toBe(401);
    expect(workspaceFor).not.toHaveBeenCalledWith("personal");
  });
});

function put(key: string, size: number, headers: Record<string, string> = {}) {
  const request = new NextRequest(`http://localhost/api/files/${key}`, {
    method: "PUT",
    headers: { "content-length": String(size), "content-type": "text/plain", ...headers },
    body: "x".repeat(size),
  });
  return PUT(request, { params: Promise.resolve({ key: key.split("/") }) });
}

describe("PUT /api/files/[...key]", () => {
  it("refuses signed-out visitors", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(null);
    expect((await put("a.txt", 3)).status).toBe(401);
    expect(upload).not.toHaveBeenCalled();
  });

  it("refuses an account that isn't the owner or the demo", async () => {
    vi.mocked(getWorkspace).mockResolvedValue("refused");
    upload.mockClear();
    const response = await put("a.txt", 3);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: NO_ACCESS_MESSAGE, code: "forbidden" });
    expect(upload).not.toHaveBeenCalled();
  });

  it("answers 503, not 401, when the session can't be checked", async () => {
    vi.mocked(getWorkspace).mockRejectedValue(new AuthUnavailableError());
    upload.mockClear();
    const response = await put("a.txt", 3);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "unavailable", error: expect.stringMatching(/sign-in/) });
    expect(upload).not.toHaveBeenCalled();
  });

  it.each(["https://evil.example", "null", "not a url", ""])(
    "refuses an upload from another site (%j)",
    async (origin) => {
      upload.mockClear();
      vi.mocked(getWorkspace).mockClear();
      const response = await put("a.txt", 3, { host: "localhost", origin });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "forbidden" });
      expect(getWorkspace).not.toHaveBeenCalled();
      expect(upload).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["the same origin", { host: "localhost", origin: "http://localhost" }],
    ["a forwarded host", { host: "internal:3000", "x-forwarded-host": "app.example", origin: "https://app.example" }],
    ["no origin", { host: "localhost" }],
  ])("accepts an upload with %s", async (_name, headers) => {
    expect((await put("a.txt", 3, headers)).status).toBe(201);
  });

  it("uploads without limits for the owner", async () => {
    expect((await put("a.txt", 3 * 1024 * 1024)).status).toBe(201);
  });

  it("turns a demo upload over the size limit away with a clear message", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(workspace("demo"));
    const response = await put("big.txt", 3 * 1024 * 1024);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "That file is 3 MB. Demo accounts can store up to 2 MB in total.",
      code: "demo_limit",
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it("turns away a sixth demo file", async () => {
    vi.mocked(getWorkspace).mockResolvedValue(workspace("demo"));
    demoFiles.mockReturnValue(Array.from({ length: 5 }, (_, index) => ({ key: `f${index}.txt`, size: 1 })));
    const response = await put("six.txt", 1);
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("Demo accounts can keep up to 5 files. Delete one to add another.");
  });
});
