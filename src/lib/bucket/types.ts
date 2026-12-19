/** A file stored in the bucket. */
export type BucketFile = {
  key: string;
  name: string;
  /** Parent folder path, ending in "/" ("" for the root). */
  folder: string;
  size: number;
  contentType: string;
  etag: string;
  /** ISO 8601 timestamp. */
  lastModified: string;
  /** Unauthenticated URL, only set when the proxy allows public access to this key. */
  publicUrl: string | null;
};

/** A virtual folder: a key prefix ending in "/". */
export type BucketFolder = {
  path: string;
  name: string;
};

/** One page of a folder's direct children. */
export type Listing = {
  folder: string;
  folders: BucketFolder[];
  files: BucketFile[];
  nextCursor: string | null;
};

export type MoveResult = {
  from: string;
  to: string;
  moved: number;
};
