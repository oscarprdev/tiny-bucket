import type { NextRequest } from "next/server";
import { isSignedIn } from "@/lib/auth/session";
import { verifyFileToken } from "@/lib/auth/token";
import { BucketError, getBucket } from "@/lib/bucket/client";
import { describeError } from "@/lib/bucket/errors";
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
 * Streams a file from the bucket for previews and downloads. Range and
 * If-None-Match are forwarded so video seeking and revalidation work.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/files/[...key]">) {
  const { key } = await ctx.params;
  const path = key.join("/");
  const search = request.nextUrl.searchParams;

  // The image optimizer fetches thumbnails without cookies, so a signed
  // per-file token (?t=) is accepted as well as the session.
  if (!verifyFileToken(path, search.get("t")) && !(await isSignedIn())) {
    return new Response("Sign in to view this file.", { status: 401 });
  }

  try {
    const upstream = await getBucket().download(path, {
      range: request.headers.get("range"),
      ifNoneMatch: request.headers.get("if-none-match"),
      download: search.get("download") === "1",
    });

    const headers = new Headers();
    for (const name of passthroughHeaders) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    // Versioned URLs (?v=<etag>) never change, so the browser can keep them.
    headers.set("Cache-Control", search.has("v") ? "private, max-age=31536000, immutable" : "private, no-cache");
    headers.set("X-Content-Type-Options", "nosniff");
    // Uploaded HTML or SVG must not run scripts on this origin. Browsers refuse
    // to render PDFs in a sandbox, and PDFs can't script the page anyway.
    if (!headers.get("content-type")?.startsWith("application/pdf")) {
      headers.set("Content-Security-Policy", "sandbox");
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
  if (!(await isSignedIn())) {
    return Response.json(
      { error: "You've been signed out. Refresh the page to sign in again.", code: "unauthorized" } satisfies UploadErrorBody,
      { status: 401 },
    );
  }
  const { key } = await ctx.params;
  // A 0-byte file arrives without a body. It's still a valid upload.
  const body = request.body ?? new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });

  try {
    const file = await getBucket().upload(key.join("/"), body, {
      contentType: request.headers.get("content-type"),
      contentLength: request.headers.get("content-length"),
      overwrite: request.nextUrl.searchParams.get("overwrite") === "1",
    });
    return Response.json(file, { status: 201 });
  } catch (error) {
    const { status, code } = error instanceof BucketError ? error : { status: 500, code: "internal" };
    return Response.json({ error: describeError(error), code } satisfies UploadErrorBody, { status });
  }
}
