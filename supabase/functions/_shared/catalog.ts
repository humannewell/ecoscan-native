// Classifier label -> recycling guidance catalog.
// Label sets ported from the recycling-app PWA src/services/apiService.ts:
// - HF model akmalia31/trash-classification-cnn-mobilnetv2
// - Nyckel prefab-recycling-identifier (recyclable vs general waste)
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

const HF_LABELS: Record<string, Category> = {
  plastic: "plastic",
  cardboard: "paper",
  metal: "metal",
  paper: "paper",
  glass: "glass",
  trash: "other",
  // Common TrashNet-style extras the model may emit.
  biological: "organic",
  battery: "hazardous",
  clothes: "other",
  "e-waste": "ewaste",
  electronics: "ewaste",
  shoes: "other",
};

/** Map a Hugging Face classifier label to a catalog entry. */
export function lookup(label: string): CatalogEntry {
  const normalized = (label || "trash").toLowerCase().trim();
  const cat = HF_LABELS[normalized] ?? "other";
  return CATALOG[cat];
}

const NYCKEL_RECYCLABLE_LABELS = new Set([
  "recyclable",
  "recycling",
  "yes",
  "true",
]);

/** Map a Nyckel invoke label to a catalog entry (recyclable -> plastic). */
export function nyckelEntry(label: string): CatalogEntry {
  const normalized = (label || "unknown").toLowerCase().trim();
  if (NYCKEL_RECYCLABLE_LABELS.has(normalized)) {
    return { ...CATALOG.plastic, tip: "Rinse clean and place in recycling bin." };
  }
  return CATALOG.other;
}

export { GENERIC_TIP };
