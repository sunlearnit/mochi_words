import { STARTER_CARDS, STARTER_DECK, STARTER_DECK_ID } from '../data/starterDecks';
import { QuizAttempt, VocabCard, VocabDeck } from '../types';

const STORAGE_KEY = 'mochiwords_local_workspace_v1';

export interface LocalWorkspaceSnapshot {
  decks: VocabDeck[];
  cardsByDeck: Record<string, VocabCard[]>;
  quizHistory: QuizAttempt[];
  activeDeckId: string;
}

const STARTER_CARD_IDS = new Set(STARTER_CARDS.map((c) => c.id));

export function getDefaultWorkspace(): LocalWorkspaceSnapshot {
  return {
    decks: [STARTER_DECK],
    cardsByDeck: { [STARTER_DECK_ID]: STARTER_CARDS },
    quizHistory: [],
    activeDeckId: STARTER_DECK_ID,
  };
}

export function loadLocalWorkspace(): LocalWorkspaceSnapshot {
  if (typeof window === 'undefined') return getDefaultWorkspace();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultWorkspace();
    const parsed = JSON.parse(raw) as Partial<LocalWorkspaceSnapshot>;

    const decks = Array.isArray(parsed.decks) && parsed.decks.length > 0
      ? parsed.decks.map((d) => ({ ...d, isLocal: true }))
      : [STARTER_DECK];

    const cardsByDeck: Record<string, VocabCard[]> =
      parsed.cardsByDeck && typeof parsed.cardsByDeck === 'object'
        ? { ...parsed.cardsByDeck }
        : { [STARTER_DECK_ID]: STARTER_CARDS };

    if (!cardsByDeck[STARTER_DECK_ID] && decks.some((d) => d.id === STARTER_DECK_ID)) {
      cardsByDeck[STARTER_DECK_ID] = STARTER_CARDS;
    }

    const quizHistory = Array.isArray(parsed.quizHistory) ? parsed.quizHistory : [];
    const activeDeckId =
      typeof parsed.activeDeckId === 'string' && decks.some((d) => d.id === parsed.activeDeckId)
        ? parsed.activeDeckId
        : decks[0].id;

    return { decks, cardsByDeck, quizHistory, activeDeckId };
  } catch {
    return getDefaultWorkspace();
  }
}

export function saveLocalWorkspace(snapshot: LocalWorkspaceSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    const localDecks = snapshot.decks.filter((d) => d.isLocal);
    if (localDecks.length === 0) return;

    const localCardsByDeck: Record<string, VocabCard[]> = {};
    for (const d of localDecks) {
      localCardsByDeck[d.id] = snapshot.cardsByDeck[d.id] ?? [];
    }

    const localQuizHistory = snapshot.quizHistory.filter(
      (q) => q.ownerId === 'local-guest' || q.id.startsWith('local_'),
    );

    const payload: LocalWorkspaceSnapshot = {
      decks: localDecks,
      cardsByDeck: localCardsByDeck,
      quizHistory: localQuizHistory.slice(0, 50),
      activeDeckId: localDecks.some((d) => d.id === snapshot.activeDeckId)
        ? snapshot.activeDeckId
        : localDecks[0].id,
    };

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLocalWorkspace(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getUnsyncedLocalDecks(
  snapshot: LocalWorkspaceSnapshot,
): Array<{ deck: VocabDeck; cards: VocabCard[] }> {
  const result: Array<{ deck: VocabDeck; cards: VocabCard[] }> = [];

  for (const deck of snapshot.decks) {
    if (!deck.isLocal) continue;
    const deckCards = snapshot.cardsByDeck[deck.id] ?? [];

    if (deck.id === STARTER_DECK_ID) {
      const userAddedCards = deckCards.filter((c) => !STARTER_CARD_IDS.has(c.id));
      if (userAddedCards.length > 0) {
        result.push({ deck, cards: deckCards });
      }
    } else if (deckCards.length > 0) {
      result.push({ deck, cards: deckCards });
    }
  }

  return result;
}
