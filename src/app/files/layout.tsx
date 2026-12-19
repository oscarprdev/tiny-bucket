import Link from "next/link";

import { logout } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { UploadProvider } from "@/components/uploads/upload-provider";

export default function FilesLayout({ children }: LayoutProps<"/files">) {
  return (
    <UploadProvider>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-5 sm:px-10">
        <Link
          href="/files"
          className="rounded-lg text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Tiny Bucket
        </Link>
        <form action={logout}>
          <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
            Sign out
          </Button>
        </form>
      </header>
      {children}
    </UploadProvider>
  );
}
