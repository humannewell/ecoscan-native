// Shared points + impact math for edge functions.
//
// Ported from the recycling-app PWA:
// - base points: src/contexts/AuthContext.tsx getPointsForMaterial
//   (plastic -> PET Plastic (#1) 25, metal -> Aluminum 30, ewaste ->
//   Electronics 25, hazardous -> Batteries 20, paper -> Paper 5, glass ->
//   Glass 15, unknown -> 10). The PWA's Cardboard (20) and PET/PP variants
//   collapse into their category here.
// - CO2 per item: src/lib/impact.ts impactByMaterial, same collapse.
// - waterL has no PWA precedent; v1 estimates, documented constants.

export type Category =
  | "plastic"
  | "paper"
  | "glass"
  | "metal"
  | "organic"
  | "ewaste"
  | "hazardous"
  | "other";

export const BASE_POINTS: Record<Category, number> = {
  plastic: 25,
  paper: 5,
  glass: 15,
  metal: 30,
  organic: 10,
  ewaste: 25,
  hazardous: 20,
  other: 10,
};

const CO2_KG_PER_ITEM: Record<Category, number> = {
  plastic: 0.8, // PET Plastic (#1)
  paper: 0.4, // Paper
  glass: 0.3,
  metal: 1.5, // Aluminum
  organic: 0.5, // PWA fallback
  ewaste: 2.0, // Electronics
  hazardous: 1.8, // Batteries
  other: 0.5, // PWA fallback
};

const WATER_L_PER_ITEM: Record<Category, number> = {
  plastic: 24,
  paper: 12,
  glass: 6,
  metal: 18,
  organic: 4,
  ewaste: 30,
  hazardous: 10,
  other: 8,
};

/**
 * Points for one identified item. Confidence is 0..1 from the provider
 * (0 = manual picker fallback). Scaled: round(base * (0.5 + 0.5 * conf));
 * at confidence 0 the manual-picker floor applies: floor(base * 0.5), min 1.
 */
export function pointsFor(cat: Category, confidence: number): number {
  const base = BASE_POINTS[cat];
  const clamped = Math.min(1, Math.max(0, confidence));
  if (clamped === 0) {
    return Math.max(1, Math.floor(base * 0.5));
  }
  const scaled = Math.round(base * (0.5 + 0.5 * clamped));
  return Math.max(1, Math.min(base, scaled));
}

/** Environmental impact for `count` items of a category. */
export function impactFor(
  cat: Category,
  count: number,
): { co2Kg: number; waterL: number } {
  return {
    co2Kg: round2(CO2_KG_PER_ITEM[cat] * count),
    waterL: Math.round(WATER_L_PER_ITEM[cat] * count),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
