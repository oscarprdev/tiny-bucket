"use client";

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
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm text-pretty">
          Check your email. Click the link we sent you to verify your address, then sign in.
        </p>
        <Link href="/login" className={buttonVariants({ variant: "secondary", size: "lg" })}>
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
        {pending && <Spinner data-icon="inline-start" />}
        Create account
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already have one?{" "}
        <Link href="/login" className={textLink}>
          Sign in
        </Link>
      </p>
    </form>
  );
}
