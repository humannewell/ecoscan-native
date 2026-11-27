/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert@1";
import { lookup, nyckelEntry, CATALOG } from "./catalog.ts";

// HF classifier labels (akmalia31/trash-classification-cnn-mobilnetv2),
// same set the PWA apiService.ts mapped.
const HF_LABELS = ["plastic", "cardboard", "metal", "paper", "glass", "trash"];

// Nyckel prefab-recycling-identifier emits a small label set; the PWA treated
// these as recyclable and everything else as general waste.
const NYCKEL_RECYCLABLE_LABELS = ["recyclable", "recycling", "yes", "true"];

Deno.test("every HF label maps to a catalog entry with a valid category", () => {
  for (const label of HF_LABELS) {
    const entry = lookup(label);
    assertEquals(entry.category in CATALOG, true, `label ${label}`);
    assertEquals(typeof entry.bin, "string");
    assertEquals(entry.bin.length > 0, true);
    assertEquals(typeof entry.tip, "string");
    assertEquals(entry.tip.length > 0, true);
  }
  assertEquals(lookup("plastic").category, "plastic");
  assertEquals(lookup("cardboard").category, "paper");
  assertEquals(lookup("metal").category, "metal");
  assertEquals(lookup("paper").category, "paper");
  assertEquals(lookup("glass").category, "glass");
  assertEquals(lookup("trash").category, "other");
});

Deno.test("unknown label falls back to other + generic tip", () => {
  const entry = lookup("some-unseen-label");
  assertEquals(entry.category, "other");
  assertEquals(entry.tip, lookup("trash").tip);
});

Deno.test("nyckel recyclable labels map to plastic, others to other", () => {
  for (const label of NYCKEL_RECYCLABLE_LABELS) {
    assertEquals(nyckelEntry(label).category, "plastic", `label ${label}`);
  }
  assertEquals(nyckelEntry("landfill").category, "other");
  assertEquals(nyckelEntry("landfill").bin, lookup("trash").bin);
});
