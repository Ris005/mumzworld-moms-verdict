// schema.js — Zod schema for the Moms Verdict structured output
// Every field is validated; failures are explicit, never silent.

import { z } from 'zod';

// Sentiment enum used across verdict sections
const SentimentEnum = z.enum(['positive', 'negative', 'mixed', 'neutral']);

// A single theme (e.g. "ease of use") with bilingual labels and evidence
const ThemeSchema = z.object({
  theme_en: z.string().min(2).describe('Theme label in English'),
  theme_ar: z.string().min(2).describe('Theme label in Arabic'),
  sentiment: SentimentEnum,
  mention_count: z.number().int().positive(),
  // Representative quotes from actual reviews — grounded, not invented
  supporting_quotes: z.array(z.string()).min(1).max(3),
});

// Bilingual text pair — both languages required, neither can be empty
const BilingualText = z.object({
  en: z.string().min(5),
  ar: z.string().min(5),
});

// Individual pro/con item
const ProConItem = z.object({
  point: BilingualText,
  frequency: z.enum(['rare', 'occasional', 'common', 'very_common']),
  severity_or_delight: z.number().min(1).max(5).describe('1=minor, 5=critical/exceptional'),
});

// Confidence metadata — forces the model to be honest about uncertainty
const ConfidenceMetadata = z.object({
  score: z.number().min(0).max(1).describe('0=no confidence, 1=very high confidence'),
  reason: z.string().min(10).describe('Why confidence is at this level'),
  review_count_used: z.number().int().positive(),
  languages_detected: z.array(z.enum(['en', 'ar', 'other'])),
});

// GCC-specific context — Mumzworld serves GCC moms, surface that explicitly
const GCCContextSchema = z.object({
  climate_mentions: z.boolean().describe('Do reviews mention heat, sun, sand, UAE/KSA/Qatar?'),
  climate_notes: BilingualText.nullable(),
  local_use_cases: z.array(z.string()).describe('E.g. mall trips, beach, etc. from actual reviews'),
});

// The full Moms Verdict output
export const MomsVerdictSchema = z.object({
  // Product identity
  product_id: z.string(),
  product_name: z.string(),

  // Top-line verdict — the headline a shopper sees first
  headline: BilingualText,
  summary: BilingualText,

  // Aggregate rating breakdown
  rating_summary: z.object({
    average: z.number().min(1).max(5),
    total_reviews: z.number().int().positive(),
    five_star_pct: z.number().min(0).max(100),
    one_star_pct: z.number().min(0).max(100),
    verified_only_average: z.number().min(1).max(5).nullable(),
  }),

  // Top themes extracted from review corpus
  top_themes: z.array(ThemeSchema).min(2).max(8),

  // Structured pros and cons
  pros: z.array(ProConItem).min(1).max(6),
  cons: z.array(ProConItem).min(1).max(6),

  // GCC-specific context
  gcc_context: GCCContextSchema,

  // Who is this product best for?
  best_for: BilingualText,
  not_recommended_for: BilingualText.nullable(),

  // "Mom Tip" — one actionable insight from the community
  mom_tip: BilingualText.nullable(),

  // Uncertainty and confidence — model must be explicit
  confidence: ConfidenceMetadata,

  // Out-of-scope flag — set to true if reviews are insufficient to generate a reliable verdict
  insufficient_data: z.boolean(),
  insufficient_data_reason: z.string().nullable(),

  generated_at: z.string().datetime(),
});

export const MomsVerdictSchemaPartial = MomsVerdictSchema;
