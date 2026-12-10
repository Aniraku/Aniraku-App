/**
 * Pure avatar-upload contracts (no React Native imports) so vitest can pin
 * the privacy/size rules without booting the native modules.
 */

export const USER_AVATAR_BUCKET = "User Avatars";
export const USER_AVATAR_TABLE = "user_avatars";
/** Hard ceiling accepted by the private bucket; the client compresses lower. */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
/** 512px is plenty for the 62px profile hero and keeps free-tier storage tiny. */
export const AVATAR_TARGET_PX = 512;
/** Signed URLs are bearer tokens — keep them short-lived and cached locally. */
export const AVATAR_SIGNED_URL_TTL_SECONDS = 60 * 60 * 24;

/** Deterministic, user-scoped storage path. */
export function privateAvatarPath(userId: string, now = Date.now()): string {
  const safeUser = String(userId ?? "").trim();
  if (!safeUser) throw new Error("A signed-in account is required to upload an avatar.");
  return `${safeUser}/avatar-${Math.max(0, Math.floor(now))}.jpg`;
}

export function avatarUploadIsWithinLimit(bytes: number): boolean {
  return Number.isFinite(bytes) && bytes > 0 && bytes <= AVATAR_MAX_BYTES;
}

export function avatarStoragePrefix(userId: string): string {
  return `${String(userId ?? "").trim()}/`;
}
