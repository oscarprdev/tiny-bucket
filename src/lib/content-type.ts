/**
 * Content types for files whose stored type is missing or generic. Files put in
 * the bucket by other tools (the Cloudflare dashboard, rclone, scripts) often
 * have no useful type, which would leave them without a preview.
 */

const byExtension: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  bmp: "image/bmp",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  ogv: "video/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  oga: "audio/ogg",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  pdf: "application/pdf",
  json: "application/json",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  log: "text/plain",
  html: "text/html",
  htm: "text/html",
  css: "text/css",
  xml: "application/xml",
};

/** Types that say nothing about what a file is. */
const genericTypes = new Set(["", "application/octet-stream", "binary/octet-stream"]);

export function isGenericContentType(contentType: string | null | undefined): boolean {
  return genericTypes.has((contentType ?? "").split(";")[0].trim().toLowerCase());
}

/** The type to use for a file: the stored one, or one guessed from the name when that is generic. */
export function resolveContentType(contentType: string | null | undefined, name: string): string {
  if (contentType && !isGenericContentType(contentType)) return contentType;
  const dot = name.lastIndexOf(".");
  const guessed = dot > 0 ? byExtension[name.slice(dot + 1).toLowerCase()] : undefined;
  return guessed ?? (contentType || "application/octet-stream");
}
