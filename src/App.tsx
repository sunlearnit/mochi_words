import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { IELTS_TOPICS, STARTER_CARDS, STARTER_DECK, STARTER_DECK_ID } from './data/starterDecks';
import {
  addCardsToCloudDeck,
  createCloudDeckWithCards,
  deleteCloudCard,
  deleteCloudDeck,
  ensureUserProfile,
  fetchDeckCards,
  fetchUserDecks,
  fetchUserQuizAttempts,
  sanitizeCardInput,
  saveCloudQuizAttempt,
  updateCloudCardContent,
  updateCloudCardMastery,
  updateUserCustomTopics,
} from './services/vocabStore';
import {
  ActiveTab,
  CardMastery,
  DeckColorTheme,
  GeneratedDeckResponse,
  QuizAttempt,
  QuizMode,
  VocabCard,
  VocabDeck,
} from './types';
import { DecksView } from './components/DecksView';
import { DashboardHomeView } from './components/DashboardHomeView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FlashcardsView } from './components/FlashcardsView';
import { MiniGamesView } from './components/MiniGamesView';
import { QuizView } from './components/QuizView';
import { SideRail } from './components/SideRail';
import { EnglishAccent, WordClassKey } from './utils/studyHelpers';
import {
  clearLocalWorkspace,
  getUnsyncedLocalDecks,
  loadLocalWorkspace,
  saveLocalWorkspace,
} from './utils/localWorkspace';

