import { folderName, isSafePath, parentFolder, toFolderPath } from "./paths";

/** One row of the "move to" picker. */
export type FolderOption = {
  /** Folder path ending in "/" ("" is the bucket root). */
  path: string;
  /** True when the folder doesn't exist yet and moving there creates it. */
  isNew: boolean;
};

/**
 * Folders an item can move to, narrowed by what the user typed. Matches any
 * part of the path, best matches first. When nothing matches, offers to create
 * the typed path instead.
 *
 * `from` is the item being moved: its current folder is left out, and so is a
 * folder and everything inside it when a folder is the item.
 */
export function folderOptions(folders: string[], query: string, from: string): FolderOption[] {
  const source = parentFolder(from);
  const movingFolder = from.endsWith("/");
  const candidates = ["", ...folders].filter(
    (folder) => folder !== source && !(movingFolder && folder.startsWith(from)),
  );

  const typed = toFolderPath(query);
  if (!typed) return candidates.map((path) => ({ path, isNew: false }));

  const needle = typed.slice(0, -1).toLowerCase();
  const ranked = candidates
    .filter((folder) => folder !== "" && folder.toLowerCase().includes(needle))
    .map((path) => ({ path, rank: rank(path, needle) }))
    .toSorted((a, b) => a.rank - b.rank);
  if (ranked.length > 0) return ranked.map(({ path }) => ({ path, isNew: false }));

  const canCreate = isSafePath(typed) && typed !== source && !(movingFolder && typed.startsWith(from));
  return canCreate ? [{ path: typed, isNew: true }] : [];
}

function rank(path: string, needle: string): number {
  const lower = path.toLowerCase().slice(0, -1);
  if (lower === needle) return 0;
  if (folderName(path).toLowerCase().startsWith(needle)) return 1;
  if (lower.startsWith(needle)) return 2;
  return 3;
}
