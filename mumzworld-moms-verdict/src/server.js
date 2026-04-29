import 'dotenv/config';
// server.js — Express API server for Moms Verdict
import express from 'express';
import cors from 'cors';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { generateMomsVerdict, checkInsufficientData } from './pipeline.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(join(__dirname, '../public')));

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', model: 'claude-sonnet-4-20250514', timestamp: new Date().toISOString() });
});

// ─── Load sample data ─────────────────────────────────────────────────────────
app.get('/api/sample', (req, res) => {
  try {
    const data = JSON.parse(readFileSync(join(__dirname, '../data/sample_reviews.json'), 'utf8'));
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: 'Could not load sample data' });
  }
});

// ─── Main synthesis endpoint ───────────────────────────────────────────────────
// POST /api/verdict
// Body: { product: {...}, reviews: [...] }
app.post('/api/verdict', async (req, res) => {
  const { product, reviews } = req.body;

  // Input validation
  if (!product || !product.id || !product.name) {
    return res.status(400).json({ error: 'product.id and product.name are required' });
  }
  if (!Array.isArray(reviews)) {
    return res.status(400).json({ error: 'reviews must be an array' });
  }

  // Pre-check for insufficient data (fast path — no API call needed)
  const dataCheck = checkInsufficientData(reviews);
  if (dataCheck.insufficient) {
    return res.json({
      success: false,
      insufficient_data: true,
      reason: dataCheck.reason,
      product_id: product.id,
    });
  }

  try {
    const result = await generateMomsVerdict(product, reviews);
    return res.json(result);
  } catch (error) {
    console.error('[pipeline error]', error.message);

    // Distinguish schema validation errors from API errors
    if (error.message.startsWith('Schema validation failed')) {
      return res.status(422).json({
        error: 'Schema validation failed',
        details: error.message,
        hint: 'The model returned structurally invalid output. Try again or reduce review count.',
      });
    }
    if (error.message.startsWith('Model returned invalid JSON')) {
      return res.status(422).json({
        error: 'Model returned invalid JSON',
        details: error.message,
      });
    }
    return res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// ─── Single-review debug endpoint ─────────────────────────────────────────────
// Useful for evals — analyze just N reviews
app.post('/api/verdict/slice', async (req, res) => {
  const { product, reviews, count } = req.body;
  if (!product || !Array.isArray(reviews)) {
    return res.status(400).json({ error: 'Invalid payload' });
  }
  const sliced = reviews.slice(0, count || 5);
  try {
    const result = await generateMomsVerdict(product, sliced);
    return res.json(result);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n✅ Moms Verdict API running on http://localhost:${PORT}`);
  console.log(`   GET  /health           — health check`);
  console.log(`   GET  /api/sample       — load sample product + reviews`);
  console.log(`   POST /api/verdict      — generate full verdict`);
  console.log(`   POST /api/verdict/slice — verdict for first N reviews\n`);
});
