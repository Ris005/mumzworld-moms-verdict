# TRADEOFFS.md — Architecture Decisions & Honest Tradeoffs

## Why This Problem

I scanned all the examples in the brief and picked **"200 reviews → structured Moms Verdict in EN + AR"** for three reasons:

1. **Highest leverage.** Product pages are Mumzworld's revenue surface. A better verdict = fewer abandoned carts = direct GMV impact. The output is publish-ready copy, not a dashboard only ops sees.

2. **Forces every hard constraint.** It demands: multilingual native-quality output, structured schema with validation, uncertainty handling (what if there are 3 reviews? what if they're spam?), and grounded synthesis (no hallucination). Every requirement in the brief is exercised.

3. **Clear demo moment.** You can paste 20 reviews, hit a button, and see a bilingual verdict card in 5 seconds. Loom-friendly. Self-evident value.

**What I rejected:**
- *Operations dashboard with anomaly detection* — high engineering effort, low "wow" per hour. Impressive at 20 hours, mediocre at 5.
- *Gift finder* — fun UX, but the AI piece (filtering by budget/age) is thin. One prompt with a product list.
- *Catalog deduplication with embeddings* — technically interesting but invisible to end users. Hard to demo in 3 minutes.

---

## Architecture

```
Client (HTML/JS) → Express API → Claude (claude-sonnet-4-20250514) → Zod schema → Response
```

**Why not a framework (Next.js, FastAPI, etc.)?**
Vanilla Express + ES modules. Zero build step. Clone → `npm install` → `npm start` → running in under 60 seconds. Every added layer (TypeScript compilation, bundling) costs setup time and creates "works on my machine" failure modes in a 5-hour assessment.

**Why one API endpoint, not streaming?**
Reviews synthesis takes 8-15 seconds. Streaming adds significant frontend complexity for limited UX gain. Better to show a spinner and a complete verdict than a half-rendered card.

---

## Model Choice

**claude-sonnet-4-20250514** (Claude Sonnet 4)

Considered:
- **claude-haiku-4** — cheaper, faster, but Arabic quality degrades noticeably. Gulf-register Arabic requires more reasoning, not just token prediction.
- **claude-opus-4** — marginally better Arabic, but 5-10x slower and more expensive. The quality delta doesn't justify it for review synthesis.
- **Open models (Llama 3, Qwen) via OpenRouter** — Qwen 2.5 72B has surprisingly good Arabic. Legitimate choice. I chose Claude Sonnet because: (a) native understanding of Gulf context, (b) better instruction-following for the JSON schema, (c) it's Mumzworld's likely stack.

---

## Structured Output Strategy

I chose **prompt-enforced JSON** over function calling for three reasons:

1. **Schema in the system prompt** makes the constraint explicit to the model. The model "sees" every field it must fill.
2. **Zod validation on the server** catches any malformed output before it reaches the client. Errors are explicit, typed, and actionable — not silent empty strings.
3. **No dependency on tool use** — the same pipeline works across any model that follows instructions, including open-weights alternatives.

The tradeoff: occasional markdown fence leakage (`\`\`\`json`) from the model. Handled in `extractJSON()` with a fence-stripping step.

---

## Bilingual Approach

**The wrong way:** Generate English verdict, then translate to Arabic.  
**This system:** Single prompt, both languages generated together, from the same review corpus.

Why it matters: Translation produces MSA (Modern Standard Arabic) that sounds formal and robotic to Gulf moms. When the model generates Arabic directly — especially given Arabic reviews in the input — it naturally reaches for Gulf-register phrasing (عربية الخليج). The system prompt explicitly instructs: *"Arabic output must read as native Gulf Arabic — conversational, warm, not a translation."*

Known limitation: For product categories with thin Arabic review coverage, the model may still produce slightly formal Arabic. Mitigation would be few-shot examples in the system prompt for specific categories.

---

## Uncertainty Handling

Three layers:

1. **Pre-check (fast path):** `checkInsufficientData()` runs before any API call. < 5 reviews → refuse immediately. No latency cost.
2. **Model-level:** System prompt instructs the model to lower `confidence.score` and explain why in `confidence.reason`. It also instructs: *"set insufficient_data=true if you cannot reliably synthesize a verdict."*
3. **Schema-level:** `confidence.score` is typed as `number` between 0 and 1. The UI renders it as a colored progress bar — low confidence is visually obvious.

---

## What I Cut (and Why)

| Cut | Reason | Would Revisit If |
|-----|--------|-----------------|
| Fine-tuning | 5h budget. Fine-tuning for Arabic register takes weeks of data collection. | Had Arabic review corpus + 2 weeks |
| RAG over product catalog | Would let the model cross-reference product specs with review claims. High value. | Had Mumzworld product API access |
| Spam/fake review classifier | Pre-classify reviews with a lighter model before synthesizing | Reviews came with verified flag; extended: add Jaccard similarity |
| Review freshness weighting | Newer reviews should count more | Had review timestamps in the data |
| Streaming response | Better perceived performance | Product decision — adds complexity |
| Category-specific prompts | Strollers vs. formula vs. car seats have very different review vocabulary | Had time and 5+ categories to test |

---

## What I Would Build Next

1. **Category-aware prompts.** A nursing pillow verdict reads differently from a car seat verdict. System prompt templates per category with category-specific themes.

2. **Spam pre-filter.** Jaccard similarity check across review texts. Flag clusters of >70% identical reviews as suspicious before synthesis.

3. **Confidence-gated publishing.** Verdict only auto-publishes to the PDP if `confidence.score > 0.7`. Below that: human QA queue.

4. **Verdict freshness.** Re-generate verdict when review count crosses thresholds (10, 50, 200) or when average rating shifts by >0.3 stars.

5. **Embedding-based theme deduplication.** Current themes are model-generated; with embeddings, similar themes (e.g. "ease of assembly" and "simple setup") can be merged deterministically.

---

## Time Log

| Phase | Time | Notes |
|-------|------|-------|
| Problem selection + scoping | 30min | Ruled out 3 alternatives |
| Schema design (Zod) | 30min | Iterated on confidence metadata shape |
| Prompt engineering | 60min | Arabic quality took most of this |
| Pipeline + server | 45min | Straightforward Express |
| Frontend UI | 75min | Bilingual layout, RTL support |
| Sample data creation | 20min | 20 realistic reviews in EN+AR |
| Eval suite | 60min | 11 test cases, honest write-up |
| README + docs | 30min | |
| **Total** | **~5h 50min** | Went ~50min over on Arabic UI polish and eval write-up |
