"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { demoCredentials } from "@/lib/auth/demo";
import { MIN_PASSWORD_LENGTH, createAuthManager, type AuthErrorCode } from "@/lib/auth/manager";
import { reserveAttempt } from "@/lib/auth/rate-limit";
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
  const password = passwordFrom(formData.get("password"));
  const next = formData.get("next");
  if (!email || !password) return { error: "Enter your email and password.", email: email ?? undefined };

  const attempt = reserveAttempt("sign_in", await clientId());
  if (!attempt.ok) {
    audit({ event: "sign_in", outcome: "denied", code: "rate_limited" });
    return { error: tooManyAttempts(attempt.retryAfterMs), email };
  }
  if (attempt.delayMs > 0) await sleep(attempt.delayMs);

  const result = await createAuthManager().signIn({ email, password });
  if (!result.ok) {
    audit({ event: "sign_in", outcome: outcomeOf(result.code), code: result.code });
    // Only a wrong password stays counted.
    if (result.code === "invalid_credentials") await sleep(FAILED_LOGIN_DELAY_MS);
    else attempt.refund();
    return { error: result.error, email };
  }

  // Takes back this attempt only: earlier failures stay, or one account of one's
  // own would buy unlimited guesses at another.
  attempt.refund();
  audit({ event: "sign_in", outcome: "ok", userId: result.data.userId });
  await startSession(result.data.token);
  redirect(safeNext(next));
}

/** Signs in as the shared demo account, if this deployment has one. */
export async function loginAsDemo(next: string): Promise<{ error: string } | undefined> {
  const demo = demoCredentials();
  if (!demo) return { error: "The demo isn't available right now." };
  const attempt = reserveAttempt("demo_sign_in", await clientId());
  if (!attempt.ok) {
    audit({ event: "demo_sign_in", outcome: "denied", code: "rate_limited" });
    return { error: tooManyAttempts(attempt.retryAfterMs) };
  }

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
  const password = passwordFrom(formData.get("password"));
  if (!name || !email || !password) return { error: "Enter your name, email and password." };
  if (password.length < MIN_PASSWORD_LENGTH)
    return { error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` };
  const attempt = reserveAttempt("sign_up", await clientId());
  if (!attempt.ok) {
    audit({ event: "sign_up", outcome: "denied", code: "rate_limited" });
    return { error: tooManyAttempts(attempt.retryAfterMs) };
  }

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

function tooManyAttempts(retryAfterMs: number): string {
  return `Too many attempts. Try again in ${pluralize(Math.ceil(retryAfterMs / 60_000), "minute")}.`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** An outage is a failure; any other answer is Auth Manager turning the request down. */
function outcomeOf(code: AuthErrorCode): "denied" | "failed" {
  return code === "unavailable" ? "failed" : "denied";
}

/**
 * Identifies the client for the per-client rate limit. Behind a reverse proxy
 * the last X-Forwarded-For entry is the one it added. When Next.js is exposed
 * directly a client can send its own header and dodge this limit, which is why
 * rate-limit.ts also slows every sign-in down once many have failed.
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

/** Passwords go to Auth Manager exactly as typed: spaces are part of them. */
function passwordFrom(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && value && value.length <= MAX_PASSWORD_LENGTH ? value : null;
}

/** Only follow redirects back into the app, never to another site. */
function safeNext(value: FormDataEntryValue | null): string {
  if (typeof value !== "string" || value.length > 2048) return "/files";
  if (!/^\/files(\/|\?|$)/.test(value) || value.includes("\\")) return "/files";
  return value;
}
