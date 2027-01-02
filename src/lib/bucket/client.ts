import "server-only";
import { resolveContentType } from "@/lib/content-type";

import { encodePath } from "./paths";
import { BucketRoot } from "./root";
import { DEMO_FOLDER, type BucketScope } from "./scope";
import type { BucketFile, BucketFolder, Listing, MoveResult } from "./types";

/** Error codes returned by the proxy, plus "unavailable" when it can't be reached and "not_configured". */
export type BucketErrorCode =
  | "invalid_input"
  | "not_found"
  | "already_exists"
  | "invalid_range"
  | "too_large"
  | "unauthorized"
  | "internal"
  | "unavailable"
  | "not_configured";

export class BucketError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: BucketErrorCode,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "BucketError";
  }
}

type BucketClientOptions = {
  /** Base URL of the my-r2-bucket proxy, e.g. http://localhost:8080. */
  baseUrl: string;
  apiKey: string;
  /**
   * Where Cloudflare serves the bucket publicly (the r2.dev URL or a custom
   * domain), e.g. https://pub-abc.r2.dev. Public links are built from it. When
   * left out, the links the proxy answers with are used as they are.
   */
  publicBaseUrl?: string;
  /** False for an account that must never see a public link, not even one the proxy sends. */
  publicLinks?: boolean;
  /** The folder this client works inside. The whole bucket when left out. */
  root?: BucketRoot;
  fetch?: typeof fetch;
};

type UploadOptions = {
  contentType?: string | null;
  contentLength?: string | null;
  overwrite?: boolean;
};

type DownloadOptions = {
  range?: string | null;
  ifNoneMatch?: string | null;
  download?: boolean;
};

/** Raw JSON shapes of the proxy API. */
type ApiFile = {
  key: string;
  name: string;
  folder: string;
  size: number;
  content_type?: string;
  etag?: string;
  last_modified?: string;
  public_url?: string;
};
type ApiListing = {
  folder: string;
  folders: BucketFolder[];
  files: ApiFile[];
  next_cursor?: string;
};
type ApiError = { error?: { code?: string; message?: string } };

/**
 * Typed client for the my-r2-bucket HTTP API. It runs on the server only, so
 * the API key never reaches the browser. Every path it takes and returns is
 * relative to its root folder, so a client with a folder root can't reach
 * anything outside that folder.
 */
export class BucketClient {
  readonly #baseUrl: string;
  readonly #apiKey: string;
  readonly #publicBaseUrl: string | null;
  readonly #publicLinks: boolean;
  readonly #root: BucketRoot;
  readonly #fetch: typeof fetch;

  constructor({
    baseUrl,
    apiKey,
    publicBaseUrl,
    publicLinks = true,
    root = new BucketRoot(),
    fetch: fetchImpl = fetch,
  }: BucketClientOptions) {
    this.#baseUrl = baseUrl.replace(/\/+$/, "");
    this.#apiKey = apiKey;
    this.#publicBaseUrl = publicBaseUrl ? parsePublicBaseUrl(publicBaseUrl) : null;
    this.#publicLinks = publicLinks;
    this.#root = root;
    this.#fetch = fetchImpl;
  }

  /** Lists a folder's direct children, or every file below it when `recursive` is set. */
  async list(folder: string, options: { cursor?: string; limit?: number; recursive?: boolean } = {}): Promise<Listing> {
    const params = new URLSearchParams({
      folder: this.#inside(folder, { allowRoot: true }),
      limit: String(options.limit ?? 1000),
    });
    if (options.cursor) params.set("cursor", options.cursor);
    if (options.recursive) params.set("recursive", "true");
    const data = await this.#json<ApiListing>(`/v1/objects?${params}`);
    return {
      folder: this.#root.fromBucket(data.folder, { allowRoot: true }) ?? folder,
      folders: data.folders.flatMap((entry) => {
        const path = this.#root.fromBucket(entry.path);
        return path === null ? [] : [{ ...entry, path }];
      }),
      files: data.files.flatMap((file) => {
        const mapped = this.#toFile(file);
        return mapped ? [mapped] : [];
      }),
      nextCursor: data.next_cursor || null,
    };
  }

  async stat(key: string): Promise<BucketFile> {
    return this.#toKnownFile(await this.#json<ApiFile>(`/v1/metadata/${encodePath(this.#inside(key))}`));
  }

