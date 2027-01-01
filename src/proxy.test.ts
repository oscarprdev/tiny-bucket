import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { createFileToken } from "@/lib/auth/token";
import { fileUrl } from "@/lib/bucket/paths";

import { proxy } from "./proxy";

const SECRET = "s".repeat(32);
const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("OWNER_EMAIL", "owner@example.com");
});

function visit(path: string, { signedIn = true } = {}) {
  const headers: HeadersInit = signedIn ? { cookie: `${SESSION_COOKIE}=token` } : {};
  return proxy(new NextRequest(`http://localhost${path}`, { headers }));
}

/** Requests the thumbnail of `source` from the image optimizer. */
function optimize(source: string, { signedIn = true, path = "/_next/image" } = {}) {
  return visit(`${path}?${new URLSearchParams({ url: source, w: "256", q: "75" })}`, { signedIn });
}

function thumbnail(key: string, scope: "personal" | "demo" = "personal") {
  return fileUrl(key, { version: "etag", token: createFileToken(key, scope) });
}

describe("the image optimizer", () => {
  it.each(["cat.png", "photos/año nuevo/my cat #1?.png"])("serves the owner's thumbnail of %j", (key) => {
    expect(optimize(thumbnail(key)).status).toBe(200);
  });

  it("serves a demo thumbnail", () => {
    expect(optimize(thumbnail("cat.png", "demo")).status).toBe(200);
  });

  it("needs a session as well as a token", () => {
    expect(optimize(thumbnail("cat.png"), { signedIn: false }).status).toBe(401);
  });

  it("refuses a personal token signed before it was bound to the owner", () => {
    const signing = createHmac("sha256", SECRET).update("tiny-bucket:files").digest();
    const expiresAt = (Math.floor(Date.now() / DAY_MS) + 2) * DAY_MS;
    const signature = createHmac("sha256", signing).update(`file:personal:${expiresAt}:cat.png`).digest("base64url");
    expect(optimize(`/api/files/cat.png?t=personal.${expiresAt}.${signature}`).status).toBe(401);
  });

  it.each([
    ["no token", "/api/files/cat.png"],
    ["another file's token", `/api/files/cat.png?t=TOKEN_FOR_DOG`],
    ["bad encoding", "/api/files/%E0%A4%A.png?t=TOKEN_FOR_DOG"],
    ["an external URL", "https://example.com/api/files/dog.png?t=TOKEN_FOR_DOG"],
    ["a path outside the file route", "/api/files/../dog.png?t=TOKEN_FOR_DOG"],
    ["an empty source", ""],
  ])("refuses %s", (_name, source) => {
    const token = createFileToken("dog.png", "personal");
    expect(optimize(source.replace("TOKEN_FOR_DOG", token)).status).toBe(401);
  });

  it("refuses a request without a source", () => {
    expect(visit("/_next/image?w=256&q=75").status).toBe(401);
  });
});

describe("Vercel's own optimizer path", () => {
  it("needs the file's token there too", () => {
    const path = "/_vercel/image";
    expect(optimize("/api/files/cat.png", { path }).status).toBe(401);
    expect(optimize(thumbnail("cat.png"), { path }).status).toBe(200);
  });
});

describe("pages", () => {
  it("still sends signed-out visitors to the login page", () => {
    const response = visit("/files", { signedIn: false });
    expect(response.headers.get("location")).toBe("http://localhost/login?next=%2Ffiles");
  });

  // The cookie `visit` sends is made up, so to Proxy it is the same as a stale one.
  it.each(["/login", "/signup"])("lets a stale session open %s", (path) => {
    const response = visit(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("leaves a cookie on /files for the page to check", () => {
    const response = visit("/files");
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it.each(["/login", "/signup"])("opens %s when signed out", (path) => {
    const response = visit(path, { signedIn: false });
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});
