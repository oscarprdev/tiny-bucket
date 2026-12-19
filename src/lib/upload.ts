import { encodePath } from "./bucket/paths";

/** JSON body returned by PUT /api/files/[...key] when an upload fails. */
export type UploadErrorBody = { error: string; code: string };

export type UploadResult =
  | { ok: true }
  | { ok: false; conflict: boolean; message: string };

type UploadOptions = {
  overwrite?: boolean;
  onProgress?: (loaded: number) => void;
};

/**
 * Sends one file to the upload route. Uses XMLHttpRequest because fetch can't
 * report upload progress.
 */
export function uploadFile(key: string, file: File, { overwrite = false, onProgress }: UploadOptions = {}) {
  return new Promise<UploadResult>((resolve) => {
    const xhr = new XMLHttpRequest();
    const query = overwrite ? "?overwrite=1" : "";
    xhr.open("PUT", `/api/files/${encodePath(key)}${query}`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.responseType = "json";

    xhr.upload.onprogress = (event) => onProgress?.(event.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ ok: true });
        return;
      }
      const body = xhr.response as UploadErrorBody | null;
      resolve({
        ok: false,
        conflict: xhr.status === 409,
        message: body?.error ?? "Upload failed. Try again.",
      });
    };
    xhr.onerror = () => resolve({ ok: false, conflict: false, message: "Connection lost. Try again." });
    xhr.send(file);
  });
}