  async createFolder(path: string): Promise<BucketFolder> {
    const created = await this.#json<BucketFolder>("/v1/folders", {
      method: "POST",
      body: JSON.stringify({ path: this.#inside(path) }),
      headers: { "Content-Type": "application/json" },
    });
    return { ...created, path: this.#root.fromBucket(created.path) ?? path };
  }

  async deleteFile(key: string): Promise<void> {
    await this.#request(`/v1/objects/${encodePath(this.#inside(key))}`, { method: "DELETE" });
  }

  /** Deletes a folder and everything in it. Returns the number of objects removed. */
  async deleteFolder(path: string): Promise<number> {
    const data = await this.#json<{ deleted: number }>(`/v1/folders/${encodePath(this.#inside(path))}`, {
      method: "DELETE",
    });
    return data.deleted;
  }

  /** Renames or moves a file, or a whole folder when `from` ends in "/". */
  async move(input: { from: string; to: string; overwrite?: boolean }): Promise<MoveResult> {
    const result = await this.#json<MoveResult>("/v1/move", {
      method: "POST",
      body: JSON.stringify({
        from: this.#inside(input.from),
        to: this.#inside(input.to),
        overwrite: input.overwrite ?? false,
      }),
      headers: { "Content-Type": "application/json" },
    });
    return {
      ...result,
      from: this.#root.fromBucket(result.from) ?? input.from,
      to: this.#root.fromBucket(result.to) ?? input.to,
    };
  }

  /** Streams a file body to the bucket without buffering it. */
  async upload(key: string, body: ReadableStream<Uint8Array>, options: UploadOptions = {}): Promise<BucketFile> {
    const headers = new Headers();
    if (options.contentType) headers.set("Content-Type", options.contentType);
    if (options.contentLength) headers.set("Content-Length", options.contentLength);
    const params = new URLSearchParams({ overwrite: String(options.overwrite ?? false) });
    const data = await this.#json<ApiFile>(`/v1/objects/${encodePath(this.#inside(key))}?${params}`, {
      method: "PUT",
      body,
      headers,
      duplex: "half",
    } as RequestInit);
    return this.#toKnownFile(data);
  }

  /**
   * Opens a file for streaming. Returns the proxy response as is (200, 206 or
   * 304) so callers can pass it through, including Range support.
   */
  async download(key: string, options: DownloadOptions = {}): Promise<Response> {
    const headers = new Headers();
    if (options.range) headers.set("Range", options.range);
    if (options.ifNoneMatch) headers.set("If-None-Match", options.ifNoneMatch);
    const query = options.download ? "?download=true" : "";
    return this.#request(`/v1/objects/${encodePath(this.#inside(key))}${query}`, { headers }, [304]);
  }

  /** The path in the real bucket, or an error when it can't be placed inside this client's root. */
  #inside(path: string, options: { allowRoot?: boolean } = {}): string {
    const placed = this.#root.toBucket(path, options);
    if (placed === null) throw new BucketError("That path isn't allowed.", 400, "invalid_input");
    return placed;
  }

  /** A file as the account sees it, or null when it lies outside the root. */
  #toFile(file: ApiFile): BucketFile | null {
    const key = this.#root.fromBucket(file.key);
    if (key === null) return null;
    const mapped = toFile({ ...file, key, folder: this.#root.fromBucket(file.folder, { allowRoot: true }) ?? "" });
    // The link points at the real bucket, so it uses the key as stored there.
    if (this.#publicBaseUrl) mapped.publicUrl = `${this.#publicBaseUrl}/${encodePath(file.key)}`;
    // A public link works without signing in, for ever.
    if (!this.#publicLinks) mapped.publicUrl = null;
    return mapped;
  }

  #toKnownFile(file: ApiFile): BucketFile {
    const mapped = this.#toFile(file);
    if (!mapped) throw new BucketError("The proxy answered with a file outside the folder.", 502, "internal");
    return mapped;
  }

  async #json<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await this.#request(path, init);
    return (await response.json()) as T;
  }

  async #request(path: string, init: RequestInit = {}, okStatuses: number[] = []): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${this.#apiKey}`);

    let response: Response;
    try {
      // Never follow redirects: the API key must only go to the configured proxy
      // URL, and a cleaned-up path must not silently point at another key.
      response = await this.#fetch(`${this.#baseUrl}${path}`, { ...init, headers, redirect: "manual" });
    } catch (cause) {
      throw new BucketError(`Can't reach the bucket proxy at ${this.#baseUrl}`, 503, "unavailable", { cause });
    }

    if (response.ok || okStatuses.includes(response.status)) return response;
    throw await toBucketError(response);
  }
}

async function toBucketError(response: Response): Promise<BucketError> {
  if (response.status === 401) {
    return new BucketError("The proxy rejected the API key", 401, "unauthorized");
  }
  let body: ApiError = {};
  try {
    body = (await response.json()) as ApiError;
  } catch {
    // Not JSON (e.g. a gateway error page). Fall back to the status text.
  }
  const code = (body.error?.code as BucketErrorCode | undefined) ?? "internal";
  return new BucketError(body.error?.message ?? response.statusText, response.status, code);
}

/** Checks the public bucket URL once, so a typo shows up as a clear error instead of broken links. */
function parsePublicBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`R2_PUBLIC_URL must be a full URL, like https://pub-abc.r2.dev. Got "${value}".`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`R2_PUBLIC_URL must start with https://. Got "${value}".`);
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

function toFile(file: ApiFile): BucketFile {
  return {
    key: file.key,
    name: file.name,
    folder: file.folder,
    size: file.size,
    contentType: resolveContentType(file.content_type, file.name),
    etag: file.etag ?? "",
    lastModified: file.last_modified ?? "",
    publicUrl: file.public_url ?? null,
  };
}

/** The folder each scope works inside: the whole bucket for the owner, one folder for the demo. */
const ROOTS: Record<BucketScope, BucketRoot> = {
  personal: new BucketRoot(),
  demo: new BucketRoot(DEMO_FOLDER),
};

const buckets = new Map<BucketScope, BucketClient>();

/**
 * The client for one scope. Both scopes use the same proxy and key; the demo
 * account's client is confined to the `demo-bucket/` folder inside the owner's
 * bucket (see BucketRoot), so it never sees or names anything outside it. There
 * is no default scope on purpose: every caller has to say which one.
 */
export function getBucket(scope: BucketScope): BucketClient {
  const cached = buckets.get(scope);
  if (cached) return cached;

  const baseUrl = process.env.R2_PROXY_URL;
  const apiKey = process.env.R2_PROXY_API_KEY;
  if (!baseUrl || !apiKey) {
    const message = "Set R2_PROXY_URL and R2_PROXY_API_KEY in .env.local to connect to the bucket.";
    throw new BucketError(message, 503, "not_configured");
  }

  const publicBaseUrl = process.env.R2_PUBLIC_URL?.trim() || undefined;
  const publicLinks = scope !== "demo";
  const client = new BucketClient({ baseUrl, apiKey, publicBaseUrl, publicLinks, root: ROOTS[scope] });
  buckets.set(scope, client);
  return client;
}
