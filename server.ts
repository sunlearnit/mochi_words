import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 0;
      const isTransient = status === 429 || status === 500 || status === 503;
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status)
      : 500;
  const rawMessage = err instanceof Error ? err.message : String(err);

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key issue detected. Please check your key in Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Rate limit reached for the Gemini API. Please wait a moment and try again.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage || 'Failed to generate vocabulary content.',
  };
}

interface RawWordInput {
  words?: unknown;
  deckTitle?: unknown;
  targetBand?: unknown;
  ieltsFocus?: unknown;
  topic?: unknown;
  explanationLanguage?: unknown;
}

interface RawQuizInput {
  cards?: unknown;
  targetBand?: unknown;
  explanationLanguage?: unknown;
}

const app = express();
app.use(express.json({ limit: '512kb' }));

app.post('/api/generate-deck', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as RawWordInput;
    const rawWords = Array.isArray(body.words) ? body.words : [];
    const cleanedWords = Array.from(
      new Set(
        rawWords
          .map((w) => (typeof w === 'string' ? w.trim() : ''))
          .filter((w) => w.length > 0 && w.length <= 200),
      ),
    ).slice(0, 20);

    if (cleanedWords.length === 0) {
      res.status(400).json({ error: 'Please provide between 1 and 20 English words or phrases.' });
      return;
    }

    const deckTitle = typeof body.deckTitle === 'string' ? body.deckTitle.trim().slice(0, 100) : '';
    const targetBand =
      typeof body.targetBand === 'string' && body.targetBand.trim()
        ? body.targetBand.trim().slice(0, 20)
        : 'Band 7.5';
    const ieltsFocus =
      typeof body.ieltsFocus === 'string' && body.ieltsFocus.trim()
        ? body.ieltsFocus.trim().slice(0, 30)
        : 'Academic Writing';
    const topic =
      typeof body.topic === 'string' && body.topic.trim()
        ? body.topic.trim().slice(0, 60)
        : 'General Academic';

    const ai = getGeminiClient();

    const prompt = [
      `Create concise IELTS English-Vietnamese flashcards for ALL ${cleanedWords.length} items below (keep long phrases intact):`,
      cleanedWords.map((w, i) => `${i + 1}. ${w}`).join('\n'),
      `Topic: "${topic}" | Target: ${targetBand} (${ieltsFocus}).`,
      deckTitle
        ? `Deck title: "${deckTitle}".`
        : `Suggest a 2-4 word title for "${topic}" and 1 short sentence description.`,
      'Rules per card (keep every field crisp and concise):',
      '- word: exact English word/phrase (<=200 chars).',
      '- phonetic: concise IPA (for phrases >5 words, IPA of key words only, <=120 chars).',
      '- partOfSpeech: one of "noun", "verb", "adjective", "adverb", "phrase" (lowercase).',
      '- vietnameseMeaning: natural Vietnamese meaning (concise, <=120 chars).',
      `- topic: "${topic}".`,
      '- definition: brief English IELTS definition (<=160 chars).',
      `- exampleSentence: 1 Band 8 IELTS sentence about "${topic}" using the item (<=180 chars).`,
      '- mnemonic: short IELTS collocation/usage tip (<=140 chars).',
      '- synonyms: 2 English IELTS paraphrases (each <=40 chars).',
      `- quizQuestion: short gap-fill sentence about "${topic}" with "_____" replacing the item.`,
      '- distractors: 3 short plausible wrong English definitions.',
      `- detectedLanguage: "${targetBand} · ${ieltsFocus}".`,
    ].join('\n');

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: prompt,
        system_instruction:
          'You are a fast, accurate IELTS English-Vietnamese tutor. Return one concise JSON card per input item (including long phrases) with accurate word class, Vietnamese translation, and IELTS example. Output strictly valid JSON matching the schema.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              suggestedTitle: { type: 'string' },
              suggestedDescription: { type: 'string' },
              detectedLanguage: { type: 'string' },
              cards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    word: { type: 'string' },
                    phonetic: { type: 'string' },
                    partOfSpeech: { type: 'string' },
                    vietnameseMeaning: { type: 'string' },
                    topic: { type: 'string' },
                    definition: { type: 'string' },
                    exampleSentence: { type: 'string' },
                    mnemonic: { type: 'string' },
                    synonyms: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    quizQuestion: { type: 'string' },
                    distractors: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                  },
                  required: [
                    'word',
                    'phonetic',
                    'partOfSpeech',
                    'vietnameseMeaning',
                    'topic',
                    'definition',
                    'exampleSentence',
                    'mnemonic',
                    'synonyms',
                    'quizQuestion',
                    'distractors',
                  ],
                },
              },
            },
            required: ['suggestedTitle', 'suggestedDescription', 'detectedLanguage', 'cards'],
          },
        },
      }),
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The AI returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json(parsed);
  } catch (err: unknown) {
    const formatted = formatApiError(err);
    console.error('Error in /api/generate-deck:', err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/generate-quiz', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as RawQuizInput;
    const rawCards = Array.isArray(body.cards) ? body.cards : [];
    const safeCards = rawCards
      .filter(
        (c): c is { word: string; definition: string; partOfSpeech?: string; exampleSentence?: string } =>
          typeof c === 'object' &&
          c !== null &&
          typeof (c as { word?: unknown }).word === 'string' &&
          typeof (c as { definition?: unknown }).definition === 'string',
      )
      .slice(0, 15);

    if (safeCards.length === 0) {
      res.status(400).json({ error: 'Please include at least 1 English word to generate an IELTS quiz.' });
      return;
    }

    const targetBand =
      typeof body.targetBand === 'string' && body.targetBand.trim()
        ? body.targetBand.trim().slice(0, 30)
        : 'IELTS Band 7.5';

    const ai = getGeminiClient();

    const cardListText = safeCards
      .map(
        (c, idx) =>
          `${idx + 1}. "${c.word}" (${c.partOfSpeech || 'word'}): ${c.definition}`,
      )
      .join('\n');

    const prompt = [
      `Create an authentic ${targetBand} English vocabulary quiz based on these words:`,
      cardListText,
      `Generate ${Math.min(safeCards.length, 10)} varied IELTS-style multiple-choice questions in natural Academic English. Mix:`,
      '1) IELTS Reading/Writing Paraphrase questions (e.g., which word best paraphrases a phrase in context),',
      '2) IELTS Writing Task 2 gap-fill sentences with "_____", and',
      '3) IELTS Collocation & Nuance questions (choosing the most natural academic expression).',
      'Each question must have:',
      '- "word": the target English vocabulary word being tested',
      '- "prompt": a clear, realistic IELTS-style question or sentence (use "_____" if gap-fill)',
      '- "options": an array of exactly 4 distinct English answer choices (one correct, three realistic academic distractors)',
      '- "correctAnswer": must match one of the 4 strings in "options" verbatim',
      '- "explanation": a concise, encouraging 1-sentence IELTS coach note explaining the meaning or collocation',
    ].join('\n');

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'You are an encouraging IELTS English vocabulary coach crafting authentic Band 7-8.5 multiple-choice paraphrase, collocation, and gap-fill questions. Always ensure correctAnswer appears verbatim inside options.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    word: { type: 'string' },
                    prompt: { type: 'string' },
                    options: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    correctAnswer: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['word', 'prompt', 'options', 'correctAnswer', 'explanation'],
                },
              },
            },
            required: ['questions'],
          },
        },
      }),
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The AI returned an empty quiz response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json(parsed);
  } catch (err: unknown) {
    const formatted = formatApiError(err);
    console.error('Error in /api/generate-quiz:', err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  if (!isProduction) {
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
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MochiWords server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MochiWords server:', err);
  process.exit(1);
});
