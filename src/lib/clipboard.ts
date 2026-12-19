import { toast } from "sonner";

/** Copies a link and confirms with a toast. */
export async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied");
  } catch {
    toast.error("Couldn't copy the link. Your browser blocked clipboard access.");
  }
}
