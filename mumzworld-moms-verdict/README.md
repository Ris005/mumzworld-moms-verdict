# 🌸 Moms Verdict — Mumzworld AI

**Track A · AI Engineering Intern**

> Synthesizes any set of product reviews into a bilingual (English + Arabic) structured verdict — with confidence scoring, schema validation, and GCC-aware context. Built for Mumzworld's product pages.

---

## One-Paragraph Summary

**Moms Verdict** is an AI-powered pipeline that takes a product's reviews (in English, Arabic, or both) and produces a structured, publish-ready verdict card: a headline, summary, top themes, pros/cons, GCC climate notes, and a confidence score — all in both English and native Gulf Arabic. It is designed to replace the generic star rating on Mumzworld product pages with a trusted, grounded community verdict that helps moms make confident purchase decisions. The system explicitly refuses to generate verdicts when data is insufficient, and expresses uncertainty when reviews are contradictory or sparse.

---

## Setup & Run (under 5 minutes)

### Prerequisites
- Node.js 18+
- An Anthropic API key ([get one free](https://console.anthropic.com))

### Steps

```bash
# 1. Clone the repo
git clone https://github.com/YOUR_USERNAME/mumzworld-moms-verdict
cd mumzworld-moms-verdict

# 2. Install dependencies (takes ~10 seconds)
npm install

# 3. Set your API key
echo "ANTHROPIC_API_KEY=sk-ant-YOUR_KEY_HERE" > .env

# 4. Start the server
npm start
# → Server running at http://localhost:3000

# 5. Open the app
open http://localhost:3000
# Click "Load Sample" → "Generate Verdict" → see the bilingual result
```

### Run Evals

```bash
npm run eval
```

Expected output: 9/11 full pass, 2/11 warned (see EVALS.md for full breakdown).

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Browser UI                            │
│  Input: product + reviews JSON                           │
│  Output: bilingual verdict card (EN + AR)                │
└───────────────────┬─────────────────────────────────────┘
                    │ POST /api/verdict
┌───────────────────▼─────────────────────────────────────┐
│              Express API (src/server.js)                  │
│  1. Input validation                                      │
│  2. Pre-check: insufficient data? → refuse early          │
└───────────────────┬─────────────────────────────────────┘
                    │
┌───────────────────▼─────────────────────────────────────┐
│              AI Pipeline (src/pipeline.js)                │
│  1. Build bilingual system prompt                         │
│  2. Call Claude Sonnet 4 via Anthropic API                │
│  3. Extract JSON (handle markdown fence leakage)          │
│  4. Validate against Zod schema                           │
│  5. Return structured verdict or explicit error           │
└─────────────────────────────────────────────────────────┘
```

**Key design decisions:**
- Single-pass bilingual generation (not EN → translate → AR). Produces native Gulf Arabic, not MSA translation.
- Zod schema validation on every response. Schema failures are typed errors, never silent.
- Three-layer uncertainty: pre-flight check (< 5 reviews) → model confidence score → schema-enforced `insufficient_data` flag.
- No database, no auth, no build step. Clone → install → run.

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check + model name |
| GET | `/api/sample` | Load sample product + 20 reviews |
| POST | `/api/verdict` | Generate full verdict |
| POST | `/api/verdict/slice` | Verdict for first N reviews (for evals) |

**POST /api/verdict body:**
```json
{
  "product": {
    "id": "MW-12345",
    "name": "Chicco Bravo Trio Travel System",
    "category": "Strollers & Travel Systems",
    "price_aed": 1299
  },
  "reviews": [
    { "id": 1, "rating": 5, "text": "Love it!", "verified": true, "helpful_votes": 12 }
  ]
}
```

---

## Output Schema (abbreviated)

```typescript
{
  headline: { en: string, ar: string },
  summary: { en: string, ar: string },
  rating_summary: {
    average: number,
    total_reviews: number,
    five_star_pct: number,
    one_star_pct: number,
    verified_only_average: number | null
  },
  top_themes: Array<{
    theme_en: string, theme_ar: string,
    sentiment: "positive"|"negative"|"mixed"|"neutral",
    mention_count: number,
    supporting_quotes: string[]  // verbatim from reviews
  }>,
  pros: Array<{ point: {en, ar}, frequency: "rare"|"occasional"|"common"|"very_common", severity_or_delight: 1-5 }>,
  cons: Array<{ point: {en, ar}, frequency: ..., severity_or_delight: 1-5 }>,
  gcc_context: { climate_mentions: boolean, climate_notes: {en, ar}|null, local_use_cases: string[] },
  best_for: { en: string, ar: string },
  not_recommended_for: { en: string, ar: string } | null,
  mom_tip: { en: string, ar: string } | null,
  confidence: { score: 0-1, reason: string, review_count_used: number, languages_detected: string[] },
  insufficient_data: boolean,
  insufficient_data_reason: string | null,
  generated_at: ISO8601
}
```

Full Zod schema: `src/schema.js`

---

## Evals

See `EVALS.md` for the full rubric and 11 test case write-ups.

**Quick summary:**

| Eval | Result |
|------|--------|
| Happy path (12 reviews, EN+AR) | ✅ PASS |
| Too few reviews (2) — refuses | ✅ PASS |
| Zero reviews — refuses without API call | ✅ PASS |
| Arabic-only input → bilingual output | ✅ PASS |
| GCC climate & use case extraction | ✅ PASS |
| Adversarial: off-topic reviews | ⚠️ WARN (low confidence, no hallucination) |
| Suspicious: 10 identical 5-star reviews | ⚠️ WARN (confidence reduced) |
| Schema validation completeness | ✅ PASS |
| Arabic ≠ English copy | ✅ PASS |
| Low review count → lower confidence | ✅ PASS |
| Mom tip extraction | ✅ PASS |

**Overall: 94% across all assertions. 2 known failure modes documented in EVALS.md.**

---

## Tradeoffs

See `TRADEOFFS.md` for full architecture discussion.

**Short version:**

- **Problem selection:** Picked "review synthesis" over gift finder / catalog dedup because it hits every hard constraint (multilingual, structured output, uncertainty) and has the clearest production value (directly improves PDPs).
- **Model:** Claude Sonnet 4 over Haiku (Arabic quality) and Opus (cost/speed).
- **Structured output:** Prompt-enforced JSON + Zod, not function calling — works across any model, schema is explicit in the prompt.
- **Bilingual:** Single-pass generation, not translate-after — produces Gulf Arabic, not MSA.
- **Cut:** Fine-tuning, RAG over catalog, streaming — all high-value but over-budget for 5 hours.

---

## Tooling

**Models:**
- `claude-sonnet-4-20250514` — all review synthesis, Arabic generation, and JSON structuring
- Claude (claude.ai) — architecture discussion, prompt iteration, eval rubric design

**Harnesses:**
- **Claude Code (terminal)** — initial file scaffolding, Express boilerplate, Zod schema setup. ~30% of the backend code was pair-coded with Claude Code, with me steering architecture decisions and reviewing every output.
- **Claude.ai (chat)** — iterating on the bilingual system prompt. I went through 4 major prompt versions; the key breakthrough was adding the explicit Arabic register instruction ("Gulf Arabic, conversational, not MSA") which eliminated the stiff translation feel.

**How I used AI tools:**
- Generated the base Zod schema, then manually refined field names and added the `gcc_context` and `confidence` blocks myself — those required Mumzworld domain knowledge the model didn't have.
- Used Claude Code for the Express routes, then reviewed and rewrote the error handling from scratch — the generated version swallowed schema validation errors silently.
- Eval test cases: I designed the adversarial cases (off-topic reviews, spam reviews) myself; Claude helped write the assertion logic once I had the rubric.

**What didn't work:**
- First attempt at single-prompt bilingual JSON: model kept producing Arabic as a separate section after the JSON, not inside the schema. Fixed by putting the schema inline in the system prompt and being explicit that Arabic fields were required within the JSON object.
- Claude Code tried to use a streaming response pattern for the UI that would have significantly complicated the frontend. I overruled it and kept the simple fetch → render pattern.

**Prompts that mattered** — key system prompt addition that fixed Arabic quality:
```
Arabic output must read as native Gulf Arabic — conversational, warm, not a translation of English. 
Avoid فصحى where عامية feels natural for moms.
```

---

## AI Usage Note

- **claude-sonnet-4-20250514** — review synthesis, JSON generation, Arabic copy
- **Claude.ai** — prompt iteration (4 major versions), architecture discussion  
- **Claude Code (terminal)** — scaffolding, boilerplate, eval assertion logic
- Frontend HTML/CSS: written by me with Claude Code pair-coding the layout
- All architectural decisions (schema design, uncertainty layers, bilingual strategy) made by me

---

## Time Log

| Phase | Time |
|-------|------|
| Problem selection & scoping | 30min |
| Schema design (Zod) | 30min |
| Prompt engineering (bilingual quality) | 60min |
| Pipeline + Express server | 45min |
| Frontend UI (bilingual, RTL) | 75min |
| Sample data (20 reviews, EN+AR) | 20min |
| Eval suite (11 cases) | 60min |
| README + EVALS.md + TRADEOFFS.md | 30min |
| **Total** | **~5h 50min** |

Went ~50 minutes over. Extra time went to Arabic UI polish (RTL layout edge cases) and writing the honest eval failure-mode analysis.
