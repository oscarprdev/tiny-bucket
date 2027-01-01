"use client";

import { ArrowLeft02Icon, Mail01Icon, UserAdd01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useActionState, useId } from "react";

import { signUp } from "@/app/login/actions";
import { textLink } from "@/components/auth/text-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

export function SignUpForm() {
  const [state, action, pending] = useActionState(signUp, null);
  const invalid = Boolean(state && "error" in state);
  const passwordHint = useId();

  if (state && "sent" in state) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <p className="flex items-center gap-3 rounded-2xl bg-info-muted px-4 py-3 text-sm text-pretty text-info-muted-foreground">
          <HugeiconsIcon icon={Mail01Icon} strokeWidth={2} className="size-5 shrink-0" aria-hidden />
          Check your email to verify your address, then sign in.
        </p>
        <Link href="/login" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          <HugeiconsIcon icon={ArrowLeft02Icon} strokeWidth={2} data-icon="inline-start" />
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="name" className="sr-only">
          Name
        </FieldLabel>
        <Input id="name" name="name" placeholder="Name" autoComplete="name" autoFocus required className="h-10" />
      </Field>
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor="email" className="sr-only">
          Email
        </FieldLabel>
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="Email"
          autoComplete="email"
          required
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
          autoComplete="new-password"
          minLength={8}
          required
          aria-invalid={invalid}
          aria-describedby={passwordHint}
          className="h-10"
        />
        {/* Stays visible while typing, unlike a placeholder. */}
        <FieldDescription id={passwordHint} className="px-3">
          Use at least 8 characters.
        </FieldDescription>
        <FieldError>{state && "error" in state ? state.error : undefined}</FieldError>
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <HugeiconsIcon icon={UserAdd01Icon} strokeWidth={2} data-icon="inline-start" />
        )}
        Create account
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Have an account?{" "}
        <Link href="/login" className={textLink}>
          Sign in
        </Link>
      </p>
    </form>
  );
}
