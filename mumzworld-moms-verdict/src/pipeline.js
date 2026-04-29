// pipeline.js — Core AI synthesis pipeline for Moms Verdict
// Handles: review batching, bilingual prompt, structured output, schema validation

import { MomsVerdictSchema } from './schema.js';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-4-20250514';

// ─── Prompt Engineering ───────────────────────────────────────────────────────

function buildSystemPrompt() {
  return `You are a bilingual product intelligence analyst for Mumzworld — the largest e-commerce platform for mothers in the Middle East. You serve moms across the GCC (UAE, Saudi Arabia, Kuwait, Qatar, Bahrain, Oman).

Your job: synthesize product reviews into a structured "Moms Verdict" — a trusted, grounded summary that helps moms make confident purchase decisions.

CRITICAL RULES:
1. GROUNDING: Every claim must come from the actual reviews provided. Never invent features, sentiments, or facts not present in the input.
2. UNCERTAINTY: If reviews are insufficient (fewer than 5, or all fake-looking), set insufficient_data=true and explain why. Do NOT fabricate a verdict.
3. ARABIC QUALITY: Arabic output must read as native Gulf Arabic — conversational, warm, not a translation of English. Avoid فصحى where عامية feels natural for moms.
4. NO PADDING: Do not add generic marketing language. Every sentence must earn its place.
5. CONFIDENCE: Be honest. If reviews are split or contradictory, reflect that in the confidence score and in the verdict tone.
6. OUTPUT: Return ONLY valid JSON matching the schema below. No markdown, no explanation, no preamble.

JSON Schema to follow exactly:
{
  "product_id": "string",
  "product_name": "string",
  "headline": { "en": "string", "ar": "string" },
  "summary": { "en": "string (2-3 sentences)", "ar": "string (2-3 sentences, native Arabic)" },
  "rating_summary": {
    "average": number,
    "total_reviews": number,
    "five_star_pct": number,
    "one_star_pct": number,
    "verified_only_average": number | null
  },
  "top_themes": [
    {
      "theme_en": "string",
      "theme_ar": "string",
      "sentiment": "positive|negative|mixed|neutral",
      "mention_count": number,
      "supporting_quotes": ["string"] // max 3, verbatim from reviews
    }
  ],
  "pros": [
    {
      "point": { "en": "string", "ar": "string" },
      "frequency": "rare|occasional|common|very_common",
      "severity_or_delight": number // 1-5
    }
  ],
  "cons": [
    {
      "point": { "en": "string", "ar": "string" },
      "frequency": "rare|occasional|common|very_common",
      "severity_or_delight": number // 1-5, here severity
    }
  ],
  "gcc_context": {
    "climate_mentions": boolean,
    "climate_notes": { "en": "string", "ar": "string" } | null,
    "local_use_cases": ["string"]
  },
  "best_for": { "en": "string", "ar": "string" },
  "not_recommended_for": { "en": "string", "ar": "string" } | null,
  "mom_tip": { "en": "string", "ar": "string" } | null,
  "confidence": {
    "score": number, // 0.0 to 1.0
    "reason": "string",
    "review_count_used": number,
    "languages_detected": ["en", "ar"]
  },
  "insufficient_data": boolean,
  "insufficient_data_reason": string | null,
  "generated_at": "ISO 8601 datetime string"
}`;
}

function buildUserPrompt(product, reviews) {
  // Compute basic stats client-side to help the model ground its numbers
  const totalReviews = reviews.length;
  const avgRating = (reviews.reduce((s, r) => s + r.rating, 0) / totalReviews).toFixed(2);
  const fiveStarPct = Math.round((reviews.filter(r => r.rating === 5).length / totalReviews) * 100);
  const oneStarPct = Math.round((reviews.filter(r => r.rating === 1).length / totalReviews) * 100);
  const verifiedReviews = reviews.filter(r => r.verified);
  const verifiedAvg = verifiedReviews.length > 0
    ? (verifiedReviews.reduce((s, r) => s + r.rating, 0) / verifiedReviews.length).toFixed(2)
    : null;

  const reviewsText = reviews
    .map(r => `[Review #${r.id} | Rating: ${r.rating}/5 | Verified: ${r.verified} | Helpful: ${r.helpful_votes}]\n${r.text}`)
    .join('\n\n');

  return `Product to analyze:
- ID: ${product.id}
- Name: ${product.name}
- Category: ${product.category}
- Price: AED ${product.price_aed}

Pre-computed stats (use these exact numbers in rating_summary):
- total_reviews: ${totalReviews}
- average: ${avgRating}
- five_star_pct: ${fiveStarPct}
- one_star_pct: ${oneStarPct}
- verified_only_average: ${verifiedAvg}

Reviews corpus:
${reviewsText}

Now synthesize the Moms Verdict JSON. Remember: only say what the reviews actually support.`;
}

// ─── API Call ─────────────────────────────────────────────────────────────────

async function callClaude(systemPrompt, userPrompt) {
  const response = await fetch(ANTHROPIC_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Anthropic API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  const rawText = data.content?.[0]?.text;

  if (!rawText) throw new Error('Empty response from model');
  return rawText;
}

// ─── JSON Extraction & Validation ────────────────────────────────────────────

function extractJSON(rawText) {
  // Strip any markdown code fences the model might add despite instructions
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) cleaned = fenceMatch[1].trim();

  try {
    return JSON.parse(cleaned);
  } catch (e) {
    throw new Error(`Model returned invalid JSON: ${e.message}\n\nRaw output (first 500 chars):\n${rawText.slice(0, 500)}`);
  }
}

function validateSchema(parsed) {
  const result = MomsVerdictSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.map(i => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Schema validation failed:\n${issues}`);
  }
  return result.data;
}

// ─── Main Pipeline Entry Point ────────────────────────────────────────────────

export async function generateMomsVerdict(product, reviews) {
  if (!reviews || reviews.length === 0) {
    return {
      product_id: product.id,
      product_name: product.name,
      insufficient_data: true,
      insufficient_data_reason: 'No reviews provided',
      generated_at: new Date().toISOString(),
    };
  }

  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(product, reviews);

  // Step 1: Call the model
  const rawOutput = await callClaude(systemPrompt, userPrompt);

  // Step 2: Extract JSON (handles markdown fences)
  const parsed = extractJSON(rawOutput);

  // Step 3: Inject generated_at if model didn't include it
  if (!parsed.generated_at) {
    parsed.generated_at = new Date().toISOString();
  }

  // Step 4: Validate against Zod schema — failures are explicit errors
  const validated = validateSchema(parsed);

  return { success: true, verdict: validated, raw: rawOutput };
}

// ─── Edge Case Helpers ────────────────────────────────────────────────────────

export function checkInsufficientData(reviews) {
  if (reviews.length < 5) {
    return { insufficient: true, reason: `Only ${reviews.length} reviews — minimum 5 required for a reliable verdict.` };
  }
  const allSameRating = reviews.every(r => r.rating === reviews[0].rating);
  if (allSameRating && reviews.length < 10) {
    return { insufficient: true, reason: 'All reviews have identical ratings — possible spam or low diversity.' };
  }
  return { insufficient: false };
}
