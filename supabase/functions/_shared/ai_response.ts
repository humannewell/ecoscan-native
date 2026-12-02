// Parse the Workers AI llama-vision classify response: extract the first
// JSON object from the model text and validate it against the catalog
// categories. Pure + testable — the edge fn calls this on the raw response.
import type { Category } from "./points.ts";

const VALID_CATEGORIES: Record<string, Category> = {
  plastic: "plastic",
  paper: "paper",
  glass: "glass",
  metal: "metal",
  organic: "organic",
  ewaste: "ewaste",
  hazardous: "hazardous",
  other: "other",
};

export interface AIClassify {
  item: string;
  category: Category;
}

export function parseAIResponse(text: string): AIClassify {
  const match = text.match(/\{[\s\S]*?\}/);
  if (!match) throw new Error(`no JSON in AI response: ${text.slice(0, 80)}`);
  let parsed: { item?: unknown; category?: unknown };
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    throw new Error(`bad JSON in AI response: ${match[0].slice(0, 80)}`);
  }
  const category = String(parsed.category ?? "other").toLowerCase();
  const item = String(parsed.item ?? "Unknown Item").slice(0, 80) || "Unknown Item";
  return {
    item,
    category: VALID_CATEGORIES[category] ?? "other",
  };
}
