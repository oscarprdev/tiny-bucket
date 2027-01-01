"use client";

import { Folder01Icon, FolderAddIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";

import { listFolders, moveItem } from "@/app/files/actions";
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
import { folderOptions, type FolderOption } from "@/lib/bucket/folders";
import { baseName, folderName, folderSegments, ROOT_NAME } from "@/lib/bucket/paths";
import { cn } from "@/lib/utils";

type MoveDialogProps = {
  /** File key, or folder path ending in "/". */
  path: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Asks where to move a file or folder, narrowing the existing folders as you type. */
export function MoveDialog({ path, open, onOpenChange }: MoveDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <MoveForm path={path} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function MoveForm({ path, onDone }: { path: string; onDone: () => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [folders, setFolders] = useState<string[] | null>(null);
  // -1 means nothing is highlighted yet, so Enter can't move by accident.
  const [active, setActive] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    const showError = (message: string) => {
      setFolders([]);
      setError(message);
    };
    listFolders().then(
      (result) => {
        if (cancelled) return;
        if (result.ok) setFolders(result.folders);
        else showError(result.error);
      },
      () => {
        if (!cancelled) showError("Couldn't load your folders. You can still type a path.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const options = folders ? folderOptions(folders, query, path) : [];
  const selected = options[active] as FolderOption | undefined;
  const optionId = (index: number) => `${id}-option-${index}`;

  useEffect(() => {
    document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [id, active]);

  function move(option: FolderOption | undefined) {
    if (!option) return;
    startTransition(async () => {
      const result = await moveItem(path, option.path);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // The item leaves this folder, so say where it went.
      toast.success(`Moved to “${option.path === "" ? ROOT_NAME : folderName(option.path)}”`);
      onDone();
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    move(selected);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    setActive((current) => Math.max(0, Math.min(options.length - 1, current + step)));
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      <DialogHeader>
        <DialogTitle>Move “{baseName(path)}”</DialogTitle>
        <DialogDescription className="text-pretty">Search folders, or type a new path.</DialogDescription>
      </DialogHeader>
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={id} className="sr-only">
          Destination folder
        </FieldLabel>
        <Input
          id={id}
          role="combobox"
          aria-expanded
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={selected ? optionId(active) : undefined}
          aria-invalid={Boolean(error)}
          value={query}
          placeholder="Search folders"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(event.target.value.trim() ? 0 : -1);
            setError(null);
          }}
          onKeyDown={handleKeyDown}
        />
        <FieldError>{error}</FieldError>
      </Field>
      <div
        id={`${id}-list`}
        role="listbox"
        aria-label="Folders"
        className="-mx-2 flex max-h-64 min-h-20 flex-col gap-0.5 overflow-y-auto overscroll-contain"
      >
        {folders === null ? (
          <p className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
            <Spinner /> Loading folders…
          </p>
        ) : options.length === 0 ? (
          <p className="px-2 py-2 text-sm text-muted-foreground">
            {query.trim() === "" ? "No other folders. Type a path to create one." : "Can't move there."}
          </p>
        ) : (
          options.map((option, index) => (
            <OptionRow
              key={option.path}
              id={optionId(index)}
              option={option}
              active={option === selected}
              disabled={pending}
              onHover={() => setActive(index)}
              onChoose={() => move(option)}
            />
          ))
        )}
      </div>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending || !selected}>
          {pending && <Spinner data-icon="inline-start" />}
          Move
        </Button>
      </DialogFooter>
    </form>
  );
}

type OptionRowProps = {
  id: string;
  option: FolderOption;
  active: boolean;
  disabled: boolean;
  onHover: () => void;
  onChoose: () => void;
};

function OptionRow({ id, option, active, disabled, onHover, onChoose }: OptionRowProps) {
  const parents = folderSegments(option.path).slice(0, -1).join(" / ");
  return (
    // Options aren't focusable on purpose: the input keeps focus and handles the
    // keyboard, pointing at the highlighted option with aria-activedescendant.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-disabled={disabled}
      onMouseMove={onHover}
      onClick={disabled ? undefined : onChoose}
      title={option.path === "" ? ROOT_NAME : folderSegments(option.path).join(" / ")}
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm",
        active && "bg-accent text-accent-foreground ring-2 ring-accent-ring ring-inset",
        disabled && "cursor-default opacity-60",
      )}
    >
      <HugeiconsIcon
        icon={option.isNew ? FolderAddIcon : Folder01Icon}
        strokeWidth={2}
        className={cn("size-4 shrink-0", !active && "text-muted-foreground")}
      />
      <span className="min-w-0 flex-1 truncate">
        {option.isNew ? (
          <>
            New folder <span className="font-medium">“{folderSegments(option.path).join(" / ")}”</span>
          </>
        ) : (
          <>
            <span className="font-medium">{option.path === "" ? ROOT_NAME : folderName(option.path)}</span>
            {parents && <span className={cn("ms-2", !active && "text-muted-foreground")}>{parents}</span>}
          </>
        )}
      </span>
    </div>
  );
}
