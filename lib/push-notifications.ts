/**
 * Push notifications via Expo's free push service (FCM on Android, APNs on iOS).
 * No self-hosting: Expo hosts the relay. Device tokens are stored in Supabase
 * push_tokens so the backend can push to users even when the app is closed.
 *
 * Sign-out removes ONLY this device's token. Deleting every row for the user
 * (the old behavior) silently killed push delivery on their other devices.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { supabase } from "@/lib/supabase";
import { APP_CONFIG } from "@/lib/app-config";

const PUSH_TOKEN_STORAGE_KEY = "aniraku.expo-push-token";
export const DEFAULT_NOTIFICATION_CHANNEL = "default";

/** Android needs the channel to exist before the first push arrives. */
export async function ensureNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    await Notifications.setNotificationChannelAsync(DEFAULT_NOTIFICATION_CHANNEL, {
      name: "Aniraku alerts",
      description: "New episodes, replies, and maintenance notices",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 220, 120, 220],
      lightColor: "#FF4D4D",
      sound: "default",
      showBadge: true,
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  } catch {
    // A missing channel only degrades presentation, never registration.
  }
}

export type NotificationPermission = "granted" | "denied" | "undetermined";

export async function notificationPermissionStatus(): Promise<NotificationPermission> {
  if (Platform.OS === "web") return "undetermined";
  const { status } = await Notifications.getPermissionsAsync();
  return status as NotificationPermission;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const existing = await notificationPermissionStatus();
  if (existing === "granted") return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

export async function readStoredPushToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Register this device's Expo push token for the given user.
 * Idempotent: re-registration upserts on token conflict and refreshes
 * `last_seen_at`, so multi-device accounts stay addressable.
 */
export async function registerPushToken(userId: string): Promise<string | null> {
  if (Platform.OS === "web") return null;
  try {
    await ensureNotificationChannel();
    const granted = await requestNotificationPermission();
    if (!granted) return null;

    const token = await Notifications.getExpoPushTokenAsync({
      projectId: APP_CONFIG.easProjectId,
    });
    const tokenData = token.data;
    if (!tokenData) return null;

    const { error } = await supabase
      .from("push_tokens")
      .upsert(
        {
          user_id: userId,
          token: tokenData,
          platform: Platform.OS,
          last_seen_at: new Date().toISOString(),
          app_version: String(Constants.expoConfig?.version ?? ""),
        },
        { onConflict: "token" },
      );

    if (error) {
      console.error("[push-notifications] token upsert failed:", error.message);
      return null;
    }

    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, tokenData).catch(() => {});
    return tokenData;
  } catch (error) {
    console.error("[push-notifications] registration failed:", error);
    return null;
  }
}

/**
 * Remove this device's push token for the user. Other signed-in devices keep
 * their own rows. If the local token was never persisted (upgrade from an
 * older build), resolve the current Expo token without prompting and remove
 * only that one.
 */
export async function unregisterPushTokens(userId: string): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    let token = await readStoredPushToken();
    if (!token) {
      try {
        const current = await Notifications.getExpoPushTokenAsync({ projectId: APP_CONFIG.easProjectId });
        token = current.data ?? null;
      } catch {
        token = null;
      }
    }
    if (token) {
      await supabase.from("push_tokens").delete().eq("user_id", userId).eq("token", token);
    }
  } catch {
    // best effort
  } finally {
    await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY).catch(() => {});
  }
}
