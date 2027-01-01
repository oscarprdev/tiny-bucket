import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { ReactNode } from "react";

import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

type FolderMessageProps = {
  icon: IconSvgElement;
  title: string;
  description: ReactNode;
  /** The one next step, if there is one. */
  action?: ReactNode;
  tone?: "icon" | "error";
};

/** Centered message for empty folders and loading errors. */
export function FolderMessage({ icon, title, description, action, tone = "icon" }: FolderMessageProps) {
  return (
    <Empty className="py-24">
      <EmptyHeader>
        <EmptyMedia variant={tone}>
          <HugeiconsIcon icon={icon} strokeWidth={1.5} />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription className="text-pretty">{description}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
