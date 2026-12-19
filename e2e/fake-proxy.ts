/**
 * In-memory stand-in for the my-r2-bucket proxy, so end-to-end tests run
 * without R2. It implements the parts of the /v1 API the app uses, with the
 * same JSON shapes and error codes. Run with: node e2e/fake-proxy.ts
 */
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

type StoredObject = { body: Buffer; contentType: string; lastModified: string };

const PORT = Number(process.env.PORT ?? 8787);
const API_KEY = process.env.FAKE_PROXY_KEY ?? "e2e-key";
const objects = new Map<string, StoredObject>();

const parentOf = (key: string) => key.slice(0, key.replace(/\/$/, "").lastIndexOf("/") + 1);
const nameOf = (key: string) => key.replace(/\/$/, "").split("/").at(-1) ?? "";
const etagOf = (body: Buffer) => `"${createHash("md5").update(body).digest("hex")}"`;
const toFolder = (path: string) => ({ path, name: nameOf(path) });

function toFile(key: string, object: StoredObject) {
  return {
    key,
    name: nameOf(key),
    folder: parentOf(key),
    size: object.body.length,
    content_type: object.contentType,
    etag: etagOf(object.body),
    last_modified: object.lastModified,
  };
}

function send(response: ServerResponse, status: number, body?: unknown) {
  if (body === undefined) {
    response.writeHead(status).end();
    return;
  }
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

function fail(response: ServerResponse, status: number, code: string, message: string) {
  send(response, status, { error: { code, message } });
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

function list(folder: string, recursive: boolean) {
  const folders = new Map<string, { path: string; name: string }>();
  const files = [];
  for (const [key, object] of [...objects].toSorted(([a], [b]) => a.localeCompare(b))) {
    if (!key.startsWith(folder) || key === folder) continue;
    const rest = key.slice(folder.length);
    if (recursive) {
      if (key.endsWith("/")) folders.set(key, toFolder(key));
      else files.push(toFile(key, object));
    } else if (rest.includes("/")) {
      const path = `${folder}${rest.slice(0, rest.indexOf("/") + 1)}`;
      folders.set(path, toFolder(path));
    } else {
      files.push(toFile(key, object));
    }
  }
  return { folder, folders: [...folders.values()], files };
}

function move(from: string, to: string, overwrite: boolean) {
  const isFolder = from.endsWith("/");
  const target = !isFolder && to.endsWith("/") ? `${to}${nameOf(from)}` : to;
  const keys = isFolder ? [...objects.keys()].filter((key) => key.startsWith(from)) : objects.has(from) ? [from] : [];
  if (keys.length === 0) return { status: 404 as const };
  const renamed = keys.map((key) => [key, `${target}${key.slice(from.length)}`] as const);
  if (!overwrite && renamed.some(([, next]) => objects.has(next))) return { status: 409 as const };
  for (const [key, next] of renamed) {
    const object = objects.get(key);
    if (!object) continue;
    objects.delete(key);
    objects.set(next, object);
  }
  return { status: 200 as const, body: { from, to: target, moved: renamed.length } };
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? "/", "http://fake-proxy");
  const route = `${request.method} ${url.pathname}`;
  if (route === "GET /healthz") return send(response, 200, { status: "ok" });
  if (request.headers.authorization !== `Bearer ${API_KEY}`) {
    return fail(response, 401, "unauthorized", "missing or invalid API key");
  }

  const keyAfter = (prefix: string) => url.pathname.slice(prefix.length).split("/").map(decodeURIComponent).join("/");

  if (route === "GET /v1/objects") {
    return send(
      response,
      200,
      list(url.searchParams.get("folder") ?? "", url.searchParams.get("recursive") === "true"),
    );
  }
  if (route === "POST /v1/move") {
    const input = JSON.parse((await readBody(request)).toString()) as { from: string; to: string; overwrite?: boolean };
    const result = move(input.from, input.to, input.overwrite ?? false);
    if (result.status === 404) return fail(response, 404, "not_found", "resource not found");
    if (result.status === 409) return fail(response, 409, "already_exists", "destination already exists");
    return send(response, 200, result.body);
  }
  if (route === "POST /v1/folders") {
    const { path } = JSON.parse((await readBody(request)).toString()) as { path: string };
    const folder = path.endsWith("/") ? path : `${path}/`;
    objects.set(folder, {
      body: Buffer.alloc(0),
      contentType: "application/x-directory",
      lastModified: new Date().toISOString(),
    });
    return send(response, 201, toFolder(folder));
  }
  if (request.method === "DELETE" && url.pathname.startsWith("/v1/folders/")) {
    const folder = keyAfter("/v1/folders/");
    const keys = [...objects.keys()].filter((key) => folder && key.startsWith(folder));
    if (keys.length === 0) return fail(response, 404, "not_found", "resource not found");
    for (const key of keys) objects.delete(key);
    return send(response, 200, { deleted: keys.length });
  }

  if (url.pathname.startsWith("/v1/objects/") || url.pathname.startsWith("/v1/metadata/")) {
    const isMetadata = url.pathname.startsWith("/v1/metadata/");
    const key = keyAfter(isMetadata ? "/v1/metadata/" : "/v1/objects/");
    const object = objects.get(key);

    if (request.method === "PUT" && !isMetadata) {
      if (object && url.searchParams.get("overwrite") !== "true") {
        return fail(response, 409, "already_exists", "object already exists");
      }
      const stored = {
        body: await readBody(request),
        contentType: request.headers["content-type"] ?? "application/octet-stream",
        lastModified: new Date().toISOString(),
      };
      objects.set(key, stored);
      return send(response, 201, toFile(key, stored));
    }
    if (!object) return fail(response, 404, "not_found", "resource not found");
    if (isMetadata) return send(response, 200, toFile(key, object));
    if (request.method === "DELETE") {
      objects.delete(key);
      return send(response, 204);
    }
    if (request.method === "GET") {
      response.writeHead(200, {
        "content-type": object.contentType,
        "content-length": object.body.length,
        etag: etagOf(object.body),
        "last-modified": new Date(object.lastModified).toUTCString(),
      });
      return response.end(object.body);
    }
  }
  return fail(response, 404, "not_found", "no such route");
}

createServer((request, response) => {
  handle(request, response).catch((error: unknown) => {
    console.error(error);
    fail(response, 500, "internal", "internal error");
  });
}).listen(PORT, "127.0.0.1", () => console.log(`Fake proxy listening on http://127.0.0.1:${PORT}`));
