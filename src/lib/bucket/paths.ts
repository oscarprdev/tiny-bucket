/**
 * Path helpers shared by server and client code. Folder paths always end in
 * "/" and the bucket root is the empty string, matching the proxy API.
 */

/** Display name of the bucket root. */
export const ROOT_NAME = "All files";

/** Display name of a folder: "a/b/" -> "b", "" -> "All files". */
export function folderName(folder: string): string {
  return folderSegments(folder).at(-1) ?? ROOT_NAME;
}

/** URL-encodes each segment of a key or folder path, keeping the slashes. */
export function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

/**
 * Builds a folder path from a page's route segments. Next.js passes page params
 * still URL-encoded ("my%20photos"), so each one is decoded here. Returns null
 * when a segment isn't valid encoding.
 */
export function folderFromSegments(segments: string[] | undefined): string | null {
  if (!segments?.length) return "";
  try {
    return `${segments.map((segment) => decodeURIComponent(segment)).join("/")}/`;
  } catch {
    return null;
  }
}

/** Splits a folder path into its names: "a/b/" -> ["a", "b"]. */
export function folderSegments(folder: string): string[] {
  return folder.split("/").filter(Boolean);
}

/** The page that lists a folder. */
export function folderHref(folder: string): string {
  const trimmed = folder.replace(/\/+$/, "");
  return trimmed ? `/files/${encodePath(trimmed)}` : "/files";
}

/** The parent folder of a file key or folder path. */
export function parentFolder(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  const index = trimmed.lastIndexOf("/");
  return index === -1 ? "" : trimmed.slice(0, index + 1);
}

/** Last name in a file key or folder path: "a/b.png" -> "b.png", "a/b/" -> "b". */
export function baseName(path: string): string {
  return path.split("/").findLast(Boolean) ?? "";
}

/** Turns a folder path typed by the user into an API folder path: " /a/b " -> "a/b/". */
export function toFolderPath(input: string): string {
  const trimmed = input.trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `${trimmed}/` : "";
}

/** Joins a folder path and a name: ("a/", "b.png") -> "a/b.png". */
export function joinPath(folder: string, name: string): string {
  return `${folder}${name}`;
}

/**
 * Same-origin URL that streams a file through this app, so private files can
 * be previewed without exposing the proxy API key.
 */
export function fileUrl(key: string, options: { download?: boolean; version?: string; token?: string } = {}): string {
  const params = new URLSearchParams();
  if (options.download) params.set("download", "1");
  // Named `rev` because browsers may still hold year-long copies of the old `?v=` URLs.
  if (options.version) params.set("rev", options.version);
  if (options.token) params.set("t", options.token);
  const query = params.size ? `?${params}` : "";
  return `/api/files/${encodePath(key)}${query}`;
}

/** Checks a single file or folder name typed by the user. Returns an error message or null. */
export function validateName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name.";
  if (trimmed.includes("/")) return "Names can't contain “/”.";
  if (trimmed === "." || trimmed === "..") return "Choose a different name.";
  if (hasControlCharacters(trimmed)) return "Names can't contain control characters.";
  if (new TextEncoder().encode(trimmed).length > 255) return "That name is too long.";
  return null;
}

const MAX_KEY_BYTES = 1024;

/** True when the text has an ASCII control character (U+0000–U+001F or U+007F). */
function hasControlCharacters(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * True for a well-formed file key or folder path ("" is the root). Rejects
 * "." and ".." segments, empty segments and control characters, so a request
 * can never be rewritten into a different key on its way to the proxy.
 */
export function isSafePath(path: string): boolean {
  if (path === "") return true;
  if (new TextEncoder().encode(path).length > MAX_KEY_BYTES) return false;
  if (hasControlCharacters(path)) return false;
  const segments = path.endsWith("/") ? path.slice(0, -1).split("/") : path.split("/");
  return segments.every((segment) => segment !== "" && segment !== "." && segment !== "..");
}
