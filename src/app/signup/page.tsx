import type { Metadata } from "next";

import { DemoToast } from "@/components/auth/demo-toast";
import { BrandMark } from "@/components/brand-mark";
import { demoCredentials } from "@/lib/auth/demo";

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
        {demoCredentials() && <DemoToast />}
        <SignUpForm />
      </div>
    </main>
  );
}
