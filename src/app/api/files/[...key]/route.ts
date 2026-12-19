import type { NextRequest } from "next/server";
import { BucketError, getBucket } from "@/lib/bucket/client";
import { describeError } from "@/lib/bucket/errors";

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
  const search = request.nextUrl.searchParams;

  try {
    const upstream = await getBucket().download(key.join("/"), {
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
