import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, createSessionToken, verifySessionToken } from "./token";

/*
 * Data access layer for the session. Every page, Server Action and route
 * handler that touches the bucket checks it here, close to the data. Proxy only
 * does an early redirect.
 */

export async function isSignedIn(): Promise<boolean> {
  return verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Sends signed-out visitors to the login page. */
export async function requireSession(): Promise<void> {
  if (!(await isSignedIn())) redirect("/login");
}

export async function startSession(): Promise<void> {
  const { token, expires } = createSessionToken();
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