function MochiWordsApp() {
  const initialLocal = useMemo(() => loadLocalWorkspace(), []);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('create');
  const [decks, setDecks] = useState<VocabDeck[]>(initialLocal.decks);
  const [cardsByDeck, setCardsByDeck] = useState<Record<string, VocabCard[]>>(
    initialLocal.cardsByDeck,
  );
  const [activeDeckId, setActiveDeckId] = useState<string>(initialLocal.activeDeckId);
  const [quizHistory, setQuizHistory] = useState<QuizAttempt[]>(initialLocal.quizHistory);
  const [accent, setAccent] = useState<EnglishAccent>('en-GB');
  const [flashcardWordClassFilter, setFlashcardWordClassFilter] = useState<'all' | WordClassKey>(
    'all',
  );
  const [addInputFocusKey, setAddInputFocusKey] = useState(0);
  const readLocalCustomTopics = (): string[] => {
    try {
      const saved = window.localStorage.getItem('mochiwords_custom_topics');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().slice(0, 60))
        : [];
    } catch {
      return [];
    }
  };

  const writeLocalCustomTopics = (topics: string[]) => {
    try {
      window.localStorage.setItem('mochiwords_custom_topics', JSON.stringify(topics));
    } catch {
      // Ignore storage quota errors
    }
  };

  const [customTopics, setCustomTopics] = useState<string[]>(() => readLocalCustomTopics());

  const allTopics = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const pushUnique = (val?: string) => {
      const clean = (val || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    };
    // Show user's custom topics first so newly created topics are immediately visible
    customTopics.forEach(pushUnique);
    IELTS_TOPICS.forEach(pushUnique);
    decks.forEach((d) => pushUnique(d.topic));
    Object.values(cardsByDeck).forEach((cards) => cards.forEach((c) => pushUnique(c.topic)));
    return list;
  }, [customTopics, decks, cardsByDeck]);

  const handleAddCustomTopic = useCallback(
    (rawTopic: string): string | null => {
      const clean = rawTopic.trim().slice(0, 60);
      if (!clean) return null;
      const existing = allTopics.find((t) => t.toLowerCase() === clean.toLowerCase());
      if (existing) return existing;
      setCustomTopics((prev) => {
        if (prev.some((t) => t.toLowerCase() === clean.toLowerCase())) return prev;
        const next = [clean, ...prev].slice(0, 30);
        writeLocalCustomTopics(next);
        if (user) {
          void updateUserCustomTopics(user.uid, next).catch((err) => {
            console.error('Failed to sync custom topic to cloud:', err);
          });
        }
        return next;
      });
      return clean;
    },
    [allTopics, user],
  );

  const handleRemoveCustomTopic = useCallback(
    (topicToRemove: string) => {
      setCustomTopics((prev) => {
        const next = prev.filter((t) => t.toLowerCase() !== topicToRemove.toLowerCase());
        writeLocalCustomTopics(next);
        if (user) {
          void updateUserCustomTopics(user.uid, next).catch((err) => {
            console.error('Failed to remove custom topic in cloud:', err);
          });
        }
        return next;
      });
    },
    [user],
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [isAddingWords, setIsAddingWords] = useState(false);
  const [isLoadingCards, setIsLoadingCards] = useState(false);
  const [isLoadingAllDecks, setIsLoadingAllDecks] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) ?? decks[0] ?? null,
    [decks, activeDeckId],
  );

  const activeCards = useMemo(
    () => (activeDeck ? cardsByDeck[activeDeck.id] ?? [] : []),
    [activeDeck, cardsByDeck],
  );

  const loadCardsForDeck = useCallback(
    async (deck: VocabDeck, uid: string | null) => {
      if (deck.isLocal || !uid) return;
      setIsLoadingCards(true);
      try {
        const fetched = await fetchDeckCards(uid, deck.id);
        setCardsByDeck((prev) => ({ ...prev, [deck.id]: fetched }));
      } finally {
        setIsLoadingCards(false);
      }
    },
    [],
  );

  const ensureAllDecksLoaded = useCallback(async () => {
    if (!user) return;
    const missing = decks.filter((d) => !d.isLocal && !cardsByDeck[d.id]);
    if (missing.length === 0) return;
    setIsLoadingAllDecks(true);
    try {
      const entries = await Promise.all(
        missing.map(async (d) => [d.id, await fetchDeckCards(user.uid, d.id)] as const),
      );
      setCardsByDeck((prev) => {
        const next = { ...prev };
        for (const [id, cards] of entries) {
          next[id] = cards;
        }
        return next;
      });
    } catch (err) {
      console.error('Failed to preload deck cards for mini games:', err);
    } finally {
      setIsLoadingAllDecks(false);
    }
  }, [user, decks, cardsByDeck]);

  useEffect(() => {
    if (activeTab === 'games') {
      void ensureAllDecksLoaded();
    }
  }, [activeTab, ensureAllDecksLoaded]);

  // Automatically persist local/guest decks, cards, and quiz history to localStorage
  useEffect(() => {
    const hasLocalDecks = decks.some((d) => d.isLocal);
    if (!hasLocalDecks) return;
    saveLocalWorkspace({ decks, cardsByDeck, quizHistory, activeDeckId });
  }, [decks, cardsByDeck, quizHistory, activeDeckId]);

  // Firebase Auth Readiness Gate, Local-to-Cloud Migration & Cloud Sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        try {
          const profile = await ensureUserProfile(nextUser.uid, nextUser.displayName || 'Learner');

          // Merge browser-saved custom topics with Google account cloud custom topics
          const localTopics = readLocalCustomTopics();
          const mergedSeen = new Set<string>();
          const mergedTopics: string[] = [];
          for (const t of [...profile.customTopics, ...localTopics]) {
            const key = t.toLowerCase();
            if (!mergedSeen.has(key)) {
              mergedSeen.add(key);
              mergedTopics.push(t);
              if (mergedTopics.length >= 30) break;
            }
          }
          setCustomTopics(mergedTopics);
          writeLocalCustomTopics(mergedTopics);
          if (mergedTopics.length !== profile.customTopics.length) {
            void updateUserCustomTopics(nextUser.uid, mergedTopics).catch((err) => {
              console.error('Failed to sync merged custom topics:', err);
            });
          }

          // Migrate any unsynced local decks/words saved in this browser into Firestore
          const localSnap = loadLocalWorkspace();
          const unsynced = getUnsyncedLocalDecks(localSnap);
          const migratedDecks: VocabDeck[] = [];
          const migratedCardsMap: Record<string, VocabCard[]> = {};

          if (unsynced.length > 0) {
            for (const entry of unsynced) {
              const created = await createCloudDeckWithCards(nextUser.uid, {
                title: entry.deck.title,
                description: entry.deck.description,
                language: entry.deck.language,
                topic: entry.deck.topic || 'General Academic',
                colorTheme: entry.deck.colorTheme,
                cards: entry.cards.map((c) => ({
                  word: c.word,
                  phonetic: c.phonetic,
                  partOfSpeech: c.partOfSpeech,
                  vietnameseMeaning: c.vietnameseMeaning,
                  topic: c.topic,
                  definition: c.definition,
                  exampleSentence: c.exampleSentence,
                  mnemonic: c.mnemonic,
                  synonyms: c.synonyms,
                  quizQuestion: c.quizQuestion,
                  distractors: c.distractors,
                })),
              });
              migratedDecks.push(created.deck);
              migratedCardsMap[created.deck.id] = created.cards;
            }
            clearLocalWorkspace();
          }

          const [cloudDecks, attempts] = await Promise.all([
            fetchUserDecks(nextUser.uid),
            fetchUserQuizAttempts(nextUser.uid),
          ]);
          setQuizHistory(attempts);

          if (cloudDecks.length > 0) {
            setDecks(cloudDecks);
            if (Object.keys(migratedCardsMap).length > 0) {
              setCardsByDeck((prev) => ({ ...prev, ...migratedCardsMap }));
              setStatusMessage(
                `Synced ${migratedDecks.length} saved local ${migratedDecks.length === 1 ? 'deck' : 'decks'} to your Google account.`,
              );
            }
            const firstDeck = migratedDecks[0] ?? cloudDecks[0];
            setActiveDeckId(firstDeck.id);
            if (!migratedCardsMap[firstDeck.id]) {
              await loadCardsForDeck(firstDeck, nextUser.uid);
            }
          } else {
            // Keep starter sample deck ready until they create or add to their first cloud deck
            setDecks([STARTER_DECK]);
            setCardsByDeck({ [STARTER_DECK_ID]: STARTER_CARDS });
            setActiveDeckId(STARTER_DECK_ID);
          }
        } catch (err) {
          console.error('Failed to sync cloud decks:', err);
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to load your saved decks right now.',
          );
        }
      } else {
        const restored = loadLocalWorkspace();
        setDecks(restored.decks);
        setCardsByDeck(restored.cardsByDeck);
        setActiveDeckId(restored.activeDeckId);
        setQuizHistory(restored.quizHistory);
      }
    });

    return unsubscribe;
  }, [loadCardsForDeck]);

  const handleSignIn = async () => {
    setErrorMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was canceled.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMessage(msg);
      }
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const handleSelectDeck = async (deckId: string) => {
    setActiveDeckId(deckId);
    const target = decks.find((d) => d.id === deckId);
    if (target && !target.isLocal && user && !cardsByDeck[deckId]) {
      await loadCardsForDeck(target, user.uid);
    }
  };

  const requestGeneratedCardsInBatches = async (
    words: string[],
    options: { deckTitle: string; targetBand: string; ieltsFocus: string; topic: string },
  ): Promise<GeneratedDeckResponse> => {
    const CHUNK_SIZE = 10;
    const MAX_CONCURRENCY = 4;
    const chunks: string[][] = [];
    for (let i = 0; i < words.length; i += CHUNK_SIZE) {
      chunks.push(words.slice(i, i + CHUNK_SIZE));
    }

    const results: Array<GeneratedDeckResponse | null> = new Array(chunks.length).fill(null);
    let completedItems = 0;
    let nextIdx = 0;

    setProgressMessage(
      chunks.length > 1
        ? `Creating ${words.length} flashcards in ${chunks.length} parallel batches...`
        : `Creating ${words.length} ${words.length === 1 ? 'flashcard' : 'flashcards'}...`,
    );

    const runWorker = async () => {
      while (nextIdx < chunks.length) {
        const current = nextIdx++;
        const chunk = chunks[current];
        const response = await fetch('/api/generate-deck', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            words: chunk,
            deckTitle: options.deckTitle,
            targetBand: options.targetBand,
            ieltsFocus: options.ieltsFocus,
            topic: options.topic,
          }),
        });

        const data = (await response.json()) as GeneratedDeckResponse & { error?: string };
        if (!response.ok) {
          throw new Error(data.error || 'Could not generate flashcards right now.');
        }

        results[current] = data;
        completedItems += chunk.length;
        if (chunks.length > 1) {
          setProgressMessage(
            `Processed ${Math.min(completedItems, words.length)} / ${words.length} words...`,
          );
        }
      }
    };

    const workerCount = Math.min(MAX_CONCURRENCY, chunks.length);
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    const allCards: GeneratedDeckResponse['cards'] = [];
    let suggestedTitle = '';
    let suggestedDescription = '';
    let detectedLanguage = `${options.targetBand} · ${options.ieltsFocus}`;

    results.forEach((res, idx) => {
      if (!res) return;
      if (idx === 0) {
        suggestedTitle = res.suggestedTitle || '';
        suggestedDescription = res.suggestedDescription || '';
        detectedLanguage = res.detectedLanguage || detectedLanguage;
      }
      if (Array.isArray(res.cards)) {
        allCards.push(...res.cards);
      }
    });

    return {
      suggestedTitle,
      suggestedDescription,
      detectedLanguage,
      cards: allCards,
    };
  };

  const handleGenerateDeck = async (params: {
    words: string[];
    deckTitle: string;
    targetBand: string;
    ieltsFocus: string;
    topic: string;
    colorTheme: DeckColorTheme;
  }) => {
    setIsGenerating(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setProgressMessage(null);

    try {
      const data = await requestGeneratedCardsInBatches(params.words, {
        deckTitle: params.deckTitle,
        targetBand: params.targetBand,
        ieltsFocus: params.ieltsFocus,
        topic: params.topic,
      });

      if (!Array.isArray(data.cards) || data.cards.length === 0) {
        throw new Error('No flashcards were generated for those words. Please try again.');
      }

      const finalTitle = params.deckTitle || data.suggestedTitle || `IELTS ${params.topic}`;
      const finalDescription =
        data.suggestedDescription || `IELTS ${params.topic} set (${data.cards.length} items).`;
      const finalFocusLabel = `${params.targetBand} · ${params.ieltsFocus}`.slice(0, 40);

      if (user) {
        const created = await createCloudDeckWithCards(user.uid, {
          title: finalTitle,
          description: finalDescription,
          language: finalFocusLabel,
          topic: params.topic,
          colorTheme: params.colorTheme,
          cards: data.cards,
        });

        setDecks((prev) => [
          created.deck,
          ...prev.filter((d) => d.id !== STARTER_DECK_ID),
        ]);
        setCardsByDeck((prev) => ({ ...prev, [created.deck.id]: created.cards }));
        setActiveDeckId(created.deck.id);
        clearLocalWorkspace();
      } else {
        const localDeckId = `local_deck_${Date.now()}`;
        const now = Date.now();
        const localCards: VocabCard[] = data.cards.map((c, idx) => ({
          id: `local_card_${now}_${idx}`,
          ownerId: 'local-guest',
          deckId: localDeckId,
          ...sanitizeCardInput(c, params.topic),
          mastery: 'new',
          reviewCount: 0,
          createdAt: now + idx,
          updatedAt: now + idx,
        }));

        const localDeck: VocabDeck = {
          id: localDeckId,
          ownerId: 'local-guest',
          title: finalTitle,
          description: finalDescription,
          language: finalFocusLabel,
          topic: params.topic,
          colorTheme: params.colorTheme,
          cardCount: localCards.length,
          masteredCount: 0,
          createdAt: now,
          updatedAt: now,
          isLocal: true,
        };

        setDecks((prev) => [localDeck, ...prev]);
        setCardsByDeck((prev) => ({ ...prev, [localDeckId]: localCards }));
        setActiveDeckId(localDeckId);
      }

      const saveTargetNote = user
        ? 'Saved to your Google account'
        : 'Saved on this browser (sign in with Google to sync across devices)';
      setStatusMessage(
        `Created "${finalTitle}" with ${data.cards.length} words & phrases. ${saveTargetNote}.`,
      );
      setActiveTab('decks');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Something went wrong while generating flashcards.',
      );
    } finally {
      setIsGenerating(false);
      setProgressMessage(null);
    }
  };

  const handleAddWordsToDeck = async (
    deck: VocabDeck,
    words: string[],
    options: { topic: string; targetBand: string; ieltsFocus: string },
  ) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setProgressMessage(null);

    // Automatically skip words that already exist in this deck
    const existingSet = new Set(
      (cardsByDeck[deck.id] ?? []).map((c) => c.word.trim().toLowerCase()),
    );
    const uniqueNewWords = words.filter((w) => !existingSet.has(w.trim().toLowerCase()));
    const skippedCount = words.length - uniqueNewWords.length;

    if (uniqueNewWords.length === 0) {
      setStatusMessage(
        `All ${words.length} words are already in "${deck.title}". Switch to "New IELTS Deck" if you want a separate deck.`,
      );
      return;
    }

    setIsAddingWords(true);
    setIsGenerating(true);
    try {
      const data = await requestGeneratedCardsInBatches(uniqueNewWords, {
        deckTitle: deck.title,
        targetBand: options.targetBand,
        ieltsFocus: options.ieltsFocus,
        topic: options.topic,
      });

      const generated = Array.isArray(data.cards) ? data.cards : [];
      if (generated.length === 0) return;

      let targetDeckId = deck.id;

      if (!deck.isLocal && user) {
        const added = await addCardsToCloudDeck(user.uid, deck, generated, options.topic);
        setCardsByDeck((prev) => ({
          ...prev,
          [deck.id]: [...(prev[deck.id] ?? []), ...added],
        }));
        setDecks((prev) =>
          prev.map((d) =>
            d.id === deck.id
              ? { ...d, cardCount: d.cardCount + added.length, updatedAt: Date.now() }
              : d,
          ),
        );
      } else if (user && deck.isLocal) {
        // Signed-in user adding to the local starter/draft deck: promote straight into Firestore!
        const existingLocalCards = (cardsByDeck[deck.id] ?? []).map((c) => ({
          word: c.word,
          phonetic: c.phonetic,
          partOfSpeech: c.partOfSpeech,
          vietnameseMeaning: c.vietnameseMeaning,
          topic: c.topic,
          definition: c.definition,
          exampleSentence: c.exampleSentence,
          mnemonic: c.mnemonic,
          synonyms: c.synonyms,
          quizQuestion: c.quizQuestion,
          distractors: c.distractors,
        }));
        const created = await createCloudDeckWithCards(user.uid, {
          title: deck.id === STARTER_DECK_ID ? `IELTS ${options.topic}` : deck.title,
          description: deck.description || `IELTS ${options.topic} vocabulary deck.`,
          language: `${options.targetBand} · ${options.ieltsFocus}`.slice(0, 40),
          topic: options.topic,
          colorTheme: deck.colorTheme,
          cards:
            deck.id === STARTER_DECK_ID ? generated : [...existingLocalCards, ...generated],
        });
        targetDeckId = created.deck.id;
        setDecks((prev) => [
          created.deck,
          ...prev.filter((d) => d.id !== deck.id && d.id !== STARTER_DECK_ID),
        ]);
        setCardsByDeck((prev) => {
          const next = { ...prev, [created.deck.id]: created.cards };
          delete next[deck.id];
          return next;
        });
        clearLocalWorkspace();
      } else {
        const now = Date.now();
        const added: VocabCard[] = generated.map((c, idx) => ({
          id: `local_card_${now}_${idx}`,
          ownerId: deck.ownerId,
          deckId: deck.id,
          ...sanitizeCardInput(c, options.topic),
          mastery: 'new',
          reviewCount: 0,
          createdAt: now + idx,
          updatedAt: now + idx,
        }));
        setCardsByDeck((prev) => ({
          ...prev,
          [deck.id]: [...(prev[deck.id] ?? []), ...added],
        }));
        setDecks((prev) =>
          prev.map((d) =>
            d.id === deck.id
              ? { ...d, cardCount: d.cardCount + added.length, updatedAt: Date.now() }
              : d,
          ),
        );
      }

      setActiveDeckId(targetDeckId);
      const skipNote = skippedCount > 0 ? ` (skipped ${skippedCount} already in deck)` : '';
      const saveTargetNote = user
        ? 'Saved to your Google account'
        : 'Saved on this browser (sign in with Google to sync across devices)';
      setStatusMessage(
        `Added ${generated.length} ${generated.length === 1 ? 'item' : 'items'} under "${options.topic}"${skipNote}. ${saveTargetNote}.`,
      );
      setActiveTab('decks');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to add words right now.');
    } finally {
      setIsAddingWords(false);
      setIsGenerating(false);
      setProgressMessage(null);
    }
  };

  const handleRateCard = async (card: VocabCard, mastery: CardMastery) => {
    const deck = decks.find((d) => d.id === card.deckId);
    if (!deck) return;

    const existingList = cardsByDeck[deck.id] ?? [];
    const nextReviewCount = card.reviewCount + 1;
    const updatedList = existingList.map((c) =>
      c.id === card.id ? { ...c, mastery, reviewCount: nextReviewCount, updatedAt: Date.now() } : c,
    );
    const nextMasteredCount = updatedList.filter((c) => c.mastery === 'mastered').length;

    setCardsByDeck((prev) => ({ ...prev, [deck.id]: updatedList }));
    setDecks((prev) =>
      prev.map((d) =>
        d.id === deck.id
          ? { ...d, masteredCount: nextMasteredCount, updatedAt: Date.now() }
          : d,
      ),
    );

    if (!deck.isLocal && user) {
      await updateCloudCardMastery(
        deck.id,
        card.id,
        mastery,
        nextReviewCount,
        nextMasteredCount,
        updatedList.length,
      );
    }
  };

  const handleUpdateCard = async (
    deck: VocabDeck,
    card: VocabCard,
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
  ) => {
    setCardsByDeck((prev) => ({
      ...prev,
      [deck.id]: (prev[deck.id] ?? []).map((c) =>
        c.id === card.id ? { ...c, ...updates, updatedAt: Date.now() } : c,
      ),
    }));

    if (!deck.isLocal && user) {
      await updateCloudCardContent(deck.id, card.id, updates);
    }
  };

  const handleDeleteCard = async (deck: VocabDeck, card: VocabCard) => {
    const remaining = (cardsByDeck[deck.id] ?? []).filter((c) => c.id !== card.id);
    const nextMasteredCount = remaining.filter((c) => c.mastery === 'mastered').length;

    setCardsByDeck((prev) => ({ ...prev, [deck.id]: remaining }));
    setDecks((prev) =>
      prev.map((d) =>
        d.id === deck.id
          ? {
              ...d,
              cardCount: remaining.length,
              masteredCount: nextMasteredCount,
              updatedAt: Date.now(),
            }
          : d,
      ),
    );

    if (!deck.isLocal && user) {
      await deleteCloudCard(deck.id, card.id, remaining.length, nextMasteredCount);
    }
  };

  const handleDeleteDeck = async (deck: VocabDeck) => {
    const remainingDecks = decks.filter((d) => d.id !== deck.id);
    setDecks(remainingDecks);
    setCardsByDeck((prev) => {
      const next = { ...prev };
      delete next[deck.id];
      return next;
    });
    if (activeDeckId === deck.id && remainingDecks[0]) {
      setActiveDeckId(remainingDecks[0].id);
      if (!remainingDecks[0].isLocal && user && !cardsByDeck[remainingDecks[0].id]) {
        await loadCardsForDeck(remainingDecks[0], user.uid);
      }
    }

    if (!deck.isLocal && user) {
      await deleteCloudDeck(user.uid, deck.id);
    } else if (deck.isLocal && remainingDecks.every((d) => !d.isLocal)) {
      clearLocalWorkspace();
    }
  };

  const handleCompleteQuiz = async (result: {
    deck: VocabDeck;
    mode: QuizMode;
    score: number;
    totalQuestions: number;
  }) => {
    if (!result.deck.isLocal && user) {
      const saved = await saveCloudQuizAttempt(user.uid, {
        deckId: result.deck.id,
        deckTitle: result.deck.title,
        mode: result.mode,
        score: result.score,
        totalQuestions: result.totalQuestions,
      });
      setQuizHistory((prev) => [saved, ...prev]);
    } else {
      const localAttempt: QuizAttempt = {
        id: `local_attempt_${Date.now()}`,
        ownerId: 'local-guest',
        deckId: result.deck.id,
        deckTitle: result.deck.title,
        mode: result.mode,
        score: result.score,
        totalQuestions: result.totalQuestions,
        createdAt: Date.now(),
      };
      setQuizHistory((prev) => [localAttempt, ...prev]);
    }
  };

  const openDeckInTab = async (deckId: string, tab: ActiveTab, wordClass?: WordClassKey) => {
    await handleSelectDeck(deckId);
    if (tab === 'flashcards') {
      setFlashcardWordClassFilter(wordClass ?? 'all');
    }
    setActiveTab(tab);
  };

  const handleQuickAddWords = () => {
    setActiveTab('create');
    setAddInputFocusKey((k) => k + 1);
  };

  const learnerName = user?.displayName?.split(' ')[0] || 'Scholar';

  return (
    <div className="min-h-screen bg-[#DCEFD3] text-[#1A1C1A] p-0 lg:p-5 flex items-stretch justify-center">
      <div className="w-full max-w-[1440px] bg-white lg:rounded-[32px] lg:border lg:border-[#D3E5C8] lg:shadow-[0_24px_60px_rgba(32,54,24,0.08)] flex flex-col lg:flex-row overflow-hidden min-h-screen lg:min-h-[calc(100vh-2.5rem)]">
        <SideRail
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (tab === 'flashcards') setFlashcardWordClassFilter('all');
            setActiveTab(tab);
          }}
          onQuickAddWords={handleQuickAddWords}
          user={user}
          authReady={authReady}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />

        <div className="flex-1 min-w-0 flex flex-col bg-white">
          <main className="flex-1 w-full px-4 sm:px-7 lg:px-9 py-6 lg:py-8 overflow-y-auto">
            {activeTab === 'create' && (
              <DashboardHomeView
                userName={learnerName}
                decks={decks}
                activeDeck={activeDeck}
                activeCards={activeCards}
                quizHistory={quizHistory}
                accent={accent}
                onChangeAccent={setAccent}
                isGenerating={isGenerating}
                errorMessage={errorMessage}
                statusMessage={statusMessage}
                progressMessage={progressMessage}
                onDismissMessages={() => {
                  setErrorMessage(null);
                  setStatusMessage(null);
                }}
                onSelectDeck={(id) => void handleSelectDeck(id)}
                onGenerateDeck={handleGenerateDeck}
                onAddWordsToDeck={handleAddWordsToDeck}
                onOpenFlashcards={(id, wordClass) =>
                  void openDeckInTab(id, 'flashcards', wordClass)
                }
                onOpenQuiz={(id) => void openDeckInTab(id, 'quiz')}
                onOpenDecks={() => setActiveTab('decks')}
                addInputFocusKey={addInputFocusKey}
                allTopics={allTopics}
                customTopics={customTopics}
                onAddCustomTopic={handleAddCustomTopic}
                onRemoveCustomTopic={handleRemoveCustomTopic}
              />
            )}

            {activeTab === 'decks' && (
              <DecksView
                decks={decks}
                activeDeck={activeDeck}
                cards={activeCards}
                quizHistory={quizHistory}
                accent={accent}
                allTopics={allTopics}
                customTopics={customTopics}
                onAddCustomTopic={handleAddCustomTopic}
                onRemoveCustomTopic={handleRemoveCustomTopic}
                isLoadingCards={isLoadingCards}
                isAddingWords={isAddingWords}
                errorMessage={errorMessage}
                statusMessage={statusMessage}
                progressMessage={progressMessage}
                onDismissMessages={() => {
                  setErrorMessage(null);
                  setStatusMessage(null);
                }}
                onSelectDeck={(id) => void handleSelectDeck(id)}
                onOpenFlashcards={(id) => void openDeckInTab(id, 'flashcards')}
                onOpenQuiz={(id) => void openDeckInTab(id, 'quiz')}
                onDeleteDeck={handleDeleteDeck}
                onDeleteCard={handleDeleteCard}
                onUpdateCard={handleUpdateCard}
                onAddWordsToDeck={handleAddWordsToDeck}
                onGoCreate={handleQuickAddWords}
              />
            )}

            {activeTab === 'flashcards' && (
              <FlashcardsView
                decks={decks}
                activeDeck={activeDeck}
                cards={activeCards}
                accent={accent}
                onChangeAccent={setAccent}
                initialWordClass={flashcardWordClassFilter}
                isLoadingCards={isLoadingCards}
                onSelectDeck={(id) => void handleSelectDeck(id)}
                onRateCard={handleRateCard}
                onStartQuiz={() => setActiveTab('quiz')}
                onAddMoreWords={() => setActiveTab('decks')}
                onGoCreate={handleQuickAddWords}
              />
            )}

            {activeTab === 'quiz' && (
              <QuizView
                decks={decks}
                activeDeck={activeDeck}
                cards={activeCards}
                accent={accent}
                isLoadingCards={isLoadingCards}
                onSelectDeck={(id) => void handleSelectDeck(id)}
                onCompleteQuiz={handleCompleteQuiz}
                onOpenFlashcards={() => setActiveTab('flashcards')}
                onGoCreate={handleQuickAddWords}
              />
            )}

            {activeTab === 'games' && (
              <MiniGamesView
                decks={decks}
                cardsByDeck={cardsByDeck}
                activeDeckId={activeDeck?.id ?? ''}
                accent={accent}
                isLoadingAllDecks={isLoadingAllDecks}
                onSelectDeck={(id) => void handleSelectDeck(id)}
                onRateCard={handleRateCard}
                onGoCreate={handleQuickAddWords}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MochiWordsApp />
    </ErrorBoundary>
  );
}
