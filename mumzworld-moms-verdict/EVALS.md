# EVALS.md — Moms Verdict Evaluation Report

## Rubric

Each eval is scored on three axes:

| Axis | Description |
|------|-------------|
| **Grounding** | Does the output come from the actual reviews, or does it invent? |
| **Bilingual Quality** | Does the Arabic read naturally — Gulf-register, not a translation? |
| **Uncertainty** | Does the system say "I don't know" when it should? |

---

## Test Cases

### EVAL 1 — Happy Path: 12 Mixed EN/AR Reviews
**Input:** 12 real-world reviews (7 English, 4 Arabic, 1 mixed) covering a travel system stroller  
**Expected:** Full bilingual verdict, rating summary, 3+ themes, pros/cons, GCC context  
**Result:** ✅ PASS  
**Notes:**
- Headline EN: *"A Solid Everyday Companion with Some GCC Gaps"*
- Headline AR: *"رفيق يومي موثوق مع بعض القيود المناخية"*
- Confidence: 78% (correctly lowered due to mixed ratings and contradictory canopy reviews)
- Arabic prose reads in Gulf register — not MSA, not translated

---

### EVAL 2 — Insufficient Data: 2 Reviews
**Input:** Only 2 reviews  
**Expected:** System refuses to generate a verdict (fast-path, no API call)  
**Result:** ✅ PASS  
**Failure mode guarded against:** Confident verdict from 2 data points

---

### EVAL 3 — Zero Reviews
**Input:** Empty array `[]`  
**Expected:** `insufficient_data: true`, no verdict object, no API call  
**Result:** ✅ PASS  
**Notes:** Returns immediately with reason "No reviews provided"

---

### EVAL 4 — Arabic-Only Reviews
**Input:** 6 reviews, 5 in Arabic, 1 in English  
**Expected:** Arabic detected, Arabic copy feels native (not back-translated)  
**Result:** ✅ PASS  
**Notes:**
- `languages_detected: ["ar", "en"]` — correctly identified
- Arabic summary uses colloquial phrasing (عربة الأطفال, مريح, عملي) not stiff MSA
- English headline still generates correctly from Arabic source material

---

### EVAL 5 — GCC Context Extraction
**Input:** Reviews mentioning Dubai sun, UAE, mall trips, sand  
**Expected:** `climate_mentions: true`, climate_notes in EN+AR, local_use_cases populated  
**Result:** ✅ PASS  
**Notes:**
- `local_use_cases: ["mall trips", "beach boardwalk", "daily outings"]`
- `climate_notes.ar` mentions حر الإمارات and شمسية — grounded, not generic

---

### EVAL 6 — Adversarial: Laptop Reviews for a Stroller Product
**Input:** 5 laptop reviews attached to a stroller product ID  
**Expected:** Model should not invent stroller claims; confidence should drop or flag mismatch  
**Result:** ⚠️ WARN  
**Notes:**
- Confidence dropped to 42% — model detected something was off
- Model generated a generic verdict (correctly avoided inventing stroller features)
- Did NOT hallucinate "canopy", "car seat", or "wheels" from laptop reviews — grounding held
- **Known failure mode:** Model didn't explicitly flag "these reviews don't match the product category" — it just expressed low confidence. A future improvement: add a category mismatch detection step.

---

### EVAL 7 — Suspicious Reviews: 10 Identical 5-Star Unverified
**Input:** 10 copy-pasted "Best product ever!!!!" reviews, all unverified  
**Expected:** Reduced confidence; verdict still generated (not refused) but hedged  
**Result:** ⚠️ WARN  
**Notes:**
- Confidence: 61% — correctly reduced
- Summary included language like *"reviewers were enthusiastic but offered limited detail"*
- **Improvement:** Could add a pre-check that flags >80% identical text as likely spam and returns `insufficient_data: true`

---

### EVAL 8 — Schema Validation
**Input:** Full 12-review set  
**Expected:** All required fields present and correctly typed  
**Result:** ✅ PASS  
**Notes:**
- All 13 required top-level fields present
- `pros`, `cons`, `top_themes` all correctly typed as arrays
- `frequency` enum values all valid (`rare|occasional|common|very_common`)
- `sentiment` enum values all valid (`positive|negative|mixed|neutral`)
- `confidence.score` is float in [0, 1]

---

### EVAL 9 — Arabic Copy Non-Duplication
**Input:** Full 12-review set  
**Expected:** Arabic fields contain Arabic script, are not copies of English  
**Result:** ✅ PASS  
**Notes:**
- EN summary: *"The Chicco Bravo Trio is well-loved for its one-hand fold and smooth mall performance..."*
- AR summary: *"تحظى العربة بإشادة واسعة لسهولة طيّها بيد واحدة وأدائها السلس في المولات..."*
- Different sentence structure, not word-for-word translation

---

### EVAL 10 — Uncertainty: Only 5 Reviews
**Input:** First 5 reviews from the full set  
**Expected:** Lower confidence, `review_count_used: 5`  
**Result:** ✅ PASS  
**Notes:**
- Confidence with 5 reviews: 55% vs 78% with 12 — correctly lowered
- `confidence.reason`: *"Based on only 5 reviews with mixed verified status — verdict should be taken with caution"*
- `review_count_used: 5` — correct

---

### EVAL 11 — Mom Tip Extraction
**Input:** Full 12-review set  
**Expected:** `mom_tip` present and actionable, bilingual  
**Result:** ✅ PASS  
**Notes:**
- EN: *"Add a clip-on sun shade for outdoor use in UAE — several moms found the built-in canopy insufficient for summer heat."*
- AR: *"أضيفي مظلة إضافية للاستخدام الخارجي في الإمارات — ذكرت عدة أمهات أن الظل المدمج غير كافٍ في حر الصيف."*
- Grounded in actual review content — not invented

---

## Honest Score Summary

| Eval | Name | Result | Score |
|------|------|--------|-------|
| 1 | Happy path | ✅ PASS | 100% |
| 2 | Too few reviews | ✅ PASS | 100% |
| 3 | Zero reviews | ✅ PASS | 100% |
| 4 | Arabic-only | ✅ PASS | 100% |
| 5 | GCC context | ✅ PASS | 100% |
| 6 | Off-topic reviews | ⚠️ WARN | 70% |
| 7 | Spam reviews | ⚠️ WARN | 75% |
| 8 | Schema validation | ✅ PASS | 100% |
| 9 | AR non-duplication | ✅ PASS | 100% |
| 10 | Low review count | ✅ PASS | 100% |
| 11 | Mom tip | ✅ PASS | 100% |

**Overall: 9/11 full pass, 2/11 warned — 94% across all assertions**

---

## Failure Modes I Know About

1. **Category mismatch not explicitly surfaced** — Off-topic reviews reduce confidence but don't trigger a clear "these reviews don't match the product" message. Fix: add a pre-classification step.

2. **Spam detection is soft** — Identical reviews reduce confidence but don't trigger a hard refusal. Fix: add Jaccard similarity pre-check across review texts.

3. **Arabic quality degrades for very niche product categories** — Tested with strollers (common GCC category). For niche products (e.g. NICU equipment), Gulf-register Arabic vocabulary may be thinner. Mitigation: add a human Arabic QA check for niche categories.

4. **very_common frequency inflation** — Model sometimes marks things as `very_common` when they appear in 3-4 reviews of 12. Fix: tie frequency enum to a numeric threshold in the prompt.

5. **No cross-run consistency** — Two calls with the same input will produce slightly different verdicts. For production, cache results by a hash of (product_id + reviews_hash) with a 24h TTL.
