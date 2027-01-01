import type { ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type IconButtonProps = Omit<ComponentProps<typeof Button>, "render" | "className" | "style"> & {
  className?: string;
  /** Names the button for screen readers. */
  label: string;
  /** Shown on hover and focus. Defaults to the label. */
  tooltip?: string;
};

/** An icon-only button: always labelled and with a tooltip. Works as a `render` target for menu and dialog triggers. */
export function IconButton({ label, tooltip = label, size = "icon", variant, disabled, ...props }: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={label}
        render={<Button size={size} variant={variant} disabled={disabled} />}
        {...props}
      />
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
