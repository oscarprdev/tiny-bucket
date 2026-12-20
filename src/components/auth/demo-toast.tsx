"use client";

import { useEffect, useTransition } from "react";
import { toast } from "sonner";

import { loginAsDemo } from "@/app/login/actions";

const TOAST_ID = "demo-account";

/** Offers the shared demo account, in the bottom-right corner, until it's used or dismissed. */
export function DemoToast({ next = "" }: { next?: string }) {
  const [, startTransition] = useTransition();

  useEffect(() => {
    toast("A demo account is ready", {
      id: TOAST_ID,
      description: "Try the app without creating an account.",
      position: "bottom-right",
      duration: Infinity,
      closeButton: true,
      action: {
        label: "Try demo",
        onClick: () => {
          startTransition(async () => {
            const result = await loginAsDemo(next);
            if (result?.error) toast.error(result.error);
          });
        },
      },
    });
    return () => {
      toast.dismiss(TOAST_ID);
    };
  }, [next]);

  return null;
}
