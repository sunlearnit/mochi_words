export type DeckColorTheme = 'rose' | 'sage' | 'butter' | 'lavender' | 'sky';
export type CardMastery = 'new' | 'learning' | 'mastered';
export type QuizMode = 'multiple-choice' | 'fill-blank' | 'spelling' | 'ai-custom';
export type ActiveTab = 'create' | 'decks' | 'flashcards' | 'quiz' | 'games';

export interface VocabCard {
  id: string;
  ownerId: string;
  deckId: string;
  word: string;
  phonetic: string;
  partOfSpeech: string;
  vietnameseMeaning: string;
  topic: string;
  definition: string;
  exampleSentence: string;
  mnemonic: string;
  synonyms: string[];
  quizQuestion: string;
  distractors: string[];
  mastery: CardMastery;
  reviewCount: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface VocabDeck {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  language: string;
  topic?: string;
  colorTheme: DeckColorTheme;
  cardCount: number;
  masteredCount: number;
  createdAt?: number;
  updatedAt?: number;
  isLocal?: boolean;
}

export interface QuizAttempt {
  id: string;
  ownerId: string;
  deckId: string;
  deckTitle: string;
  mode: QuizMode;
  score: number;
  totalQuestions: number;
  createdAt: number;
}

export interface GeneratedCardPayload {
  word: string;
  phonetic: string;
  partOfSpeech: string;
  vietnameseMeaning: string;
  topic?: string;
  definition: string;
  exampleSentence: string;
  mnemonic: string;
  synonyms: string[];
  quizQuestion: string;
  distractors: string[];
}

export interface GeneratedDeckResponse {
  suggestedTitle: string;
  suggestedDescription: string;
  detectedLanguage: string;
  cards: GeneratedCardPayload[];
}

export interface QuizQuestion {
  id: string;
  cardId: string;
  word: string;
  phonetic?: string;
  prompt: string;
  hint?: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  mode: QuizMode;
}

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 80,
  DECK_TITLE_MAX: 100,
  DECK_DESC_MAX: 240,
  LANGUAGE_MAX: 40,
  TOPIC_MAX: 60,
  WORD_MAX: 200,
  PHONETIC_MAX: 160,
  POS_MAX: 40,
  VIETNAMESE_MAX: 200,
  DEFINITION_MAX: 400,
  EXAMPLE_MAX: 400,
  MNEMONIC_MAX: 300,
  QUIZ_QUESTION_MAX: 400,
  SYNONYMS_MAX: 5,
  DISTRACTORS_MAX: 4,
} as const;
