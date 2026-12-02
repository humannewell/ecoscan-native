/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert@1";
import { nyckelCategory, nyckelItem, CATALOG } from "./catalog.ts";

// Nyckel recycling-identifier emits "Material (note) - N - descriptor"
// labels; the mapper classifies by the leading material word.
const NYCKEL_SAMPLES: [string, string][] = [
  ["Paper (Recyclable) - 2 - Misc Paper", "paper"],
  ["Plastic (Recyclable) - 1 - PET Bottle", "plastic"],
  ["Metal (Recyclable) - Aluminum Can", "metal"],
  ["Glass (Recyclable) - Bottle", "glass"],
  ["Cardboard (Recyclable) - Box", "paper"],
  ["Compost - Food Scraps", "organic"],
  ["E-Waste - Batteries", "ewaste"],
  ["E-Waste - Old Phone", "ewaste"],
  ["Hazardous - Chemical Container", "hazardous"],
  ["Trash - Non-recyclable", "other"],
  ["Landfill - Unsortable", "other"],
  ["something-unheard-of", "other"],
  ["", "other"],
];

Deno.test("nyckel labels map to the right category by leading word", () => {
  for (const [label, expected] of NYCKEL_SAMPLES) {
    assertEquals(nyckelCategory(label), expected, `label ${label}`);
  }
});

Deno.test("nyckel item name is the trailing descriptor", () => {
  assertEquals(nyckelItem("Paper (Recyclable) - 2 - Misc Paper"), "Misc Paper");
  assertEquals(nyckelItem("Trash - Non-recyclable"), "Non-recyclable");
  assertEquals(nyckelItem("Unsorted Item"), "Unsorted Item");
  assertEquals(nyckelItem(""), "Unknown Item");
});

Deno.test("every nyckel category resolves to a catalog entry with guidance", () => {
  for (const [label] of NYCKEL_SAMPLES) {
    const entry = CATALOG[nyckelCategory(label)];
    assertEquals(typeof entry.bin, "string");
    assertEquals(entry.bin.length > 0, true);
    assertEquals(typeof entry.tip, "string");
    assertEquals(entry.tip.length > 0, true);
  }
});
