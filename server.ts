import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface MediaFileInput {
  mimeType: string;
  data: string;
}

interface AnalyzeMediaBody {
  files?: MediaFileInput[];
  kind?: 'image' | 'audio' | 'frames';
  categories?: string[];
}

function createAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use the Media Analyzer.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeCategory(raw: string | undefined, categories: string[]): string {
  if (!raw) return categories[0] || 'Unclassified';
  const trimmed = raw.trim();
  const exact = categories.find((c) => c.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  const partial = categories.find(
    (c) => trimmed.toLowerCase().includes(c.toLowerCase()) || c.toLowerCase().includes(trimmed.toLowerCase())
  );
  return partial || trimmed;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.post('/api/analyze-media', async (req, res) => {
    try {
      const { files, kind, categories } = req.body as AnalyzeMediaBody;

      if (!Array.isArray(files) || files.length === 0) {
        res.status(400).json({ error: 'Provide at least one media file to analyze.' });
        return;
      }
      if (!kind || !['image', 'audio', 'frames'].includes(kind)) {
        res.status(400).json({ error: 'Unsupported media kind.' });
        return;
      }
      const cleanCategories = Array.isArray(categories)
        ? categories.map((c) => String(c).trim()).filter(Boolean)
        : [];
      if (cleanCategories.length < 2) {
        res.status(400).json({ error: 'Add at least two categories, separated by commas.' });
        return;
      }

      const ai = createAiClient();

      const classificationSchema = {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            description: `Must be exactly one of: ${cleanCategories.join(', ')}`,
          },
          confidence: {
            type: Type.NUMBER,
            description: 'Confidence score between 0.0 and 1.0.',
          },
          description: {
            type: Type.STRING,
            description: 'Clear 2-3 sentence description of what is happening in the media.',
          },
          observations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 4 concise factual observations explaining why this category fits.',
          },
        },
        required: ['category', 'confidence', 'description', 'observations'],
      };

      if (kind === 'audio') {
        const audioFile = files[0];
        const transcribeResp = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: audioFile.mimeType || 'audio/mp3',
                  data: audioFile.data,
                },
              },
              {
                text: 'Transcribe all spoken words verbatim. If there is music, ambient audio, or non-speech sound, briefly note it in brackets alongside any speech.',
              },
            ],
          },
        });

        const transcript = (transcribeResp.text || '').trim();
        if (!transcript) {
          res.status(422).json({ error: 'Could not extract a transcript from this audio clip.' });
          return;
        }

        const classifyResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents:
            `Here is a transcript from an audio clip:\n\n"""\n${transcript}\n"""\n\n` +
            `Describe what is happening in this audio clip and classify it into exactly one of these categories: ${cleanCategories.join(', ')}.\n` +
            `Return a calibrated confidence between 0 and 1 and 3-4 concise observations explaining why that category fits.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: classificationSchema,
          },
        });

        const parsed = JSON.parse((classifyResp.text || '{}').trim());
        res.json({
          category: normalizeCategory(parsed.category, cleanCategories),
          confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
          description: parsed.description || 'No description came back.',
          observations: Array.isArray(parsed.observations) ? parsed.observations : [],
          transcript,
        });
        return;
      }

      const mediaParts = files.map((file) => ({
        inlineData: {
          mimeType: file.mimeType || 'image/jpeg',
          data: file.data,
        },
      }));

      const promptText =
        kind === 'frames'
          ? `These are three sequential frames sampled from a video. Describe what is happening across the frames and classify the video into exactly one of these categories: ${cleanCategories.join(', ')}. Provide a confidence between 0 and 1 and 3-4 concise visual observations explaining why that category fits.`
          : `Examine this image carefully. Describe what is visible and classify it into exactly one of these categories: ${cleanCategories.join(', ')}. Provide a confidence between 0 and 1 and 3-4 concise visual observations explaining why that category fits.`;

      const visionResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [...mediaParts, { text: promptText }],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: classificationSchema,
        },
      });

      const parsed = JSON.parse((visionResp.text || '{}').trim());
      res.json({
        category: normalizeCategory(parsed.category, cleanCategories),
        confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
        description: parsed.description || 'No description came back.',
        observations: Array.isArray(parsed.observations) ? parsed.observations : [],
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Something went wrong while analysing that file.';
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Model Lab listening on http://localhost:${PORT}`);
  });
}

startServer();
