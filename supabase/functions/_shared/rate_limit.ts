// Per-user throttle constants + decision for edge functions.
//
// Pure logic only: the DB count query lives in the calling function so it
// stays untestable here and the decision stays unit-testable.

/** Max scans allowed per user per window. */
export const RATE_LIMIT_PER_WINDOW = 10;

/** Throttle window in seconds. */
export const RATE_WINDOW_SECONDS = 60;

/** True when `count` scans in the window hits or exceeds the limit. */
export function isRateLimited(
  count: number,
  limit: number = RATE_LIMIT_PER_WINDOW,
): boolean {
  return count >= limit;
}
