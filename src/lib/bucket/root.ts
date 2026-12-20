import { isSafePath } from "./paths";

/**
 * The folder of the bucket an account works inside. The default root is the
 * whole bucket and leaves every path as it is. A folder root (the demo
 * account's) hides everything above it: the account sees its folder as the top
 * level, and anything it asks for is placed inside that folder, so it can't
 * name a path outside it.
 */
export class BucketRoot {
  /** Empty for the whole bucket, otherwise a folder path ending in "/". */
  readonly prefix: string;

  constructor(prefix = "") {
    if (prefix !== "" && (!prefix.endsWith("/") || !isSafePath(prefix))) {
      throw new Error(`A bucket root must be a folder path ending in "/", got "${prefix}".`);
    }
    this.prefix = prefix;
  }

  /**
   * The path in the real bucket for one the account asked for, or null when it
   * can't be placed inside the root: unsafe segments like "..", or the root
   * itself unless `allowRoot` says it is fine (listing it, for example).
   */
  toBucket(path: string, { allowRoot = false } = {}): string | null {
    if (this.prefix === "") return path;
    if (path === "" ? !allowRoot : !isSafePath(path)) return null;
    return `${this.prefix}${path}`;
  }

  /**
   * The path as the account sees it, or null when it lies outside the root. The
   * root itself is the top level ("") when `allowRoot` is set, otherwise it is
   * not an entry of its own and gives null.
   */
  fromBucket(path: string, { allowRoot = false } = {}): string | null {
    if (this.prefix === "") return path;
    if (!path.startsWith(this.prefix)) return null;
    if (path === this.prefix) return allowRoot ? "" : null;
    return path.slice(this.prefix.length);
  }
}
