import { parentFolder } from "./paths";

/** What a bucket holds right now. Folders are the bucket's own markers; files imply their parents. */
export type Snapshot = {
  files: { key: string; size: number }[];
  /** Folder paths ending in "/". */
  folders: string[];
  /** False when the bucket holds more than one page of items. */
  complete: boolean;
};

export type Usage = { files: number; bytes: number; folders: number };

/** Something a user asks to do that adds to, or rearranges, the bucket. */
export type Change =
  /** `size` is null when the browser didn't say how big the file is. */
  | { type: "upload"; key: string; size: number | null }
  | { type: "folder"; path: string }
  | { type: "move"; from: string; to: string };

/** Counts files, bytes and folders, including every folder a file's path implies. */
export function measure(snapshot: Snapshot): Usage {
  const folders = new Set<string>();
  const add = (path: string) => {
    for (let current = path; current; current = parentFolder(current)) folders.add(current);
  };
  for (const folder of snapshot.folders) add(folder);
  for (const file of snapshot.files) add(parentFolder(file.key));
  return {
    files: snapshot.files.length,
    bytes: snapshot.files.reduce((sum, file) => sum + file.size, 0),
    folders: folders.size,
  };
}

/** The bucket as it would be once `change` went through. */
export function applyChange(snapshot: Snapshot, change: Change): Snapshot {
  switch (change.type) {
    case "upload":
      // Uploading over an existing key replaces it instead of adding a file.
      return {
        ...snapshot,
        files: [
          ...snapshot.files.filter((file) => file.key !== change.key),
          { key: change.key, size: change.size ?? 0 },
        ],
      };
    case "folder":
      return { ...snapshot, folders: [...snapshot.folders, change.path] };
    case "move": {
      const isFolder = change.from.endsWith("/");
      const remap = (path: string) => {
        if (isFolder) return path.startsWith(change.from) ? change.to + path.slice(change.from.length) : path;
        return path === change.from ? change.to : path;
      };
      return {
        ...snapshot,
        files: snapshot.files.map((file) => ({ ...file, key: remap(file.key) })),
        folders: snapshot.folders.map(remap),
      };
    }
  }
}
