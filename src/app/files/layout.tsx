import { UploadProvider } from "@/components/uploads/upload-provider";

export default function FilesLayout({ children }: LayoutProps<"/files">) {
  return <UploadProvider>{children}</UploadProvider>;
}
