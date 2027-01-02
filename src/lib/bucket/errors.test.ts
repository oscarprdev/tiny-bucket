import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BucketError } from "./client";
import { describeError } from "./errors";

const warn = vi.fn<typeof console.warn>();

beforeEach(() => {
  warn.mockClear();
  vi.spyOn(console, "warn").mockImplementation(warn);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const SETUP = "Set R2_PROXY_URL and R2_PROXY_API_KEY in .env.local to connect to the bucket.";

describe("describeError", () => {
  it.each([
    new Error(SETUP),
    new BucketError(SETUP, 503, "not_configured"),
    new BucketError("The proxy rejected the API key", 401, "unauthorized"),
    new BucketError("Can't reach the bucket proxy at https://proxy.test", 503, "unavailable"),
    new BucketError("boom at https://proxy.test", 500, "internal"),
    new Error('R2_PUBLIC_URL must be a full URL. Got "pub-abc.r2.dev".'),
  ])("never shows setup details (%s)", (error) => {
    expect(describeError(error)).not.toMatch(/R2_|\.env|https?:/);
  });

  it("logs a safe code, and nothing for an everyday refusal", () => {
    describeError(new BucketError("Can't reach the bucket proxy at https://proxy.test", 503, "unavailable"));
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).not.toContain("proxy.test");
    expect(JSON.parse(warn.mock.calls[0][0] as string)).toMatchObject({ event: "bucket_error", code: "unavailable" });

    warn.mockClear();
    for (const code of ["not_found", "already_exists", "invalid_input", "too_large"] as const) {
      describeError(new BucketError("refused", 400, code));
    }
    expect(warn).not.toHaveBeenCalled();
  });
});
