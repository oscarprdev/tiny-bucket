import { afterEach, describe, expect, it, vi } from "vitest";

import { BucketClient, BucketError } from "./client";
import { BucketRoot } from "./root";

function setup(response: Response | (() => Promise<Response>), root?: BucketRoot, publicBaseUrl?: string) {
  const fetch = vi.fn<typeof globalThis.fetch>(typeof response === "function" ? response : async () => response);
  const client = new BucketClient({ baseUrl: "https://proxy.test/", apiKey: "secret-key", publicBaseUrl, root, fetch });
  const lastCall = () => {
    const [url, init] = fetch.mock.calls.at(-1) ?? [];
    return {
      url: url instanceof Request ? url.url : String(url),
      init: init ?? {},
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null,
    };
  };
  return { client, fetch, lastCall };
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

describe("BucketClient", () => {
  it("sends the API key and never follows redirects", async () => {
    const { client, lastCall } = setup(new Response(null, { status: 204 }));
    await client.deleteFile("photos/my cat.png");

    const { url, init, headers } = lastCall();
    expect(url).toBe("https://proxy.test/v1/objects/photos/my%20cat.png");
    expect(init.method).toBe("DELETE");
    expect(init.redirect).toBe("manual");
    expect(headers.get("authorization")).toBe("Bearer secret-key");
  });

  it("lists recursively and maps the proxy's fields", async () => {
    const { client, lastCall } = setup(
      json({
        folder: "",
        folders: [{ path: "docs/", name: "docs" }],
        files: [{ key: "docs/a.txt", name: "a.txt", folder: "docs/", size: 3, content_type: "text/plain" }],
        next_cursor: "",
      }),
    );
    const listing = await client.list("", { recursive: true });

    expect(new URL(lastCall().url).searchParams.get("recursive")).toBe("true");
    expect(listing.nextCursor).toBeNull();
    expect(listing.files[0]).toMatchObject({ key: "docs/a.txt", contentType: "text/plain", publicUrl: null });
  });

  it("guesses a file's type from its name when the bucket has none", async () => {
    const { client } = setup(
      json({
        folder: "",
        folders: [],
        files: [
          { key: "a.PNG", name: "a.PNG", folder: "", size: 1, content_type: "application/octet-stream" },
          { key: "b.mp4", name: "b.mp4", folder: "", size: 1 },
          { key: "c.png", name: "c.png", folder: "", size: 1, content_type: "image/webp" },
        ],
      }),
    );
    const { files } = await client.list("");
    expect(files.map((file) => file.contentType)).toEqual(["image/png", "video/mp4", "image/webp"]);
  });

  it("turns proxy errors into BucketErrors with their code", async () => {
    const { client } = setup(json({ error: { code: "already_exists", message: "exists" } }, 409));
    await expect(client.move({ from: "a.txt", to: "b.txt" })).rejects.toMatchObject({
      name: "BucketError",
      status: 409,
      code: "already_exists",
    });
  });

  it("reports a rejected API key without reading the body", async () => {
    const { client } = setup(new Response("nope", { status: 401 }));
    await expect(client.stat("a.txt")).rejects.toMatchObject({ status: 401, code: "unauthorized" });
  });

  it("treats a redirect as an error instead of following it", async () => {
    const { client } = setup(new Response(null, { status: 301, headers: { location: "https://evil.test/" } }));
    await expect(client.deleteFolder("photos/")).rejects.toBeInstanceOf(BucketError);
  });

  it("reports the proxy as unavailable when it can't be reached", async () => {
    const { client } = setup(() => Promise.reject(new TypeError("fetch failed")));
    await expect(client.stat("a.txt")).rejects.toMatchObject({ status: 503, code: "unavailable" });
  });
});

const photoListing = (publicUrl?: string) =>
  json({
    folder: "",
    folders: [],
    files: [{ key: "my photos/cat 1.png", name: "cat 1.png", folder: "my photos/", size: 1, public_url: publicUrl }],
  });

describe("BucketClient public links", () => {
  it("builds them from the Cloudflare public URL of the bucket", async () => {
    const { client } = setup(
      photoListing("http://localhost:8080/public/my%20photos/cat%201.png"),
      undefined,
      "https://pub-abc.r2.dev/",
    );
    const { files } = await client.list("");
    expect(files[0].publicUrl).toBe("https://pub-abc.r2.dev/my%20photos/cat%201.png");
  });

  it("keeps the proxy's link when no public URL is set", async () => {
    const { client } = setup(photoListing("https://files.test/public/a.png"));
    expect((await client.list("")).files[0].publicUrl).toBe("https://files.test/public/a.png");
  });

  it("links a folder's files by their real key in the bucket", async () => {
    const { client } = setup(
      json({
        folder: "demo-bucket/",
        folders: [],
        files: [{ key: "demo-bucket/a b.png", name: "a b.png", folder: "demo-bucket/", size: 1 }],
      }),
      new BucketRoot("demo-bucket/"),
      "https://files.example.com/base",
    );
    const { files } = await client.list("");
    expect(files[0]).toMatchObject({
      key: "a b.png",
      publicUrl: "https://files.example.com/base/demo-bucket/a%20b.png",
    });
  });

  it("rejects a public URL that isn't a full URL", () => {
    expect(() => setup(photoListing(), undefined, "pub-abc.r2.dev")).toThrow(/R2_PUBLIC_URL/);
    expect(() => setup(photoListing(), undefined, "ftp://pub-abc.r2.dev")).toThrow(/R2_PUBLIC_URL/);
  });
});

describe("BucketClient inside a folder", () => {
  const root = new BucketRoot("demo-bucket/");

  it("lists the folder as the top level and hides its prefix", async () => {
    const { client, lastCall } = setup(
      json({
        folder: "demo-bucket/",
        folders: [
          { path: "demo-bucket/Trip/", name: "Trip" },
          { path: "demo-bucket/", name: "demo-bucket" },
        ],
        files: [
          { key: "demo-bucket/a.txt", name: "a.txt", folder: "demo-bucket/", size: 1 },
          { key: "demo-bucket/Trip/b.txt", name: "b.txt", folder: "demo-bucket/Trip/", size: 2 },
          { key: "secret.txt", name: "secret.txt", folder: "", size: 3 },
        ],
      }),
      root,
    );
    const listing = await client.list("");

    expect(new URL(lastCall().url).searchParams.get("folder")).toBe("demo-bucket/");
    expect(listing.folder).toBe("");
    expect(listing.folders).toEqual([{ path: "Trip/", name: "Trip" }]);
    expect(listing.files.map((file) => [file.key, file.folder])).toEqual([
      ["a.txt", ""],
      ["Trip/b.txt", "Trip/"],
    ]);
  });

  it("places every request inside the folder", async () => {
    const { client, lastCall } = setup(async () => json({ deleted: 1 }), root);

    await client.deleteFile("Trip/my cat.png");
    expect(lastCall().url).toBe("https://proxy.test/v1/objects/demo-bucket/Trip/my%20cat.png");

    await client.deleteFolder("Trip/");
    expect(lastCall().url).toBe("https://proxy.test/v1/folders/demo-bucket/Trip/");

    await client.download("a.txt");
    expect(lastCall().url).toBe("https://proxy.test/v1/objects/demo-bucket/a.txt");
  });

  it("moves and creates inside the folder and answers with the account's paths", async () => {
    const { client, lastCall } = setup(
      json({ from: "demo-bucket/a.txt", to: "demo-bucket/Trip/a.txt", moved: 1 }),
      root,
    );
    const moved = await client.move({ from: "a.txt", to: "Trip/" });
    expect(lastCall().body).toMatchObject({
      from: "demo-bucket/a.txt",
      to: "demo-bucket/Trip/",
    });
    expect(moved).toEqual({ from: "a.txt", to: "Trip/a.txt", moved: 1 });

    const created = setup(json({ path: "demo-bucket/Trip/", name: "Trip" }), root);
    expect(await created.client.createFolder("Trip/")).toEqual({ path: "Trip/", name: "Trip" });
    expect(created.lastCall().body).toEqual({ path: "demo-bucket/Trip/" });
  });

  it("turns away paths that could leave the folder, without calling the proxy", async () => {
    const { client, fetch } = setup(new Response(null, { status: 204 }), root);

    await expect(client.deleteFile("../secret.txt")).rejects.toMatchObject({ code: "invalid_input" });
    await expect(client.download("a/../../secret.txt")).rejects.toMatchObject({ code: "invalid_input" });
    await expect(client.move({ from: "a.txt", to: "../a.txt" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(client.createFolder("../Other/")).rejects.toMatchObject({ code: "invalid_input" });
    await expect(client.deleteFolder("")).rejects.toMatchObject({ code: "invalid_input" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

async function loadGetBucket() {
  vi.resetModules();
  return (await import("./client")).getBucket;
}

function configure(env: Record<string, string>) {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

describe("getBucket", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("gives each scope its own client, cached", async () => {
    configure({ R2_PROXY_URL: "https://mine.test", R2_PROXY_API_KEY: "mine" });
    const getBucket = await loadGetBucket();
    expect(getBucket("demo")).not.toBe(getBucket("personal"));
    expect(getBucket("demo")).toBe(getBucket("demo"));
  });

  it("confines the demo to its folder and leaves the owner the whole bucket", async () => {
    configure({ R2_PROXY_URL: "https://mine.test", R2_PROXY_API_KEY: "mine" });
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    try {
      const getBucket = await loadGetBucket();
      await getBucket("demo").deleteFile("a.txt");
      await getBucket("personal").deleteFile("a.txt");
      expect(fetch.mock.calls.map(([url]) => (url instanceof Request ? url.url : url.toString()))).toEqual([
        "https://mine.test/v1/objects/demo-bucket/a.txt",
        "https://mine.test/v1/objects/a.txt",
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("never gives the demo a public link", async () => {
    configure({ R2_PROXY_URL: "https://mine.test", R2_PROXY_API_KEY: "mine", R2_PUBLIC_URL: "https://pub-abc.r2.dev" });
    vi.stubGlobal("fetch", async (input: string) => {
      const folder = new URL(input).searchParams.get("folder") ?? "";
      const file = { key: `${folder}a.png`, name: "a.png", folder, size: 1, public_url: "https://mine.test/a.png" };
      return json({ folder, folders: [], files: [file] });
    });
    try {
      const getBucket = await loadGetBucket();
      expect((await getBucket("demo").list("")).files[0].publicUrl).toBeNull();
      expect((await getBucket("personal").list("")).files[0].publicUrl).toBe("https://pub-abc.r2.dev/a.png");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("links files through R2_PUBLIC_URL when it is set", async () => {
    configure({ R2_PROXY_URL: "https://mine.test", R2_PROXY_API_KEY: "mine", R2_PUBLIC_URL: "https://pub-abc.r2.dev" });
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({
        key: "a.png",
        name: "a.png",
        folder: "",
        size: 1,
        public_url: "http://localhost:8080/public/a.png",
      }),
    );
    vi.stubGlobal("fetch", fetch);
    try {
      const getBucket = await loadGetBucket();
      expect((await getBucket("personal").stat("a.png")).publicUrl).toBe("https://pub-abc.r2.dev/a.png");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks for the proxy settings when they aren't set", async () => {
    configure({ R2_PROXY_URL: "", R2_PROXY_API_KEY: "" });
    const getBucket = await loadGetBucket();
    expect(() => getBucket("demo")).toThrow(/R2_PROXY_API_KEY/);
    expect(() => getBucket("personal")).toThrow(/R2_PROXY_URL/);
    expect(() => getBucket("personal")).toThrow(expect.objectContaining({ status: 503, code: "not_configured" }));
  });
});
