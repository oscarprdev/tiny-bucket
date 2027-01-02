import type { Metadata } from "next";
import { Suspense } from "react";

import { DemoToast } from "@/components/auth/demo-toast";
import { BrandMark } from "@/components/brand-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { demoCredentials } from "@/lib/auth/demo";
import { redirectSignedIn } from "@/lib/auth/session";

import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-5 py-16">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-2">
          <BrandMark className="mb-2 size-12 rounded-2xl" />
          <h1 className="text-2xl font-medium text-balance">Create an account</h1>
          <p className="text-sm text-pretty text-muted-foreground">One account works across all the apps.</p>
        </div>
        <Suspense
          fallback={
            <div role="status" aria-label="Loading" aria-busy="true" className="flex flex-col gap-4">
              <Skeleton className="h-10 rounded-4xl" />
              <Skeleton className="h-10 rounded-4xl" />
              <Skeleton className="h-10 rounded-4xl" />
              {/* Hold the password hint, button and link row so the form doesn't jump when it loads. */}
              <div className="h-5" />
              <Skeleton className="h-10 rounded-4xl" />
              <div className="h-5" />
            </div>
          }
        >
          <SignUp />
        </Suspense>
      </div>
    </main>
  );
}

/** The form, for visitors who aren't signed in already. */
async function SignUp() {
  await redirectSignedIn();
  return (
    <>
      {demoCredentials() && <DemoToast />}
      <SignUpForm />
    </>
  );
}
