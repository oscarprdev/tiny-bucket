"use server";

import { redirect } from "next/navigation";
import { endSession, startSession } from "@/lib/auth/session";
import { checkPassword, isAuthConfigured } from "@/lib/auth/token";

export type LoginState = { error: string } | null;

/** Slows down password guessing a little. */
const FAILED_LOGIN_DELAY_MS = 750;

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const password = formData.get("password");
  const next = formData.get("next");

  if (typeof password !== "string" || !password) return { error: "Enter your password." };
  if (!isAuthConfigured()) {
    return { error: "Sign-in isn't set up yet. Add APP_PASSWORD and SESSION_SECRET to .env.local." };
  }
  if (!checkPassword(password)) {
    await new Promise((resolve) => setTimeout(resolve, FAILED_LOGIN_DELAY_MS));
    return { error: "That password isn't right." };
  }

  await startSession();
  redirect(safeNext(next));
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/login");
}

/** Only follow redirects back into the app, never to another site. */
function safeNext(value: FormDataEntryValue | null): string {
  if (typeof value !== "string" || !value.startsWith("/files") || value.startsWith("//")) return "/files";
  return value;
}
