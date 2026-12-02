/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert@1";
import {
  isRateLimited,
  RATE_LIMIT_PER_WINDOW,
  RATE_WINDOW_SECONDS,
} from "./rate_limit.ts";

// The identify function's DB count query (activities in the last window,
// service-role client) can't be unit-tested; only the pure decision is.

Deno.test("default limit is 10 scans over a 60s window", () => {
  assertEquals(RATE_LIMIT_PER_WINDOW, 10);
  assertEquals(RATE_WINDOW_SECONDS, 60);
});

Deno.test("count at the limit is rate limited", () => {
  assertEquals(isRateLimited(10), true);
});

Deno.test("count below the limit passes", () => {
  assertEquals(isRateLimited(0), false);
  assertEquals(isRateLimited(1), false);
  assertEquals(isRateLimited(9), false);
});

Deno.test("count above the limit is rate limited", () => {
  assertEquals(isRateLimited(11), true);
  assertEquals(isRateLimited(100), true);
});

Deno.test("limit override is honored", () => {
  assertEquals(isRateLimited(3, 3), true);
  assertEquals(isRateLimited(2, 3), false);
});
