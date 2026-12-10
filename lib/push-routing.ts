/**
 * Push/notification deep-link parsing (pure — unit-tested).
 *
 * Episode precision is the contract: a "new episode" push must land on the
 * exact episode, not the anime page. Older rows/pushes only carry a message,
 * so the episode is recovered from "Episode N of …" as a fallback.
 */

export type PushTarget = {
  animeId: number;
  episode: number | null;
  notificationId: string | null;
};

function positiveInt(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/** "Episode 12 of Frieren is now available" → 12. */
export function episodeFromMessage(message: unknown): number | null {
  const text = String(message ?? "");
  const match = text.match(/\bEpisode\s+(\d{1,5})\b/i);
  return match ? positiveInt(match[1]) : null;
}

export function parsePushTarget(data: unknown, message?: unknown): PushTarget | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  const animeId = positiveInt(record.animeId ?? record.anime_id);
  if (!animeId) return null;
  const episode = positiveInt(record.episode ?? record.episodeNumber ?? record.ep) ?? episodeFromMessage(message);
  const rawNotificationId = record.notificationId ?? record.notification_id ?? record.notificationRowId;
  const notificationId = rawNotificationId == null ? null : String(rawNotificationId);
  return { animeId, episode, notificationId };
}

/**
 * The expo-router navigation target for a notification. Episodes go straight
 * to the player; anime-only notifications keep the detail page.
 */
export function pushTargetRoute(target: PushTarget): { pathname: "/watch/[id]" | "/anime/[id]"; params: { id: string; episode?: string } } {
  if (target.episode) {
    return {
      pathname: "/watch/[id]",
      params: { id: String(target.animeId), episode: String(target.episode) },
    };
  }
  return { pathname: "/anime/[id]", params: { id: String(target.animeId) } };
}

/** Inbox rows use snake_case columns; this normalizes them to a push target. */
export function notificationRowTarget(row: unknown): PushTarget | null {
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  const animeId = positiveInt(record.anime_id ?? record.animeId);
  if (!animeId) return null;
  return {
    animeId,
    episode: positiveInt(record.episode) ?? episodeFromMessage(record.message),
    notificationId: record.id == null ? null : String(record.id),
  };
}
