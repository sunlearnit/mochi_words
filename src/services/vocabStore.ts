import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  BLUEPRINT_LIMITS,
  CardMastery,
  DeckColorTheme,
  GeneratedCardPayload,
  QuizAttempt,
  QuizMode,
  VocabCard,
  VocabDeck,
} from '../types';

const VALID_THEMES: DeckColorTheme[] = ['rose', 'sage', 'butter', 'lavender', 'sky'];
const VALID_MASTERY: CardMastery[] = ['new', 'learning', 'mastered'];
const VALID_QUIZ_MODES: QuizMode[] = ['multiple-choice', 'fill-blank', 'spelling', 'ai-custom'];

function clampString(val: unknown, max: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, max);
}

function sanitizeStringArray(val: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, maxItemLen) : ''))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export function sanitizeCardInput(card: GeneratedCardPayload, fallbackTopic = 'General Academic') {
  return {
    word: clampString(card.word, BLUEPRINT_LIMITS.WORD_MAX) || 'word',
    phonetic: clampString(card.phonetic, BLUEPRINT_LIMITS.PHONETIC_MAX),
    partOfSpeech: clampString(card.partOfSpeech, BLUEPRINT_LIMITS.POS_MAX).toLowerCase() || 'noun',
    vietnameseMeaning: clampString(card.vietnameseMeaning, BLUEPRINT_LIMITS.VIETNAMESE_MAX),
    topic: clampString(card.topic || fallbackTopic, BLUEPRINT_LIMITS.TOPIC_MAX) || 'General Academic',
    definition:
      clampString(card.definition, BLUEPRINT_LIMITS.DEFINITION_MAX) || 'Definition unavailable.',
    exampleSentence: clampString(card.exampleSentence, BLUEPRINT_LIMITS.EXAMPLE_MAX),
    mnemonic: clampString(card.mnemonic, BLUEPRINT_LIMITS.MNEMONIC_MAX),
    synonyms: sanitizeStringArray(card.synonyms, BLUEPRINT_LIMITS.SYNONYMS_MAX, 50),
    quizQuestion: clampString(card.quizQuestion, BLUEPRINT_LIMITS.QUIZ_QUESTION_MAX),
    distractors: sanitizeStringArray(card.distractors, BLUEPRINT_LIMITS.DISTRACTORS_MAX, 240),
  };
}

