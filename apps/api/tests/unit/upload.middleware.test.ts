import { describe, it, expect } from "bun:test";
import {
  ALLOWED_EXTENSIONS,
  UploadError,
  parseSurahHint,
} from "../../src/middleware/upload.middleware";

describe("Upload Middleware Constants and Errors", () => {
  it("defines the canonical allowed video extensions", () => {
    expect(ALLOWED_EXTENSIONS).toEqual([".mp4", ".mov", ".mkv", ".webm"]);
    expect(ALLOWED_EXTENSIONS.length).toBe(4);
  });

  it("creates UploadError with status code, code, and message", () => {
    const error = new UploadError(400, "UNSUPPORTED_MEDIA", "Invalid extension");
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("UNSUPPORTED_MEDIA");
    expect(error.message).toBe("Invalid extension");
    expect(error.name).toBe("UploadError");
  });
});

describe("parseSurahHint", () => {
  it("returns null for empty string", () => {
    expect(parseSurahHint("")).toBeNull();
  });

  it("parses valid surah numbers 1 and 114", () => {
    expect(parseSurahHint("1")).toBe(1);
    expect(parseSurahHint("114")).toBe(114);
  });

  it("rejects out-of-range, non-integer, and padded values", () => {
    for (const invalid of ["0", "115", "5.5", "abc", " 7"]) {
      expect(() => parseSurahHint(invalid)).toThrow(UploadError);
    }
  });
});
