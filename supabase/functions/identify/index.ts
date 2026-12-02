/// <reference lib="deno.ns" />
// POST /functions/v1/identify   (Authorization: Bearer <user JWT>)
// body: { imageBase64: string }
//   -> 200 { item, category, bin, tip, points, provider }
//   -> 401 unauth | 400 no image | 429 rate_limited | 502 nyckel
//      unavailable (max RATE_LIMIT_PER_WINDOW scans per
//      RATE_WINDOW_SECONDS; count-query errors fail open)
//
// No DB writes here: the client inserts `recycling_entries` itself and the
// feed trigger (migration 009) writes the activity row.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { CATALOG, nyckelCategory, nyckelItem } from "../_shared/catalog.ts";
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
  provider: "nyckel" | "cf-workers-ai";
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

  // 4. Classify: Nyckel's free recycling-identifier prefab first (purpose-
  //    built labels, ~500 invokes/month); on failure fall back to CF
  //    Workers AI llama-3.2-vision (10k neurons/day on our account, prompt-
  //    constrained to the eight categories). (The HF path died with
  //    api-inference.huggingface.co — domain retired and trash models
  //    unsupported on the 2026 router.)
  let identified: ProviderResult;
  try {
    identified = await identifyWithNyckel(base64);
  } catch (nyckelErr) {
    console.error("nyckel identify failed, falling back to workers-ai:", nyckelErr);
    try {
      identified = await identifyWithWorkersAI(base64);
    } catch (aiErr) {
      console.error("workers-ai fallback failed:", aiErr);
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

// Nyckel OAuth client-credentials -> short-lived access token (3600s).
// Credentials come from the function's secrets: NYCKEL_CLIENT_ID /
// NYCKEL_CLIENT_SECRET (created in the Nyckel dashboard).
let nyckelToken: { value: string; expiresAt: number } | null = null;

async function getNyckelToken(): Promise<string> {
  if (nyckelToken && Date.now() < nyckelToken.expiresAt - 60_000) {
    return nyckelToken.value;
  }
  const clientId = Deno.env.get("NYCKEL_CLIENT_ID");
  const clientSecret = Deno.env.get("NYCKEL_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    throw new Error("NYCKEL_CLIENT_ID / NYCKEL_CLIENT_SECRET not configured");
  }
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret,
  });
  const res = await fetch("https://www.nyckel.com/connect/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) {
    throw new Error(`Nyckel token error: ${res.status}`);
  }
  const data = await res.json();
  nyckelToken = {
    value: String(data.access_token),
    expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000,
  };
  return nyckelToken.value;
}

async function identifyWithNyckel(base64: string): Promise<ProviderResult> {
  const token = await getNyckelToken();
  const response = await fetch(
    "https://www.nyckel.com/v1/functions/recycling-identifier/invoke",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ data: `data:image/jpeg;base64,${base64}` }),
    },
  );
  if (!response.ok) {
    throw new Error(`Nyckel API error: ${response.status}`);
  }

  const data = await response.json();
  const label = String(data?.labelName ?? "");
  const confidence = Math.min(
    1,
    Math.max(0, Number(data?.confidence ?? 0.5)),
  );
  return {
    item: nyckelItem(label),
    category: nyckelCategory(label),
    confidence,
    provider: "nyckel",
  };
}

// CF Workers AI fallback: llama-3.2-11b-vision prompt-classify, JSON output
// constrained to the eight catalog categories. Confidence is pinned (LLMs
// give no calibrated score); 10k neurons/day free on our account.
const CF_AI_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
const CF_AI_CONFIDENCE = 0.8;

const AI_CATEGORY_PROMPT = `Look at the item in this photo. Classify it into exactly one recycling category and name the item. Answer ONLY with JSON: {"item": "<name>", "category": "<plastic|paper|glass|metal|organic|ewaste|hazardous|other>"}. If the image shows no object, use {"item": "Unknown", "category": "other"}.`;

async function identifyWithWorkersAI(base64: string): Promise<ProviderResult> {
  const token = Deno.env.get("CF_AI_API_TOKEN");
  const accountId = Deno.env.get("CF_AI_ACCOUNT_ID");
  if (!token || !accountId) {
    throw new Error("CF_AI_API_TOKEN / CF_AI_ACCOUNT_ID not configured");
  }
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${CF_AI_MODEL}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages: [{
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64}` } },
            { type: "text", text: AI_CATEGORY_PROMPT },
          ],
        }],
        max_tokens: 100,
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`Workers AI error: ${response.status}`);
  }
  const data = await response.json();
  const text = String(data?.result?.response ?? "");
  const parsed = parseAIResponse(text);
  return {
    item: parsed.item,
    category: parsed.category,
    confidence: CF_AI_CONFIDENCE,
    provider: "cf-workers-ai",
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
