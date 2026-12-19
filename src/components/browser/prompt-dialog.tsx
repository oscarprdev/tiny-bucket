"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import type { ActionResult } from "@/app/files/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

type PromptDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  submitLabel: string;
  /** Selects the name without its extension on focus, like Finder does. */
  selectStem?: boolean;
  /** Checks the value before submitting. Returns an error message or null. */
  validate?: (value: string) => string | null;
  onSubmit: (value: string) => Promise<ActionResult>;
};

/** A small dialog that asks for one value, e.g. a name or a folder path. */
export function PromptDialog({ open, onOpenChange, ...props }: PromptDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <PromptForm {...props} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PromptForm({
  title,
  description,
  label,
  defaultValue = "",
  placeholder,
  submitLabel,
  selectStem,
  validate,
  onSubmit,
  onDone,
}: Omit<PromptDialogProps, "open" | "onOpenChange"> & { onDone: () => void }) {
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    const invalid = validate?.(trimmed);
    if (invalid) {
      setError(invalid);
      return;
    }
    startTransition(async () => {
      const result = await onSubmit(trimmed);
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription className="text-pretty">{description}</DialogDescription>}
      </DialogHeader>
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={id} className="sr-only">
          {label}
        </FieldLabel>
        <Input
          id={id}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          onFocus={(event) => {
            if (!selectStem) return;
            const dot = event.target.value.lastIndexOf(".");
            event.target.setSelectionRange(0, dot > 0 ? dot : event.target.value.length);
          }}
        />
        <FieldError>{error}</FieldError>
      </Field>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
