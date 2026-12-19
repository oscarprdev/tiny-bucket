import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/token";

/**
 * Early redirect to the login page for signed-out visitors. This is only a
 * first gate: pages, Server Actions and route handlers check the session again.
 */
export function proxy(request: NextRequest) {
  const signedIn = verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  const { pathname, search } = request.nextUrl;

  if (pathname === "/login") {
    return signedIn ? NextResponse.redirect(new URL("/files", request.url)) : NextResponse.next();
  }
  if (signedIn) return NextResponse.next();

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
