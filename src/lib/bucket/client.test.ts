import { afterEach, describe, expect, it, vi } from "vitest";

import { BucketClient, BucketError } from "./client";

function setup(response: Response | (() => Promise<Response>)) {
  const fetch = vi.fn<typeof globalThis.fetch>(typeof response === "function" ? response : async () => response);
  const client = new BucketClient({ baseUrl: "https://proxy.test/", apiKey: "secret-key", fetch });
  const lastCall = () => {
    const [url, init] = fetch.mock.calls.at(-1) ?? [];
    return {
      url: url instanceof Request ? url.url : String(url),
      init: init ?? {},
      headers: new Headers(init?.headers),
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

async function loadGetBucket() {
  vi.resetModules();
  return (await import("./client")).getBucket;
}

function configure(env: Record<string, string>) {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

describe("getBucket", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("connects each scope to its own proxy", async () => {
    configure({
      R2_PROXY_URL: "https://mine.test",
      R2_PROXY_API_KEY: "mine",
      DEMO_PROXY_URL: "https://demo.test",
      DEMO_PROXY_API_KEY: "demo",
    });
    const getBucket = await loadGetBucket();
    expect(getBucket("demo")).not.toBe(getBucket("personal"));
    expect(getBucket("demo")).toBe(getBucket("demo"));
  });

  it("never falls back to the personal proxy when the demo one isn't set", async () => {
    configure({
      R2_PROXY_URL: "https://mine.test",
      R2_PROXY_API_KEY: "mine",
      DEMO_PROXY_URL: "",
      DEMO_PROXY_API_KEY: "",
    });
    const getBucket = await loadGetBucket();
    expect(() => getBucket("demo")).toThrow(/DEMO_PROXY_URL/);
  });

  it("refuses a demo proxy that is really the personal one", async () => {
    configure({
      R2_PROXY_URL: "https://mine.test",
      R2_PROXY_API_KEY: "mine",
      DEMO_PROXY_URL: "https://MINE.test/",
      DEMO_PROXY_API_KEY: "demo",
    });
    const getBucket = await loadGetBucket();
    expect(() => getBucket("demo")).toThrow(/demo-bucket proxy/);
  });
});
