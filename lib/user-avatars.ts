import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";
import { supabase } from "@/lib/supabase";
import {
  AVATAR_SIGNED_URL_TTL_SECONDS,
  AVATAR_TARGET_PX,
  USER_AVATAR_BUCKET,
  USER_AVATAR_TABLE,
  avatarUploadIsWithinLimit,
  privateAvatarPath,
} from "@/lib/user-avatar-paths";

export {
  AVATAR_MAX_BYTES,
  AVATAR_SIGNED_URL_TTL_SECONDS,
  AVATAR_TARGET_PX,
  USER_AVATAR_BUCKET,
  USER_AVATAR_TABLE,
  avatarStoragePrefix,
  avatarUploadIsWithinLimit,
  privateAvatarPath,
} from "@/lib/user-avatar-paths";

/**
 * Private uploaded avatars.
 *
 * Presets stay in the public "Anixen Avatars" bucket via
 * `profiles.avatar_url`. Uploads go to a PRIVATE bucket under the owner's
 * uid, with owner-only storage policies, and the owner's row in
 * `user_avatars` is the only pointer. Rendering uses short-lived signed URLs,
 * so another account can neither load nor reuse someone else's upload.
 */
export type AvatarPickResult =
  | { status: "picked"; uri: string }
  | { status: "canceled" }
  | { status: "denied" }
  | { status: "unsupported" };

/** Opens the system photo picker with a square crop. Never auto-prompts on web. */
export async function pickAvatarImage(): Promise<AvatarPickResult> {
  try {
    if (Platform.OS !== "web") {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return { status: "denied" };
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
      exif: false,
      selectionLimit: 1,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return { status: "canceled" };
    return { status: "picked", uri: result.assets[0].uri };
  } catch {
    return { status: "unsupported" };
  }
}

/** Compresses the picked image to a 512px JPEG and returns its bytes. */
export async function prepareAvatarBytes(sourceUri: string): Promise<{ bytes: ArrayBuffer; size: number }> {
  let uri = sourceUri;
  try {
    const resized = await manipulateAsync(uri, [{ resize: { width: AVATAR_TARGET_PX } }], {
      compress: 0.82,
      format: SaveFormat.JPEG,
    });
    uri = resized.uri;
  } catch {
    // Manipulation is best-effort: the original still has to pass the limit.
  }
  // Native: read the compressed file directly. Web (blob:/data:) FileSystem
  // may not expose size/arrayBuffer, so fall back to fetch there.
  let bytes: ArrayBuffer;
  try {
    const file = new File(uri);
    const size = Number(file.size ?? 0);
    if (!avatarUploadIsWithinLimit(size)) {
      throw new Error("That image is too large. Pick one under 2 MB.");
    }
    bytes = await file.arrayBuffer();
  } catch (error) {
    if (error instanceof Error && /too large/i.test(error.message)) throw error;
    const response = await fetch(uri);
    if (!response.ok) throw new Error("That image could not be read. Pick another photo.");
    bytes = await response.arrayBuffer();
  }
  if (!avatarUploadIsWithinLimit(bytes.byteLength)) {
    throw new Error("That image is too large. Pick one under 2 MB.");
  }
  return { bytes, size: bytes.byteLength };
}

/**
 * Uploads a new private avatar and points `user_avatars` at it. The previous
 * object (if any) is removed only after the new pointer is committed.
 */
export async function uploadUserAvatar(userId: string, sourceUri: string): Promise<string> {
  const { bytes } = await prepareAvatarBytes(sourceUri);
  const path = privateAvatarPath(userId);

  const { data: previous } = await supabase
    .from(USER_AVATAR_TABLE)
    .select("storage_path")
    .eq("user_id", userId)
    .maybeSingle();

  const upload = await supabase.storage.from(USER_AVATAR_BUCKET).upload(path, bytes, {
    contentType: "image/jpeg",
    cacheControl: "3600",
    upsert: false,
  });
  if (upload.error) {
    throw new Error(upload.error.message || "The avatar could not be uploaded.");
  }

  const { error } = await supabase.from(USER_AVATAR_TABLE).upsert(
    { user_id: userId, storage_path: path, updated_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  if (error) {
    // No dangling object if the pointer could not be committed.
    await supabase.storage.from(USER_AVATAR_BUCKET).remove([path]).catch(() => {});
    throw new Error(error.message || "The avatar could not be saved.");
  }

  const oldPath = String(previous?.storage_path ?? "");
  if (oldPath && oldPath !== path) {
    await supabase.storage.from(USER_AVATAR_BUCKET).remove([oldPath]).catch(() => {});
  }
  return path;
}

/** Owner-only signed URL for the current upload, or null when none exists. */
export async function resolveUserAvatarUrl(userId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from(USER_AVATAR_TABLE)
      .select("storage_path")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data?.storage_path) return null;
    const signed = await supabase.storage
      .from(USER_AVATAR_BUCKET)
      .createSignedUrl(String(data.storage_path), AVATAR_SIGNED_URL_TTL_SECONDS);
    return signed.data?.signedUrl ?? null;
  } catch {
    // A missing table/bucket (older project) must not break profile loading.
    return null;
  }
}

/** Deletes the uploaded avatar and its object; presets remain untouched. */
export async function clearUserAvatar(userId: string): Promise<void> {
  const { data } = await supabase
    .from(USER_AVATAR_TABLE)
    .select("storage_path")
    .eq("user_id", userId)
    .maybeSingle();
  const path = String(data?.storage_path ?? "");
  await supabase.from(USER_AVATAR_TABLE).delete().eq("user_id", userId);
  if (path) await supabase.storage.from(USER_AVATAR_BUCKET).remove([path]).catch(() => {});
}
