import {
  File01Icon,
  Image01Icon,
  MusicNote01Icon,
  Pdf01Icon,
  SourceCodeIcon,
  Video01Icon,
  Zip01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

import type { FileKind } from "@/lib/format";

const icons: Record<FileKind, IconSvgElement> = {
  image: Image01Icon,
  video: Video01Icon,
  audio: MusicNote01Icon,
  pdf: Pdf01Icon,
  text: SourceCodeIcon,
  archive: Zip01Icon,
  other: File01Icon,
};

export function FileIcon({ kind, className }: { kind: FileKind; className?: string }) {
  return <HugeiconsIcon icon={icons[kind]} strokeWidth={1.5} className={className} aria-hidden />;
}
