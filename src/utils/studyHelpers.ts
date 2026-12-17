import { DeckColorTheme, QuizMode, QuizQuestion, VocabCard } from '../types';

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function parseWordList(rawText: string): string[] {
  const pieces = rawText
    .split(/[\n,;]+/)
    .map((part) => part.replace(/^[\s•\-*\d.)]+/, '').trim())
    .filter((word) => word.length > 0 && word.length <= 200);

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const w of pieces) {
    const key = w.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(w);
    }
  }
  return unique.slice(0, 80);
}

export type EnglishAccent = 'en-GB' | 'en-US';

export function speakText(text: string, accent: EnglishAccent = 'en-GB') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = 0.92;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase().startsWith(accent.toLowerCase())) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (preferred) {
      utterance.voice = preferred;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully ignore speech synthesis errors in unsupported browsers
  }
}

export function buildLocalQuiz(cards: VocabCard[], mode: QuizMode): QuizQuestion[] {
  if (cards.length === 0) return [];
  const shuffledCards = shuffleArray(cards);

  return shuffledCards.map((card, index) => {
    if (mode === 'fill-blank') {
      const otherWords = shuffleArray(
        cards.filter((c) => c.id !== card.id).map((c) => c.word),
      ).slice(0, 3);

      const fallbackWords = ['sustainable', 'pragmatic', 'resilient', 'coherent'].filter(
        (w) => w.toLowerCase() !== card.word.toLowerCase() && !otherWords.includes(w),
      );
      while (otherWords.length < 3 && fallbackWords.length > 0) {
        otherWords.push(fallbackWords.shift()!);
      }

      const prompt =
        card.quizQuestion && card.quizQuestion.includes('_____')
          ? card.quizQuestion
          : card.exampleSentence
            ? card.exampleSentence.replace(new RegExp(escapeRegex(card.word), 'gi'), '_____')
            : `Which IELTS word best matches: "${card.definition}"?`;

      return {
        id: `q-${card.id}-${index}`,
        cardId: card.id,
        word: card.word,
        phonetic: card.phonetic,
        prompt,
        options: shuffleArray([card.word, ...otherWords]),
        correctAnswer: card.word,
        explanation: `${card.word} (${card.partOfSpeech}): ${card.definition}`,
        mode: 'fill-blank',
      };
    }

    if (mode === 'spelling') {
      const firstChar = card.word.slice(0, 1);
      const hint = `Starts with "${firstChar}" · ${card.word.length} letters · ${card.partOfSpeech}`;
      return {
        id: `q-${card.id}-${index}`,
        cardId: card.id,
        word: card.word,
        phonetic: card.phonetic,
        prompt: card.definition,
        hint,
        options: [],
        correctAnswer: card.word,
        explanation: card.exampleSentence || `The IELTS word is "${card.word}".`,
        mode: 'spelling',
      };
    }

    // Default: multiple-choice meaning match
    const distractorPool = card.distractors.filter(
      (d) => d.trim().length > 0 && d.toLowerCase() !== card.definition.toLowerCase(),
    );
    const otherDefs = shuffleArray(
      cards.filter((c) => c.id !== card.id).map((c) => c.definition),
    );

    const distractors: string[] = [];
    for (const d of [...distractorPool, ...otherDefs]) {
      if (distractors.length >= 3) break;
      if (!distractors.includes(d) && d !== card.definition) {
        distractors.push(d);
      }
    }

    const fallbackDefs = [
      'To postpone an official policy until economic conditions become clearer.',
      'A traditional method used mainly in small rural communities.',
      'To record numerical statistics in a formal government report.',
    ];
    for (const f of fallbackDefs) {
      if (distractors.length >= 3) break;
      if (!distractors.includes(f)) distractors.push(f);
    }

    return {
      id: `q-${card.id}-${index}`,
      cardId: card.id,
      word: card.word,
      phonetic: card.phonetic,
      prompt: `What is the IELTS meaning of "${card.word}"?`,
      options: shuffleArray([card.definition, ...distractors]),
      correctAnswer: card.definition,
      explanation: card.exampleSentence || card.mnemonic || card.definition,
      mode: 'multiple-choice',
    };
  });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const DECK_THEME_STYLES: Record<
  DeckColorTheme,
  { surface: string; bar: string; accentText: string; label: string }
> = {
  rose: {
    surface: 'bg-[#FBE7F3]',
    bar: 'bg-[#F2B6DC]',
    accentText: 'text-[#8C2B67]',
    label: 'Blossom Pink',
  },
  sage: {
    surface: 'bg-[#ECF6E3]',
    bar: 'bg-[#CBE5B4]',
    accentText: 'text-[#355A22]',
    label: 'Pistachio',
  },
  butter: {
    surface: 'bg-[#FEF6D3]',
    bar: 'bg-[#FCE277]',
    accentText: 'text-[#7C5E08]',
    label: 'Sunbeam',
  },
  lavender: {
    surface: 'bg-[#EFEAFA]',
    bar: 'bg-[#CFC2F2]',
    accentText: 'text-[#4C3887]',
    label: 'Lavender',
  },
  sky: {
    surface: 'bg-[#E9F3FC]',
    bar: 'bg-[#BDD7EE]',
    accentText: 'text-[#1F5380]',
    label: 'Sky Blue',
  },
};

export function formatRelativeDate(timestamp?: number): string {
  if (!timestamp) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export type WordClassKey = 'noun' | 'verb' | 'adjective' | 'adverb' | 'phrase' | 'other';

export const WORD_CLASS_ORDER: WordClassKey[] = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'phrase',
  'other',
];

export const WORD_CLASS_META: Record<
  WordClassKey,
  { label: string; viLabel: string; shortLabel: string; accent: string; pillBg: string }
> = {
  noun: {
    label: 'Nouns',
    viLabel: 'Danh từ',
    shortLabel: 'Noun',
    accent: 'text-[#8C2B67]',
    pillBg: 'bg-[#F2B6DC]',
  },
  verb: {
    label: 'Verbs',
    viLabel: 'Động từ',
    shortLabel: 'Verb',
    accent: 'text-[#7C5E08]',
    pillBg: 'bg-[#FCE277]',
  },
  adjective: {
    label: 'Adjectives',
    viLabel: 'Tính từ',
    shortLabel: 'Adjective',
    accent: 'text-[#1F5380]',
    pillBg: 'bg-[#BDD7EE]',
  },
  adverb: {
    label: 'Adverbs',
    viLabel: 'Trạng từ',
    shortLabel: 'Adverb',
    accent: 'text-[#355A22]',
    pillBg: 'bg-[#CBE5B4]',
  },
  phrase: {
    label: 'Phrases & Collocations',
    viLabel: 'Cụm từ',
    shortLabel: 'Phrase',
    accent: 'text-[#4C3887]',
    pillBg: 'bg-[#DDD3F6]',
  },
  other: {
    label: 'Other',
    viLabel: 'Khác',
    shortLabel: 'Other',
    accent: 'text-[#5B615A]',
    pillBg: 'bg-[#EEF1EC]',
  },
};

export function normalizeWordClass(raw?: string): WordClassKey {
  const val = (raw ?? '').trim().toLowerCase();
  if (val.includes('verb') && !val.includes('adverb')) return 'verb';
  if (val.includes('adverb') || val === 'adv') return 'adverb';
  if (val.includes('adj')) return 'adjective';
  if (val.includes('noun') || val === 'n') return 'noun';
  if (val.includes('phrase') || val.includes('idiom') || val.includes('collocation')) {
    return 'phrase';
  }
  return 'other';
}

export function groupCardsByWordClass(
  cards: VocabCard[],
): Array<{ key: WordClassKey; cards: VocabCard[] }> {
  const buckets: Record<WordClassKey, VocabCard[]> = {
    noun: [],
    verb: [],
    adjective: [],
    adverb: [],
    phrase: [],
    other: [],
  };

  for (const card of cards) {
    const key = normalizeWordClass(card.partOfSpeech);
    buckets[key].push(card);
  }

  return WORD_CLASS_ORDER.filter((k) => buckets[k].length > 0).map((key) => ({
    key,
    cards: buckets[key],
  }));
}

