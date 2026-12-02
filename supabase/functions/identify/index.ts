/// <reference lib="deno.ns" />
// POST /functions/v1/identify   (Authorization: Bearer <user JWT>)
// body: { imageBase64: string }
//   -> 200 { item, category, bin, tip, points, provider }
//   -> 401 unauth | 400 no image | 429 rate_limited | 502 both providers
//      failed (max RATE_LIMIT_PER_WINDOW scans per RATE_WINDOW_SECONDS;
//      count-query errors fail open)
//
// No DB writes here: the client inserts `recycling_entries` itself and the
// feed trigger (migration 009) writes the activity row.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { CATALOG, lookup, nyckelEntry } from "../_shared/catalog.ts";
import { pointsFor, type Category } from "../_shared/points.ts";
import {
  isRateLimited,
  RATE_WINDOW_SECONDS,
} from "../_shared/rate_limit.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface ProviderResult {
  item: string;
  category: Category;
  confidence: number;
  provider: "huggingface" | "nyckel";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  // 1. Auth: require a valid user JWT.
  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "");
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: userData, error: authError } = await supabase.auth.getUser(jwt);
  if (authError || !userData?.user) {
    return json({ error: "unauthorized" }, 401);
  }

  // 2. Throttle: per-user scan rate limit over a sliding window. A count
  //    failure fails open — availability beats throttling.
  const limited = await checkRateLimit(userData.user.id);
  if (limited) {
    return json({ error: "rate_limited" }, 429);
  }

  // 3. Body: require an image.
  let imageBase64: string | undefined;
  try {
    const body = await req.json();
    imageBase64 = body?.imageBase64;
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!imageBase64 || typeof imageBase64 !== "string") {
    return json({ error: "missing_image" }, 400);
  }
  const base64 = stripDataUrl(imageBase64);

  // 4. Classify: HF first, Nyckel as fallback.
  let identified: ProviderResult;
  try {
    identified = await identifyWithHuggingFace(base64);
  } catch {
    try {
      identified = await identifyWithNyckel(base64);
    } catch (nyckelError) {
      console.error("both providers failed:", nyckelError);
      return json({ error: "providers_unavailable" }, 502);
    }
  }

  // 5. Compute points server-side so provider keys and the scoring
  //    formula never reach the client.
  const guidance = CATALOG[identified.category];
  const points = pointsFor(identified.category, identified.confidence);

  return json(
    {
      item: identified.item,
      category: identified.category,
      bin: guidance.bin,
      tip: guidance.tip,
      points,
      provider: identified.provider,
    },
    200,
  );
});

async function checkRateLimit(userId: string): Promise<boolean> {
  const cutoffIso = new Date(
    Date.now() - RATE_WINDOW_SECONDS * 1000,
  ).toISOString();
  const service = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );
  const { count, error } = await service
    .from("activities")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("type", "scan")
    .gte("created_at", cutoffIso);
  if (error) {
    console.error("rate-limit count failed (fail open):", error);
    return false;
  }
  return isRateLimited(count ?? 0);
}

async function identifyWithHuggingFace(base64: string): Promise<ProviderResult> {
  const token = Deno.env.get("HF_API_TOKEN");
  if (!token) throw new Error("HF_API_TOKEN not configured");

  const response = await fetch(
    "https://api-inference.huggingface.co/models/akmalia31/trash-classification-cnn-mobilnetv2",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inputs: base64 }),
    },
  );
  if (!response.ok) {
    throw new Error(`HF API error: ${response.status}`);
  }

  const data = await response.json();
  // HF returns: [ { label, score }, ... ] or a single object.
  const topResult = Array.isArray(data) && data.length > 0 ? data[0] : data;
  const label = String(topResult?.label ?? "trash").toLowerCase();
  const confidence = Math.min(1, Math.max(0, Number(topResult?.score ?? 0)));
  const entry = lookup(label);
  return {
    item: entry.item,
    category: entry.category,
    confidence,
    provider: "huggingface",
  };
}

async function identifyWithNyckel(base64: string): Promise<ProviderResult> {
  const apiKey = Deno.env.get("NYCKEL_API_KEY");
  if (!apiKey) throw new Error("NYCKEL_API_KEY not configured");

  const response = await fetch(
    "https://www.nyckel.com/v1/functions/prefab-recycling-identifier/invoke",
    {
      method: "POST",
      headers: {
        Authorization: `Key ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ data: base64 }),
    },
  );
  if (!response.ok) {
    throw new Error(`Nyckel API error: ${response.status}`);
  }

  const data = await response.json();
  const label = String(data?.label ?? "unknown").toLowerCase();
  const confidence = Math.min(
    1,
    Math.max(0, Number(data?.confidence ?? 0.5)),
  );
  const entry = nyckelEntry(label);
  return {
    item: entry.item,
    category: entry.category,
    confidence,
    provider: "nyckel",
  };
}

function stripDataUrl(image: string): string {
  return image.replace(/^data:image\/\w+;base64,/, "");
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}
