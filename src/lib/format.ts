const sizeFormatter = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const units = ["B", "KB", "MB", "GB", "TB"];

/** 48213 -> "47.1 KB" */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${sizeFormatter.format(value)} ${units[unit]}`;
}

// Short dates render on the server and the client, so pin the time zone to avoid
// hydration mismatches around midnight.
const dateFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const dateTimeFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "19 Dec 2026" */
export function formatDate(iso: string): string {
  return iso ? dateFormatter.format(new Date(iso)) : "";
}

/** "19 Dec 2026, 12:20" */
export function formatDateTime(iso: string): string {
  return iso ? dateTimeFormatter.format(new Date(iso)) : "";
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString("en")} ${count === 1 ? singular : plural}`;
}

export type FileKind = "image" | "video" | "audio" | "pdf" | "text" | "archive" | "other";

const textExtensions = /\.(txt|md|csv|json|ya?ml|toml|xml|log|ts|tsx|js|jsx|go|py|rs|sh|css|html?)$/i;
const archiveExtensions = /\.(zip|tar|gz|tgz|rar|7z|bz2|xz)$/i;

/** Groups a file by how it can be previewed. */
export function fileKind(contentType: string, name: string): FileKind {
  if (contentType.startsWith("image/")) return "image";
  if (contentType.startsWith("video/")) return "video";
  if (contentType.startsWith("audio/")) return "audio";
  if (contentType === "application/pdf") return "pdf";
  if (contentType.startsWith("text/") || contentType === "application/json" || textExtensions.test(name)) {
    return "text";
  }
  if (archiveExtensions.test(name)) return "archive";
  return "other";
}

/** Short uppercase extension used as a label: "photo.webp" -> "WEBP". */
export function extensionLabel(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0
    ? name
        .slice(dot + 1)
        .toUpperCase()
        .slice(0, 5)
    : "";
}
