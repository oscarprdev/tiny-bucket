import type { Metadata } from "next";
import { Suspense } from "react";

import { BrandMark } from "@/components/brand-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { demoCredentials } from "@/lib/auth/demo";
import { createAuthManager } from "@/lib/auth/manager";
import { redirectSignedIn } from "@/lib/auth/session";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-5 py-16">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-2">
          <BrandMark className="mb-2 size-12 rounded-2xl" />
          <h1 className="text-2xl font-medium text-balance">Tiny Bucket</h1>
          <p className="text-sm text-pretty text-muted-foreground">Sign in to open your bucket.</p>
        </div>
        <Suspense
          fallback={
            <div role="status" aria-label="Loading" aria-busy="true" className="flex flex-col gap-4">
              <Skeleton className="h-10 rounded-4xl" />
              <Skeleton className="h-10 rounded-4xl" />
              <Skeleton className="h-10 rounded-4xl" />
              {/* Holds the links row so the form doesn't jump when it loads. */}
              <div className="h-5" />
            </div>
          }
        >
          <SignIn />
        </Suspense>
      </div>
    </main>
  );
}

/** The form, for visitors who aren't signed in already. */
async function SignIn() {
  await redirectSignedIn();
  return <LoginForm forgotPasswordUrl={createAuthManager().forgotPasswordUrl()} demo={demoCredentials() !== null} />;
}
