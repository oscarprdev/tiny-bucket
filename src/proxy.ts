import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { verifyFileToken } from "@/lib/auth/token";

/** Pages anyone can open. */
const PUBLIC_PATHS = new Set(["/login", "/signup"]);

/** Where optimized images are served from: Next.js's path and Vercel's own. */
const IMAGE_PATHS = ["/_next/image", "/_vercel/image"];

/**
 * Early redirect to the login page for signed-out visitors. Only the cookie's
 * presence is checked here: pages, Server Actions and route handlers ask Auth
 * Manager whether the token behind it is still valid. The image optimizer also
 * needs a valid thumbnail token for the file it is asked for, because its cache
 * answers without reaching the file route.
 */
export function proxy(request: NextRequest) {
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const { pathname, search } = request.nextUrl;

  // Optimized images are cached by URL, so check here what the file route would.
  if (IMAGE_PATHS.some((path) => pathname.startsWith(path))) {
    return hasSession && hasValidToken(request) ? NextResponse.next() : new NextResponse(null, { status: 401 });
  }

  if (PUBLIC_PATHS.has(pathname)) {
    return hasSession ? NextResponse.redirect(new URL("/files", request.url)) : NextResponse.next();
  }
  if (hasSession) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

/** Whether the optimizer's source is a bucket file carrying its own valid token. */
function hasValidToken(request: NextRequest): boolean {
  const source = request.nextUrl.searchParams.get("url");
  if (!source) return false;
  try {
    const url = new URL(source, request.url);
    const prefix = "/api/files/";
    if (url.origin !== request.nextUrl.origin || !url.pathname.startsWith(prefix)) return false;
    const key = url.pathname.slice(prefix.length).split("/").map(decodeURIComponent).join("/");
    return verifyFileToken(key, url.searchParams.get("t")) !== null;
  } catch {
    // A malformed URL or encoding is refused like a bad token.
    return false;
  }
}

export const config = {
  // /api is excluded because Proxy buffers request bodies, which would break
  // large uploads. Its route handlers check the session themselves.
  matcher: ["/((?!api/|_next/static/|favicon.ico$).*)"],
};
