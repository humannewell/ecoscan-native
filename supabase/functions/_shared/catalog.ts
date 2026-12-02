// Classifier label -> recycling guidance catalog.
// Label sets ported from the recycling-app PWA src/services/apiService.ts:
// - Nyckel recycling-identifier (OAuth client-credentials; free tier
//   ~500 invokes/month). The HF path (akmalia31 trash CNN via
//   api-inference.huggingface.co) was retired by HF in 2026 — domain dead
//   and trash models unsupported on the router; provider removed.
// Unknown labels degrade to `other` + the generic-waste tip.

import type { Category } from "./points.ts";

export interface CatalogEntry {
  category: Category;
  bin: string;
  tip: string;
  item: string;
}

const GENERIC_TIP = "This item is not recyclable. Please dispose in general waste.";

export const CATALOG: Record<Category, CatalogEntry> = {
  plastic: {
    category: "plastic",
    bin: "Recycling",
    tip: "Rinse clean, remove cap, and place in recycling bin.",
    item: "Plastic Bottle",
  },
  paper: {
    category: "paper",
    bin: "Recycling",
    tip: "Keep dry and place in recycling bin. Flatten cardboard boxes.",
    item: "Paper Product",
  },
  glass: {
    category: "glass",
    bin: "Recycling",
    tip: "Remove lid, rinse clean. Glass can be recycled infinitely!",
    item: "Glass Bottle",
  },
  metal: {
    category: "metal",
    bin: "Recycling",
    tip: "Rinse clean and crush to save space. Highly recyclable!",
    item: "Aluminum Can",
  },
  organic: {
    category: "organic",
    bin: "Compost",
    tip: "Food scraps and yard waste go in the compost bin.",
    item: "Organic Waste",
  },
  ewaste: {
    category: "ewaste",
    bin: "E-Waste Drop-off",
    tip: "Never bin electronics — take them to an e-waste collection point.",
    item: "Electronic Device",
  },
  hazardous: {
    category: "hazardous",
    bin: "Hazardous Drop-off",
    tip: "Batteries and chemicals need a hazardous-waste collection point.",
    item: "Hazardous Item",
  },
  other: {
    category: "other",
    bin: "General Waste",
    tip: GENERIC_TIP,
    item: "Unknown Item",
  },
};

// Nyckel recycling-identifier labels look like
// "Paper (Recyclable) - 2 - Misc Paper" or "Trash - Non-recyclable". Map by
// the leading material word; the item name is the trailing descriptor.

const NYCKEL_LEAD_WORDS: Record<string, Category> = {
  plastic: "plastic",
  paper: "paper",
  cardboard: "paper",
  glass: "glass",
  metal: "metal",
  aluminum: "metal",
  steel: "metal",
  can: "metal",
  compost: "organic",
  organic: "organic",
  food: "organic",
  yard: "organic",
  "e-waste": "ewaste",
  ewaste: "ewaste",
  electronic: "ewaste",
  electronics: "ewaste",
  battery: "hazardous",
  batteries: "hazardous",
  hazardous: "hazardous",
  chemical: "hazardous",
  trash: "other",
  landfill: "other",
  waste: "other",
};

/** Map a Nyckel recycling-identifier label to a category (leading word). */
export function nyckelCategory(label: string): Category {
  const first = (label || "").toLowerCase().trim().split(/\s+/, 1)[0];
  return NYCKEL_LEAD_WORDS[first] ?? "other";
}

/** Human item name from a Nyckel label: the trailing " - descriptor". */
export function nyckelItem(label: string): string {
  const clean = (label || "").trim();
  const parts = clean.split(" - ");
  return (parts.length > 1 ? parts[parts.length - 1] : clean) || "Unknown Item";
}
