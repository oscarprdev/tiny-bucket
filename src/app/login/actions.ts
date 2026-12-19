"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { clearFailedLogins, loginRetryAfter, recordFailedLogin } from "@/lib/auth/rate-limit";
import { endSession, startSession } from "@/lib/auth/session";
import { MIN_PASSWORD_LENGTH, checkPassword, isAuthConfigured } from "@/lib/auth/token";

export type LoginState = { error: string } | null;

/** Slows down each wrong guess a little on top of the rate limit. */
const FAILED_LOGIN_DELAY_MS = 750;
const MAX_PASSWORD_LENGTH = 1024;

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const password = formData.get("password");
  const next = formData.get("next");

  if (typeof password !== "string" || !password) return { error: "Enter your password." };
  if (!isAuthConfigured()) {
    return {
      error: `Sign-in isn't set up yet. Set APP_PASSWORD (${MIN_PASSWORD_LENGTH}+ characters) and SESSION_SECRET (32+ characters) in .env.local.`,
    };
  }

  const client = await clientId();
  const retryAfter = loginRetryAfter(client);
  if (retryAfter > 0) {
    return { error: `Too many attempts. Try again in ${Math.ceil(retryAfter / 60_000)} minutes.` };
  }

  if (password.length > MAX_PASSWORD_LENGTH || !checkPassword(password)) {
    recordFailedLogin(client);
    await new Promise((resolve) => setTimeout(resolve, FAILED_LOGIN_DELAY_MS));
    return { error: "That password isn't right." };
  }

  clearFailedLogins(client);
  await startSession();
  redirect(safeNext(next));
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/login");
}

/**
 * Identifies the client for the per-client rate limit. Behind a reverse proxy
 * the last X-Forwarded-For entry is the one it added. When Next.js is exposed
 * directly a client can send its own header and dodge this limit, which is why
 * the global limit in rate-limit.ts exists.
 */
async function clientId(): Promise<string> {
  const list = await headers();
  const forwarded = list.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return forwarded || list.get("x-real-ip") || "unknown";
}

/** Only follow redirects back into the app, never to another site. */
function safeNext(value: FormDataEntryValue | null): string {
  if (typeof value !== "string" || value.length > 2048) return "/files";
  if (!/^\/files(\/|\?|$)/.test(value) || value.includes("\\")) return "/files";
  return value;
}
