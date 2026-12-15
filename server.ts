import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Dedicated Gemini TTS client using v1beta as required by Gemini 3.8 TTS models
const apiKey = process.env.GEMINI_API_KEY;
const audioAi = apiKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

// In-memory LRU-like cache for synthesized WAV explanations
const ttsCache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 180;
const DEFAULT_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const MAX_QUOTA_COOLDOWN_MS = 24 * 60 * 60 * 1000;
let ttsCooldownUntil = 0;

function parseRetryDelayMs(err: unknown): number {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');

  const match = raw.match(/"retryDelay"\s*:\s*"(\d+)s"/i) || raw.match(/retry in\s+(\d+)h/i);
  if (match) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num > 0) {
      const ms = match[0].includes('h') ? num * 3600 * 1000 : num * 1000;
      return Math.min(Math.max(ms, 60_000), MAX_QUOTA_COOLDOWN_MS);
    }
  }
  return DEFAULT_QUOTA_COOLDOWN_MS;
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');
  return (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.toLowerCase().includes('quota') ||
    raw.toLowerCase().includes('rate limit')
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      ttsReady: Boolean(audioAi) && Date.now() >= ttsCooldownUntil,
    });
  });

  app.post('/api/tts', async (req, res) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText || rawText.length > 700) {
      return res.status(400).json({ error: 'Matn 1 dan 700 belgigacha bo‘lishi kerak.' });
    }

    const cacheKey = rawText.replace(/\s+/g, ' ').trim();
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      return res.json({ audioBase64: cached, mimeType: 'audio/wav', cached: true });
    }

    if (!audioAi) {
      return res.json({
        audioBase64: null,
        fallback: 'browser-tts',
        cooldownMs: DEFAULT_QUOTA_COOLDOWN_MS,
      });
    }

    const now = Date.now();
    if (now < ttsCooldownUntil) {
      return res.json({
        audioBase64: null,
        fallback: 'browser-tts',
        cooldownMs: ttsCooldownUntil - now,
      });
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: rawText,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Clear, warm, educational science laboratory narrator speaking Uzbek clearly and naturally',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const base64Audio = interaction.output_audio?.data;
      if (!base64Audio) {
        return res.json({
          audioBase64: null,
          fallback: 'browser-tts',
          cooldownMs: 60_000,
        });
      }

      if (ttsCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = ttsCache.keys().next().value;
        if (firstKey) ttsCache.delete(firstKey);
      }
      ttsCache.set(cacheKey, base64Audio);

      return res.json({ audioBase64: base64Audio, mimeType: 'audio/wav', cached: false });
    } catch (err: unknown) {
      const cooldownMs = isQuotaOrRateLimitError(err) ? parseRetryDelayMs(err) : 60_000;
      const wasCoolingDown = Date.now() < ttsCooldownUntil;
      ttsCooldownUntil = Date.now() + cooldownMs;

      if (!wasCoolingDown) {
        console.info(
          `[TTS] Switching to browser speech fallback for ${Math.round(cooldownMs / 60000)}m.`
        );
      }

      return res.json({
        audioBase64: null,
        fallback: 'browser-tts',
        cooldownMs,
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KimyoLab 3D server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
