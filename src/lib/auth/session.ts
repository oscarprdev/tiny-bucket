import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "./cookie";
import { AuthUnavailableError, createAuthManager, type AppSession } from "./manager";

/*
 * Data access layer for the session. Every page, Server Action and route
 * handler that touches the bucket checks it here, close to the data. Proxy only
 * does an early redirect. The cookie holds Auth Manager's bearer token, and
 * Auth Manager is asked who it belongs to once per request.
 */

export const getSession = cache(async (): Promise<AppSession | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return createAuthManager().getSession(token);
});

/**
 * Sends visitors who are really signed in from the login and sign-up pages to
 * their files. A stale cookie, or no answer from Auth Manager, stays on the page.
 */
export async function redirectSignedIn(): Promise<void> {
  let session: AppSession | null;
  try {
    session = await getSession();
  } catch (error) {
    if (error instanceof AuthUnavailableError) return;
    throw error;
  }
  // Outside the try: redirect() works by throwing.
  if (session) redirect("/files");
}

export async function startSession(token: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

/**
 * Signs this browser out first, then ends the session in Auth Manager so the
 * token can't be reused. False when Auth Manager didn't confirm that.
 */
export async function endSession(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  store.delete(SESSION_COOKIE);
  return token ? createAuthManager().signOut(token) : true;
}
