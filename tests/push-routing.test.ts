import { describe, expect, it } from "vitest";
import { episodeFromMessage, notificationRowTarget, parsePushTarget, pushTargetRoute } from "../lib/push-routing";

describe("notification deep-link precision", () => {
  it("routes episode pushes straight to the player", () => {
    const target = parsePushTarget({ type: "new_episode", animeId: 21, episode: 7, notificationId: "n-1" });
    expect(target).toEqual({ animeId: 21, episode: 7, notificationId: "n-1" });
    expect(pushTargetRoute(target!)).toEqual({ pathname: "/watch/[id]", params: { id: "21", episode: "7" } });
  });

  it("recovers the episode from legacy message-only pushes", () => {
    expect(episodeFromMessage("Episode 12 of Frieren is now available")).toBe(12);
    expect(parsePushTarget({ animeId: "21" }, "Episode 12 of Frieren is now available")).toMatchObject({ animeId: 21, episode: 12 });
  });

  it("falls back to the anime page when no episode is known", () => {
    expect(pushTargetRoute({ animeId: 21, episode: null, notificationId: null })).toEqual({ pathname: "/anime/[id]", params: { id: "21" } });
  });

  it("normalizes inbox rows", () => {
    expect(notificationRowTarget({ id: "row-9", anime_id: 21, episode: 3, message: "Episode 3 of X is now available" })).toEqual({ animeId: 21, episode: 3, notificationId: "row-9" });
    expect(notificationRowTarget({ id: "row-10", anime_id: 21, message: "Episode 4 of X is now available" })).toMatchObject({ episode: 4 });
    expect(notificationRowTarget({ message: "Account update" })).toBeNull();
  });
});
