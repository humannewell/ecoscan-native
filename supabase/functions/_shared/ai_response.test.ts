/// <reference lib="deno.ns" />
import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { parseAIResponse } from "./ai_response.ts";

Deno.test("parses clean AI JSON", () => {
  const r = parseAIResponse('{"item":"Aluminum Can","category":"metal"}');
  assertEquals(r.item, "Aluminum Can");
  assertEquals(r.category, "metal");
});

Deno.test("parses JSON embedded in chatty model text", () => {
  const r = parseAIResponse(
    'Sure! Here is the classification:\n{"item":"Misc Paper","category":"paper"} hope that helps',
  );
  assertEquals(r.item, "Misc Paper");
  assertEquals(r.category, "paper");
});

Deno.test("invalid category degrades to other", () => {
  assertEquals(parseAIResponse('{"item":"X","category":"recycle-ish"}').category, "other");
});

Deno.test("missing fields get defaults", () => {
  const r = parseAIResponse('{"category":"glass"}');
  assertEquals(r.item, "Unknown Item");
  assertEquals(r.category, "glass");
  assertEquals(parseAIResponse('{"item":"Y"}').category, "other");
});

Deno.test("throws when no JSON present", () => {
  assertThrows(() => parseAIResponse("I see no object here."), Error, "no JSON");
});

Deno.test("throws on malformed JSON", () => {
  assertThrows(() => parseAIResponse('{"item": broken}'), Error, "bad JSON");
});
