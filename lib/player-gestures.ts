/**
 * Pure player-gesture math, split out so the zone boundaries and scrub
 * mapping are unit-tested instead of living only inside the PanResponder.
 */

export type PlayerGestureZone = "left" | "center" | "right";

/** Outer 35% on each side owns brightness/volume; the middle owns speed/tap. */
export const PLAYER_EDGE_ZONE = 0.35;

export function playerGestureZone(x: number, width: number, edge = PLAYER_EDGE_ZONE): PlayerGestureZone {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 1;
  const safeX = Number.isFinite(x) ? x : 0;
  if (safeX < safeWidth * edge) return "left";
  if (safeX > safeWidth * (1 - edge)) return "right";
  return "center";
}

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Horizontal swipe level in 5% steps — same feel as the old vertical HUD. */
export function snapLevel(value: number): number {
  return clamp01(Math.round(value * 20) / 20);
}

/** Vertical swipe travel → level delta (negative = up = increase). */
export function levelDeltaForSwipe(dy: number, activationPx = 22, travelPx = 320): number {
  const effective = dy - Math.sign(dy) * activationPx;
  const delta = -effective / travelPx;
  // Normalize -0: Math.sign(0) * activation leaves a negative zero here.
  return delta === 0 ? 0 : delta;
}

/**
 * Horizontal scrub span: the full player width seeks this many seconds.
 * Bounded so short episodes are not twitchy and long movies stay useful.
 */
export function seekSpanSeconds(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(180, Math.max(30, duration * 0.15));
}

export function seekDeltaForDrag(dx: number, width: number, duration: number): number {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 1;
  const span = seekSpanSeconds(duration);
  if (!span || !Number.isFinite(dx)) return 0;
  return (dx / safeWidth) * span;
}

export function seekTargetForDrag(startSeconds: number, dx: number, width: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  const start = Number.isFinite(startSeconds) ? startSeconds : 0;
  const target = start + seekDeltaForDrag(dx, width, duration);
  return Math.max(0, Math.min(duration, Math.round(target)));
}

/** Short signed label for the scrub HUD ("+42s" / "-15s"). */
export function seekDeltaLabel(deltaSeconds: number): string {
  if (!Number.isFinite(deltaSeconds) || Math.abs(deltaSeconds) < 1) return "±0s";
  const rounded = Math.round(Math.abs(deltaSeconds));
  return `${deltaSeconds > 0 ? "+" : "-"}${rounded}s`;
}
