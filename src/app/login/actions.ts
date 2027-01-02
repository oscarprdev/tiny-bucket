"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { demoCredentials } from "@/lib/auth/demo";
import { MIN_PASSWORD_LENGTH, createAuthManager, type AuthErrorCode } from "@/lib/auth/manager";
import { clearFailedLogins, loginRetryAfter, recordFailedLogin } from "@/lib/auth/rate-limit";
import { endSession, startSession } from "@/lib/auth/session";
import { pluralize } from "@/lib/format";
import { audit } from "@/lib/security/audit";

/** `email` is what was typed, so the form can keep it after a failed attempt. */
export type LoginState = { error: string; email?: string } | null;
export type SignUpState = { error: string } | { sent: true } | null;

/** Slows down each wrong guess a little on top of the rate limit. */
const FAILED_LOGIN_DELAY_MS = 750;
const MAX_EMAIL_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 1024;
const MAX_NAME_LENGTH = 100;

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = text(formData.get("email"), MAX_EMAIL_LENGTH)?.toLowerCase();
  const password = text(formData.get("password"), MAX_PASSWORD_LENGTH);
  const next = formData.get("next");
  if (!email || !password) return { error: "Enter your email and password.", email: email ?? undefined };

  const client = await clientId();
  const retryAfter = loginRetryAfter(client);
  if (retryAfter > 0) {
    audit({ event: "sign_in", outcome: "denied", code: "rate_limited" });
    return { error: `Too many attempts. Try again in ${pluralize(Math.ceil(retryAfter / 60_000), "minute")}.`, email };
  }

  const result = await createAuthManager().signIn({ email, password });
  if (!result.ok) {
    audit({ event: "sign_in", outcome: outcomeOf(result.code), code: result.code });
    if (result.code === "invalid_credentials") {
      recordFailedLogin(client);
      await new Promise((resolve) => setTimeout(resolve, FAILED_LOGIN_DELAY_MS));
    }
    return { error: result.error, email };
  }

  clearFailedLogins(client);
  audit({ event: "sign_in", outcome: "ok", userId: result.data.userId });
  await startSession(result.data.token);
  redirect(safeNext(next));
}

/** Signs in as the shared demo account, if this deployment has one. */
export async function loginAsDemo(next: string): Promise<{ error: string } | undefined> {
  const demo = demoCredentials();
  if (!demo) return { error: "The demo isn't available right now." };

  const result = await createAuthManager().signIn(demo);
  if (!result.ok) {
    audit({ event: "demo_sign_in", outcome: outcomeOf(result.code), code: result.code });
    return { error: "Couldn't open the demo. Try again." };
  }

  audit({ event: "demo_sign_in", outcome: "ok", userId: result.data.userId });
  await startSession(result.data.token);
  redirect(safeNext(next));
}

export async function signUp(_previous: SignUpState, formData: FormData): Promise<SignUpState> {
  const name = text(formData.get("name"), MAX_NAME_LENGTH);
  const email = text(formData.get("email"), MAX_EMAIL_LENGTH)?.toLowerCase();
  const password = text(formData.get("password"), MAX_PASSWORD_LENGTH);
  if (!name || !email || !password) return { error: "Enter your name, email and password." };
  if (password.length < MIN_PASSWORD_LENGTH)
    return { error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` };

  const result = await createAuthManager().signUp({ name, email, password });
  if (!result.ok) {
    audit({ event: "sign_up", outcome: outcomeOf(result.code), code: result.code });
    return { error: result.error };
  }
  audit({ event: "sign_up", outcome: "ok" });

  // Auth Manager signs the account in right away only when it doesn't require
  // email verification (local setups); otherwise the user verifies first.
  if (!result.data.token) return { sent: true };
  await startSession(result.data.token);
  redirect("/files");
}

export async function logout(): Promise<void> {
  const ended = await endSession();
  audit({ event: "sign_out", outcome: ended ? "ok" : "failed" });
  redirect("/login");
}

/** An outage is a failure; any other answer is Auth Manager turning the request down. */
function outcomeOf(code: AuthErrorCode): "denied" | "failed" {
  return code === "unavailable" ? "failed" : "denied";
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

function text(value: FormDataEntryValue | null, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= maxLength ? trimmed : null;
}

/** Only follow redirects back into the app, never to another site. */
function safeNext(value: FormDataEntryValue | null): string {
  if (typeof value !== "string" || value.length > 2048) return "/files";
  if (!/^\/files(\/|\?|$)/.test(value) || value.includes("\\")) return "/files";
  return value;
}
