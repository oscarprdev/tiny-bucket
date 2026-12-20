import type { Metadata } from "next";

import { DemoToast } from "@/components/auth/demo-toast";
import { demoCredentials } from "@/lib/auth/demo";

import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-5 py-16">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold text-balance">Create an account</h1>
          <p className="text-sm text-pretty text-muted-foreground">
            One account signs you in to Tiny Bucket and the other apps.
          </p>
        </div>
        {demoCredentials() && <DemoToast />}
        <SignUpForm />
      </div>
    </main>
  );
}
