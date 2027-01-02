import type { NextRequest } from "next/server";

import { NO_ACCESS_MESSAGE } from "@/lib/auth/owner";
import { verifyFileToken } from "@/lib/auth/token";
import { BucketError } from "@/lib/bucket/client";
import { describeError } from "@/lib/bucket/errors";
import { baseName, isSafePath } from "@/lib/bucket/paths";
import { getWorkspace, workspaceFor, type Workspace } from "@/lib/bucket/workspace";
import { isGenericContentType, resolveContentType } from "@/lib/content-type";
import { audit } from "@/lib/security/audit";
import type { UploadErrorBody } from "@/lib/upload";

const passthroughHeaders = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "content-disposition",
];

/**
 * Types a browser could run as a page on this origin. They are always sent as
 * downloads when opened directly; <img> previews still work because browsers
 * ignore Content-Disposition for images.
 */
const activeContentType =
  /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|application\/xml|[a-z]+\/(x-)?javascript)\b/i;

/**
 * Streams a file from the bucket for previews and downloads. Range and
 * If-None-Match are forwarded so video seeking and revalidation work.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/files/[...key]">) {
  const { key } = await ctx.params;
  const path = key.join("/");
  const search = request.nextUrl.searchParams;
  if (!isSafePath(path)) return new Response("Not found.", { status: 404 });

  // The image optimizer fetches thumbnails without cookies, so a signed
  // per-file token (?t=) is accepted as well as the session. The token says
  // which bucket the file is in; otherwise the signed-in account's own is used.
  const tokenScope = verifyFileToken(path, search.get("t"));
  let workspace: Workspace | "refused" | null;
  try {
    workspace = tokenScope ? workspaceFor(tokenScope) : await getWorkspace();
  } catch (error) {
    return new Response(describeError(error), { status: 503 });
  }
  if (!workspace) return new Response("Sign in to view this file.", { status: 401 });
  if (workspace === "refused") return new Response(NO_ACCESS_MESSAGE, { status: 403 });

  try {
    const upstream = await workspace.bucket.download(path, {
      range: request.headers.get("range"),
      ifNoneMatch: request.headers.get("if-none-match"),
      download: !tokenScope && search.get("download") === "1",
    });

    // The browser merges a 304's headers into its stored copy, so one must not
    // replace the type that copy was sent with, or the headers that depend on it.
    const notModified = upstream.status === 304;
    const headers = new Headers();
    for (const name of passthroughHeaders) {
      if (notModified && (name === "content-type" || name === "content-disposition")) continue;
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    // Files put in the bucket by other tools often have no useful type. Guess it
    // from the name so images, videos and PDFs still open in the browser.
    if (!notModified && isGenericContentType(headers.get("content-type"))) {
      headers.set("content-type", resolveContentType(headers.get("content-type"), baseName(path)));
    }
    const contentType = headers.get("content-type") ?? "";
    // A token only stands in for the session to draw a thumbnail. A 304 has no
    // body and usually no type, so there is nothing to check.
    if (tokenScope && !notModified && !/^image\//i.test(contentType)) {
      await upstream.body?.cancel();
      return new Response("This link only opens images.", { status: 403 });
    }

    // The browser asks again before reusing a file, so signing out takes effect.
    // Token requests come from the image optimizer, which turns this into a
    // public max-age: 12 hours, the least a token lives. With `no-cache` it would
    // fall back to its 4 hour default and transform images more often.
    headers.set("Cache-Control", tokenScope ? "private, max-age=43200" : "private, no-cache");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Robots-Tag", "noindex, nofollow");
    // Files never run scripts on this origin, and only this app may frame them
    // (the viewer frames PDFs). Browsers refuse to render PDFs in a sandbox, and
    // the PDF viewer is isolated from the page anyway.
    const isPdf = contentType.split(";")[0].trim().toLowerCase() === "application/pdf";
    if (!notModified) {
      headers.set("Content-Security-Policy", isPdf ? "frame-ancestors 'self'" : "sandbox; frame-ancestors 'self'");
    }
    if (activeContentType.test(contentType)) {
      headers.set("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(baseName(path))}`);
    }

    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    const status = error instanceof BucketError ? error.status : 500;
    return new Response(describeError(error), { status });
  }
}

/**
 * Uploads one file. The browser sends the raw file as the body and it is
 * streamed to the proxy as it arrives, so large files never sit in memory.
 * `?overwrite=1` replaces an existing file; otherwise a 409 is returned.
 */
export async function PUT(request: NextRequest, ctx: RouteContext<"/api/files/[...key]">) {
  if (isFromAnotherSite(request.headers)) {
    audit({ event: "upload", outcome: "denied", code: "forbidden" });
    return uploadError(403, "forbidden", "Uploads from other sites aren't allowed.");
  }
  let workspace: Workspace | "refused" | null;
  try {
    workspace = await getWorkspace();
  } catch (error) {
    return uploadError(503, "unavailable", describeError(error));
  }
  if (!workspace) {
    return uploadError(401, "unauthorized", "You've been signed out. Refresh the page to sign in again.");
  }
  if (workspace === "refused") return uploadError(403, "forbidden", NO_ACCESS_MESSAGE);
  const { key } = await ctx.params;
  const path = key.join("/");
  const who = { scope: workspace.scope, userId: workspace.userId };
  if (!isSafePath(path)) {
    audit({ event: "upload", outcome: "denied", code: "invalid_input", ...who });
    return uploadError(400, "invalid_input", "That file name isn't allowed.");
  }

  // A 0-byte file arrives without a body. It's still a valid upload.
  const body = request.body ?? new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });
  const contentLength = request.headers.get("content-length");

  const knownLength = contentLength && /^\d+$/.test(contentLength) ? contentLength : null;
  const size = knownLength === null ? null : Number(knownLength);

  try {
    // The demo account's limits are checked before any of the body is sent on.
    const guarded = await workspace.quota.guard({ type: "upload", key: path, size }, () =>
      workspace.bucket.upload(path, body, {
        contentType: request.headers.get("content-type")?.slice(0, 255),
        contentLength: knownLength,
        overwrite: request.nextUrl.searchParams.get("overwrite") === "1",
      }),
    );
    if (!guarded.ok) {
      audit({ event: "upload", outcome: "denied", code: "demo_limit", ...who });
      return uploadError(403, "demo_limit", guarded.error);
    }
    audit({ event: "upload", outcome: "ok", ...who });
    return Response.json(guarded.value, { status: 201 });
  } catch (error) {
    const { status, code } = error instanceof BucketError ? error : { status: 500, code: "internal" };
    audit({ event: "upload", outcome: "failed", code, ...who });
    return uploadError(status, code, describeError(error));
  }
}

/**
 * Compares Origin with the host that was asked for, as Next.js does for Server
 * Actions. Browsers always send Origin with a PUT, so one without it isn't a
 * cross-site page; SameSite=Lax on the cookie is the first layer.
 */
function isFromAnotherSite(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (origin === null) return false;
  const host = headers.get("x-forwarded-host")?.split(",")[0].trim() || headers.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

function uploadError(status: number, code: string, error: string) {
  return Response.json({ error, code } satisfies UploadErrorBody, { status });
}