function sanitizeCustomTopics(topics: unknown): string[] {
  if (!Array.isArray(topics)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of topics) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, BLUEPRINT_LIMITS.TOPIC_MAX);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      clean.push(trimmed);
      if (clean.length >= 30) break;
    }
  }
  return clean;
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
): Promise<{ customTopics: string[] }> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    const safeName = clampString(displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, 'Learner') || 'Learner';
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        displayName: safeName,
        totalQuizzesCompleted: 0,
        customTopics: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { customTopics: [] };
    }
    const data = snap.data();
    return { customTopics: sanitizeCustomTopics(data?.customTopics) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserCustomTopics(uid: string, topics: string[]): Promise<void> {
  const path = `users/${uid}`;
  const safeTopics = sanitizeCustomTopics(topics);
  try {
    const ref = doc(db, 'users', uid);
    await updateDoc(ref, {
      customTopics: safeTopics,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserDecks(uid: string): Promise<VocabDeck[]> {
  const path = 'decks';
  try {
    const q = query(
      collection(db, 'decks'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        title: String(data.title ?? 'Untitled Deck'),
        description: String(data.description ?? ''),
        language: String(data.language ?? 'Band 7.5 · Academic Writing'),
        topic: typeof data.topic === 'string' ? data.topic : 'General Academic',
        colorTheme: VALID_THEMES.includes(data.colorTheme) ? data.colorTheme : 'rose',
        cardCount: Number(data.cardCount ?? 0),
        masteredCount: Number(data.masteredCount ?? 0),
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
        isLocal: false,
      };
    });
  } catch (error) {
    // Fallback query without composite orderBy if index isn't ready yet
    try {
      const fallbackQ = query(collection(db, 'decks'), where('ownerId', '==', uid), limit(50));
      const snap = await getDocs(fallbackQ);
      const list = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          title: String(data.title ?? 'Untitled Deck'),
          description: String(data.description ?? ''),
          language: String(data.language ?? 'Band 7.5 · Academic Writing'),
          topic: typeof data.topic === 'string' ? data.topic : 'General Academic',
          colorTheme: VALID_THEMES.includes(data.colorTheme) ? data.colorTheme : 'rose',
          cardCount: Number(data.cardCount ?? 0),
          masteredCount: Number(data.masteredCount ?? 0),
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
          isLocal: false,
        };
      });
      return list.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    } catch (fallbackErr) {
      handleFirestoreError(fallbackErr, OperationType.LIST, path);
    }
  }
}

export async function fetchDeckCards(uid: string, deckId: string): Promise<VocabCard[]> {
  const path = `decks/${deckId}/cards`;
  try {
    const q = query(
      collection(db, 'decks', deckId, 'cards'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    const cards = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        deckId: String(data.deckId ?? deckId),
        word: String(data.word ?? ''),
        phonetic: String(data.phonetic ?? ''),
        partOfSpeech: String(data.partOfSpeech ?? 'noun'),
        vietnameseMeaning: String(data.vietnameseMeaning ?? ''),
        topic: String(data.topic ?? 'General Academic'),
        definition: String(data.definition ?? ''),
        exampleSentence: String(data.exampleSentence ?? ''),
        mnemonic: String(data.mnemonic ?? ''),
        synonyms: Array.isArray(data.synonyms) ? data.synonyms.map(String) : [],
        quizQuestion: String(data.quizQuestion ?? ''),
        distractors: Array.isArray(data.distractors) ? data.distractors.map(String) : [],
        mastery: VALID_MASTERY.includes(data.mastery) ? data.mastery : 'new',
        reviewCount: Number(data.reviewCount ?? 0),
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });
    return cards.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudDeckWithCards(
  uid: string,
  params: {
    title: string;
    description: string;
    language: string;
    topic: string;
    colorTheme: DeckColorTheme;
    cards: GeneratedCardPayload[];
  },
): Promise<{ deck: VocabDeck; cards: VocabCard[] }> {
  const deckRef = doc(collection(db, 'decks'));
  const deckId = deckRef.id;
  const safeTitle = clampString(params.title, BLUEPRINT_LIMITS.DECK_TITLE_MAX) || 'IELTS Deck';
  const safeDesc = clampString(params.description, BLUEPRINT_LIMITS.DECK_DESC_MAX);
  const safeLang =
    clampString(params.language, BLUEPRINT_LIMITS.LANGUAGE_MAX) || 'Band 7.5 · Academic Writing';
  const safeTopic =
    clampString(params.topic, BLUEPRINT_LIMITS.TOPIC_MAX) || 'General Academic';
  const safeTheme: DeckColorTheme = VALID_THEMES.includes(params.colorTheme)
    ? params.colorTheme
    : 'rose';
  const safeCards = params.cards.slice(0, 200).map((c) => sanitizeCardInput(c, safeTopic));

  try {
    // 1. Create parent deck first so Master Gate exists() check passes for cards
    await setDoc(deckRef, {
      ownerId: uid,
      title: safeTitle,
      description: safeDesc,
      language: safeLang,
      topic: safeTopic,
      colorTheme: safeTheme,
      cardCount: safeCards.length,
      masteredCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `decks/${deckId}`);
  }

  const now = Date.now();
  const createdCards: VocabCard[] = [];

  try {
    const batch = writeBatch(db);
    for (const item of safeCards) {
      const cardRef = doc(collection(db, 'decks', deckId, 'cards'));
      batch.set(cardRef, {
        ownerId: uid,
        deckId,
        ...item,
        mastery: 'new',
        reviewCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdCards.push({
        id: cardRef.id,
        ownerId: uid,
        deckId,
        ...item,
        mastery: 'new',
        reviewCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `decks/${deckId}/cards`);
  }

  const deck: VocabDeck = {
    id: deckId,
    ownerId: uid,
    title: safeTitle,
    description: safeDesc,
    language: safeLang,
    topic: safeTopic,
    colorTheme: safeTheme,
    cardCount: createdCards.length,
    masteredCount: 0,
    createdAt: now,
    updatedAt: now,
    isLocal: false,
  };

  return { deck, cards: createdCards };
}

export async function addCardsToCloudDeck(
  uid: string,
  deck: VocabDeck,
  newCards: GeneratedCardPayload[],
  topic?: string,
): Promise<VocabCard[]> {
  const fallbackTopic = topic || deck.topic || 'General Academic';
  const safeCards = newCards.slice(0, 200).map((c) => sanitizeCardInput(c, fallbackTopic));
  const now = Date.now();
  const added: VocabCard[] = [];

  try {
    const batch = writeBatch(db);
    for (const item of safeCards) {
      const cardRef = doc(collection(db, 'decks', deck.id, 'cards'));
      batch.set(cardRef, {
        ownerId: uid,
        deckId: deck.id,
        ...item,
        mastery: 'new',
        reviewCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      added.push({
        id: cardRef.id,
        ownerId: uid,
        deckId: deck.id,
        ...item,
        mastery: 'new',
        reviewCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();

    const deckRef = doc(db, 'decks', deck.id);
    await updateDoc(deckRef, {
      cardCount: Math.min(200, deck.cardCount + added.length),
      masteredCount: deck.masteredCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `decks/${deck.id}/cards`);
  }

  return added;
}

export async function updateCloudCardMastery(
  deckId: string,
  cardId: string,
  mastery: CardMastery,
  reviewCount: number,
  nextMasteredCount: number,
  cardCount: number,
): Promise<void> {
  const safeMastery: CardMastery = VALID_MASTERY.includes(mastery) ? mastery : 'learning';
  const safeReviewCount = Math.max(0, Math.min(10000, Math.floor(reviewCount)));
  const safeMasteredCount = Math.max(0, Math.min(200, Math.floor(nextMasteredCount)));
  const safeCardCount = Math.max(0, Math.min(200, Math.floor(cardCount)));

  try {
    await updateDoc(doc(db, 'decks', deckId, 'cards', cardId), {
      mastery: safeMastery,
      reviewCount: safeReviewCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `decks/${deckId}/cards/${cardId}`);
  }

  try {
    await updateDoc(doc(db, 'decks', deckId), {
      cardCount: safeCardCount,
      masteredCount: safeMasteredCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `decks/${deckId}`);
  }
}

export async function updateCloudCardContent(
  deckId: string,
  cardId: string,
  updates: {
    word: string;
    phonetic: string;
    partOfSpeech: string;
    vietnameseMeaning: string;
    topic: string;
    definition: string;
    exampleSentence: string;
    mnemonic: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'decks', deckId, 'cards', cardId), {
      word: clampString(updates.word, BLUEPRINT_LIMITS.WORD_MAX) || 'word',
      phonetic: clampString(updates.phonetic, BLUEPRINT_LIMITS.PHONETIC_MAX),
      partOfSpeech: clampString(updates.partOfSpeech, BLUEPRINT_LIMITS.POS_MAX).toLowerCase() || 'noun',
      vietnameseMeaning: clampString(updates.vietnameseMeaning, BLUEPRINT_LIMITS.VIETNAMESE_MAX),
      topic: clampString(updates.topic, BLUEPRINT_LIMITS.TOPIC_MAX) || 'General Academic',
      definition: clampString(updates.definition, BLUEPRINT_LIMITS.DEFINITION_MAX) || 'Definition',
      exampleSentence: clampString(updates.exampleSentence, BLUEPRINT_LIMITS.EXAMPLE_MAX),
      mnemonic: clampString(updates.mnemonic, BLUEPRINT_LIMITS.MNEMONIC_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `decks/${deckId}/cards/${cardId}`);
  }
}

export async function deleteCloudCard(
  deckId: string,
  cardId: string,
  nextCardCount: number,
  nextMasteredCount: number,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'decks', deckId, 'cards', cardId));
    await updateDoc(doc(db, 'decks', deckId), {
      cardCount: Math.max(0, Math.min(200, nextCardCount)),
      masteredCount: Math.max(0, Math.min(200, nextMasteredCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `decks/${deckId}/cards/${cardId}`);
  }
}

export async function deleteCloudDeck(uid: string, deckId: string): Promise<void> {
  try {
    // Delete subcollection cards first while parent deck still exists for Master Gate
    const cardsSnap = await getDocs(
      query(collection(db, 'decks', deckId, 'cards'), where('ownerId', '==', uid), limit(200)),
    );
    if (!cardsSnap.empty) {
      const batch = writeBatch(db);
      cardsSnap.docs.forEach((c) => batch.delete(c.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'decks', deckId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `decks/${deckId}`);
  }
}

export async function saveCloudQuizAttempt(
  uid: string,
  params: {
    deckId: string;
    deckTitle: string;
    mode: QuizMode;
    score: number;
    totalQuestions: number;
  },
): Promise<QuizAttempt> {
  const attemptRef = doc(collection(db, 'quizAttempts'));
  const safeMode: QuizMode = VALID_QUIZ_MODES.includes(params.mode)
    ? params.mode
    : 'multiple-choice';
  const safeTotal = Math.max(1, Math.min(200, Math.floor(params.totalQuestions)));
  const safeScore = Math.max(0, Math.min(safeTotal, Math.floor(params.score)));
  const safeTitle = clampString(params.deckTitle, BLUEPRINT_LIMITS.DECK_TITLE_MAX) || 'Study Deck';

  try {
    await setDoc(attemptRef, {
      ownerId: uid,
      deckId: params.deckId,
      deckTitle: safeTitle,
      mode: safeMode,
      score: safeScore,
      totalQuestions: safeTotal,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `quizAttempts/${attemptRef.id}`);
  }

  return {
    id: attemptRef.id,
    ownerId: uid,
    deckId: params.deckId,
    deckTitle: safeTitle,
    mode: safeMode,
    score: safeScore,
    totalQuestions: safeTotal,
    createdAt: Date.now(),
  };
}

export async function fetchUserQuizAttempts(uid: string): Promise<QuizAttempt[]> {
  const path = 'quizAttempts';
  try {
    const q = query(collection(db, 'quizAttempts'), where('ownerId', '==', uid), limit(25));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        deckId: String(data.deckId ?? ''),
        deckTitle: String(data.deckTitle ?? 'Study Deck'),
        mode: VALID_QUIZ_MODES.includes(data.mode) ? data.mode : 'multiple-choice',
        score: Number(data.score ?? 0),
        totalQuestions: Number(data.totalQuestions ?? 1),
        createdAt: toMillis(data.createdAt),
      };
    });
    return list.sort((a, b) => b.createdAt - a.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
