import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/cookie";

/** Pages anyone can open. */
const PUBLIC_PATHS = new Set(["/login", "/signup"]);

/**
 * Early redirect to the login page for signed-out visitors. Only the cookie's
 * presence is checked here: pages, Server Actions and route handlers ask Auth
 * Manager whether the token behind it is still valid.
 */
export function proxy(request: NextRequest) {
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const { pathname, search } = request.nextUrl;

  if (PUBLIC_PATHS.has(pathname)) {
    return hasSession ? NextResponse.redirect(new URL("/files", request.url)) : NextResponse.next();
  }
  if (hasSession) return NextResponse.next();

  // Optimized images are cached by URL, so keep the optimizer behind the login too.
  if (pathname.startsWith("/_next/image")) return new NextResponse(null, { status: 401 });

  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // /api is excluded because Proxy buffers request bodies, which would break
  // large uploads. Its route handlers check the session themselves.
  matcher: ["/((?!api/|_next/static/|favicon.ico$).*)"],
};
