import { describe, expect, it } from "vitest";
import {
  AVATAR_MAX_BYTES,
  AVATAR_TARGET_PX,
  USER_AVATAR_BUCKET,
  avatarStoragePrefix,
  avatarUploadIsWithinLimit,
  privateAvatarPath,
} from "../lib/user-avatar-paths";

describe("private user avatar contracts", () => {
  it("scopes every upload path to the owner uid", () => {
    const uid = "11111111-2222-3333-4444-555555555555";
    expect(privateAvatarPath(uid, 1700000000000)).toBe(`${uid}/avatar-1700000000000.jpg`);
    expect(avatarStoragePrefix(uid)).toBe(`${uid}/`);
    expect(() => privateAvatarPath("", 1)).toThrow();
  });

  it("rejects empty, non-finite, and over-limit uploads", () => {
    expect(avatarUploadIsWithinLimit(0)).toBe(false);
    expect(avatarUploadIsWithinLimit(Number.NaN)).toBe(false);
    expect(avatarUploadIsWithinLimit(AVATAR_MAX_BYTES + 1)).toBe(false);
    expect(avatarUploadIsWithinLimit(120 * 1024)).toBe(true);
    expect(AVATAR_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(AVATAR_TARGET_PX).toBe(512);
    expect(USER_AVATAR_BUCKET).toBe("User Avatars");
  });
});
