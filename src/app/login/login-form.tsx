"use client";

import { CheckmarkCircle02Icon, Login01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";

import { DemoToast } from "@/components/auth/demo-toast";
import { textLink } from "@/components/auth/text-link";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

import { login } from "./actions";

export function LoginForm({ forgotPasswordUrl, demo }: { forgotPasswordUrl: string; demo: boolean }) {
  const [state, action, pending] = useActionState(login, null);
  const params = useSearchParams();
  const next = params.get("next") ?? "";
  const verified = params.get("verified") === "1";
  const invalid = Boolean(state?.error);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      {demo && <DemoToast next={next} />}
      {verified && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-2xl bg-success-muted px-4 py-3 text-sm text-pretty text-success-muted-foreground"
        >
          <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={2} className="size-4 shrink-0" aria-hidden />
          Email verified. Sign in to continue.
        </p>
      )}
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor="email" className="sr-only">
          Email
        </FieldLabel>
        {/* React resets the form after each attempt; the typed email comes back from the action. */}
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="Email"
          autoComplete="email"
          autoFocus
          required
          defaultValue={state?.email ?? ""}
          aria-invalid={invalid}
          className="h-10"
        />
      </Field>
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor="password" className="sr-only">
          Password
        </FieldLabel>
        <Input
          id="password"
          name="password"
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          required
          aria-invalid={invalid}
          className="h-10"
        />
        <FieldError>{state?.error}</FieldError>
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <HugeiconsIcon icon={Login01Icon} strokeWidth={2} data-icon="inline-start" />
        )}
        Sign in
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-muted-foreground">
        <a href={forgotPasswordUrl} className={textLink}>
          Forgot password?
        </a>
        <Link href="/signup" className={textLink}>
          Create an account
        </Link>
      </div>
    </form>
  );
}
