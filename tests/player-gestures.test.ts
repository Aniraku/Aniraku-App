import { describe, expect, it } from "vitest";
import {
  levelDeltaForSwipe,
  playerGestureZone,
  seekDeltaForDrag,
  seekDeltaLabel,
  seekSpanSeconds,
  seekTargetForDrag,
  snapLevel,
} from "../lib/player-gestures";

describe("player gesture math", () => {
  it("keeps the same 35/30/35 zone map at any stage width", () => {
    expect(playerGestureZone(10, 1000)).toBe("left");
    expect(playerGestureZone(350, 1000)).toBe("center");
    expect(playerGestureZone(650, 1000)).toBe("center");
    expect(playerGestureZone(990, 1000)).toBe("right");
    // A zero/unknown layout width must not put everything in one zone.
    expect(playerGestureZone(0, 0)).toBe("left");
  });

  it("snaps brightness/volume to 5% steps and ignores the activation slop", () => {
    expect(snapLevel(1.3)).toBe(1);
    expect(snapLevel(-0.2)).toBe(0);
    expect(snapLevel(0.547)).toBe(0.55);
    expect(levelDeltaForSwipe(22)).toBe(0);
    expect(levelDeltaForSwipe(342)).toBeCloseTo(-1, 5);
  });

  it("maps horizontal drags to a bounded scrub span", () => {
    expect(seekSpanSeconds(0)).toBe(0);
    expect(seekSpanSeconds(24 * 60)).toBe(180);
    expect(seekSpanSeconds(60)).toBe(30);
    expect(seekDeltaForDrag(500, 1000, 24 * 60)).toBe(90);
    expect(seekTargetForDrag(600, 500, 1000, 1440)).toBe(690);
    expect(seekTargetForDrag(10, -500, 1000, 1440)).toBe(0);
    expect(seekTargetForDrag(1430, 500, 1000, 1440)).toBe(1440);
    expect(seekDeltaLabel(42.4)).toBe("+42s");
    expect(seekDeltaLabel(-9.6)).toBe("-10s");
  });
});
