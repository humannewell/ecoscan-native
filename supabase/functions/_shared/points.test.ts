/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert@1";
import { pointsFor, impactFor, BASE_POINTS, type Category } from "./points.ts";

const CATEGORIES: Category[] = [
  "plastic",
  "paper",
  "glass",
  "metal",
  "organic",
  "ewaste",
  "hazardous",
  "other",
];

Deno.test("base points match the PWA impact port table", () => {
  // Ported from recycling-app AuthContext.getPointsForMaterial:
  // plastic -> PET Plastic (#1) 25, paper -> Paper 5, glass -> Glass 15,
  // metal -> Aluminum 30, ewaste -> Electronics 25, hazardous -> Batteries 20,
  // organic/other -> fallback 10.
  assertEquals(BASE_POINTS.plastic, 25);
  assertEquals(BASE_POINTS.paper, 5);
  assertEquals(BASE_POINTS.glass, 15);
  assertEquals(BASE_POINTS.metal, 30);
  assertEquals(BASE_POINTS.organic, 10);
  assertEquals(BASE_POINTS.ewaste, 25);
  assertEquals(BASE_POINTS.hazardous, 20);
  assertEquals(BASE_POINTS.other, 10);
});

Deno.test("confidence 1 returns exactly the base points", () => {
  for (const cat of CATEGORIES) {
    assertEquals(pointsFor(cat, 1), BASE_POINTS[cat]);
  }
});

Deno.test("confidence 0 is the manual-picker floor: floor(base*0.5), min 1", () => {
  assertEquals(pointsFor("plastic", 0), 12); // floor(25*0.5)
  assertEquals(pointsFor("paper", 0), 2); // floor(5*0.5)
  assertEquals(pointsFor("other", 0), 5); // floor(10*0.5)
});

Deno.test("confidence scaling stays within [floor(base*0.5), base]", () => {
  for (const cat of CATEGORIES) {
    const base = BASE_POINTS[cat];
    for (const conf of [0, 0.25, 0.5, 0.75, 1]) {
      const pts = pointsFor(cat, conf);
      assertEquals(pts >= Math.floor(base * 0.5), true, `${cat} conf ${conf}`);
      assertEquals(pts <= base, true, `${cat} conf ${conf}`);
    }
  }
  // Known mid-point: plastic at 0.8 -> round(25 * 0.9) = round(22.5) = 23
  assertEquals(pointsFor("plastic", 0.8), 23);
  // glass at 0.5 -> round(15 * 0.75) = 11
  assertEquals(pointsFor("glass", 0.5), 11);
});

Deno.test("impact math on a known item: plastic bottle x3", () => {
  // Ported from recycling-app impact.ts: PET Plastic co2 0.8 kg/item.
  const impact = impactFor("plastic", 3);
  assertEquals(impact.co2Kg, 2.4);
  // Water estimate is a v1 constant (24 L/item), not present in the PWA port.
  assertEquals(impact.waterL, 72);
});

Deno.test("impactFor scales linearly with count and handles zero", () => {
  assertEquals(impactFor("metal", 0), { co2Kg: 0, waterL: 0 });
  assertEquals(impactFor("metal", 2), { co2Kg: 3, waterL: 36 });
});
