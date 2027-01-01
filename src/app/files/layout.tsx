import { Logout01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";

import { logout } from "@/app/login/actions";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { UploadProvider } from "@/components/uploads/upload-provider";

export default function FilesLayout({ children }: LayoutProps<"/files">) {
  return (
    <UploadProvider>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-5 sm:px-10">
        <Link href="/files" className="flex items-center gap-2 rounded-md text-sm font-semibold focus-ring">
          <BrandMark />
          Tiny Bucket
        </Link>
        <form action={logout}>
          <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
            <HugeiconsIcon icon={Logout01Icon} strokeWidth={2} data-icon="inline-start" />
            Sign out
          </Button>
        </form>
      </header>
      {children}
    </UploadProvider>
  );
}
