"use client";

import { useEffect, useTransition } from "react";
import { toast } from "sonner";

import { loginAsDemo } from "@/app/login/actions";

const TOAST_ID = "demo-account";

/** Offers the shared demo account, in the bottom-right corner, until it's used or dismissed. */
export function DemoToast({ next = "" }: { next?: string }) {
  const [, startTransition] = useTransition();

  useEffect(() => {
    function offer() {
      toast("A demo account is ready", {
        id: TOAST_ID,
        description: "Try the app without creating an account.",
        position: "bottom-right",
        duration: Infinity,
        closeButton: true,
        action: {
          label: "Try demo",
          onClick: (event) => {
            // Keep the toast and turn it into progress until the redirect.
            event.preventDefault();
            start();
          },
        },
      });
    }

    function start() {
      // Sonner merges updates into the existing toast, so clear the offer's parts.
      toast.loading("Opening the demo…", {
        id: TOAST_ID,
        position: "bottom-right",
        duration: Infinity,
        description: undefined,
        action: undefined,
        closeButton: false,
      });
      startTransition(async () => {
        const result = await loginAsDemo(next);
        if (result?.error) {
          toast.error(result.error);
          offer();
        }
      });
    }

    offer();
    return () => {
      toast.dismiss(TOAST_ID);
    };
  }, [next]);

  return null;
}
