import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Gamepad2,
  Heart,
  HelpCircle,
  Layers,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import { APP_IMAGES } from '../data/starterDecks';
import { CardMastery, VocabCard, VocabDeck } from '../types';
import {
  AdaptiveGameMode,
  AdaptiveMemoryMap,
  buildSmartDistractors,
  getCardMemory,
  loadAdaptiveMemory,
  recordCardOutcome,
  requeueMissedCard,
  selectAdaptiveCards,
} from '../utils/adaptiveLearning';
import {
  playClickSound,
  playCorrectSound,
  playVictorySound,
  playWrongSound,
} from '../utils/gameAudio';
import {
  EnglishAccent,
  normalizeWordClass,
  shuffleArray,
  speakText,
  WORD_CLASS_META,
} from '../utils/studyHelpers';
import { StoryImage } from './StoryImage';

export type MiniGameId = AdaptiveGameMode;
type StudyStatusFilter = 'all' | 'studying' | 'mastered';
type GamePhase = 'LOBBY' | 'PLAYING' | 'SUMMARY';

interface MiniGamesViewProps {
  decks: VocabDeck[];
  cardsByDeck: Record<string, VocabCard[]>;
  activeDeckId: string;
  accent: EnglishAccent;
  isLoadingAllDecks: boolean;
  onSelectDeck: (deckId: string) => void;
  onRateCard: (card: VocabCard, mastery: CardMastery) => Promise<void>;
  onGoCreate: () => void;
}

interface HighScores {
  'pair-match': number;
  'speed-sprint': number;
  'word-builder': number;
}

interface RoundSummary {
  gameId: MiniGameId;
  score: number;
  isNewBest: boolean;
  correctCount: number;
  totalAttempts: number;
  bestStreak: number;
  elapsedSeconds: number;
  practicedCards: VocabCard[];
  missedCardIds: string[];
  autoPromotedIds: string[];
  autoDemotedIds: string[];
}

interface QueuedCard {
  card: VocabCard;
  isRetry: boolean;
}

const SCORES_STORAGE_KEY = 'mochiwords_minigame_scores_v1';

function loadHighScores(): HighScores {
  const defaults: HighScores = { 'pair-match': 0, 'speed-sprint': 0, 'word-builder': 0 };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(SCORES_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<HighScores>;
    return {
      'pair-match': typeof parsed['pair-match'] === 'number' ? parsed['pair-match'] : 0,
      'speed-sprint': typeof parsed['speed-sprint'] === 'number' ? parsed['speed-sprint'] : 0,
      'word-builder': typeof parsed['word-builder'] === 'number' ? parsed['word-builder'] : 0,
    };
  } catch {
    return defaults;
  }
}

function saveHighScores(scores: HighScores): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SCORES_STORAGE_KEY, JSON.stringify(scores));
  } catch {
    // Ignore storage quota errors
  }
}

function getCardMeaning(card: VocabCard): string {
  const vi = card.vietnameseMeaning?.trim();
  if (vi) return vi;
  return card.definition?.trim() || 'Meaning unavailable';
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface ScrambleToken {
  id: string;
  label: string;
}

function buildScrambleTokens(word: string): {
  mode: 'letters' | 'words';
  target: string[];
  pool: ScrambleToken[];
} {
  const clean = word.trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const tokens = words.map((w, idx) => ({ id: `tok-${idx}-${w}`, label: w }));
    let shuffled = shuffleArray(tokens);
    if (tokens.length > 1 && shuffled.every((t, i) => t.label === words[i])) {
      shuffled = [...shuffled.slice(1), shuffled[0]];
    }
    return { mode: 'words', target: words, pool: shuffled };
  }

  const chars = Array.from(clean);
  const tokens = chars.map((ch, idx) => ({ id: `ch-${idx}-${ch}`, label: ch }));
  let shuffled = shuffleArray(tokens);
  if (tokens.length > 1 && shuffled.every((t, i) => t.label === chars[i])) {
    shuffled = [...shuffled.slice(1), shuffled[0]];
  }
  return { mode: 'letters', target: chars, pool: shuffled };
}

export function MiniGamesView({
  decks,
  cardsByDeck,
  activeDeckId,
  accent,
  isLoadingAllDecks,
  onRateCard,
  onGoCreate,
}: MiniGamesViewProps) {
  // ---- Filters (Deck, Topic, Study Status) ----
  const [deckFilter, setDeckFilter] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StudyStatusFilter>('all');

  // ---- Adaptive Learning Engine State ----
  const [adaptiveMode, setAdaptiveMode] = useState(true);
  const [autoMastery, setAutoMastery] = useState(true);
  const memoryRef = useRef<AdaptiveMemoryMap>(loadAdaptiveMemory());
  const [memoryVersion, setMemoryVersion] = useState(0);
  const roundAutoPromotedRef = useRef<string[]>([]);
  const roundAutoDemotedRef = useRef<string[]>([]);

  // ---- Global Game State Machine ----
  const [phase, setPhase] = useState<GamePhase>('LOBBY');
  const [selectedGame, setSelectedGame] = useState<MiniGameId>('pair-match');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [highScores, setHighScores] = useState<HighScores>(() => loadHighScores());
  const [summary, setSummary] = useState<RoundSummary | null>(null);
  const [ratingBusyId, setRatingBusyId] = useState<string | null>(null);

  // ---- Shared Play Metrics ----
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  // ---- Game 1: Pair Match State ----
  const [matchWordCards, setMatchWordCards] = useState<VocabCard[]>([]);
  const [matchMeaningCards, setMatchMeaningCards] = useState<VocabCard[]>([]);
  const [selectedWordId, setSelectedWordId] = useState<string | null>(null);
  const [selectedMeaningId, setSelectedMeaningId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [wrongPair, setWrongPair] = useState<{ wordId: string; meaningId: string } | null>(null);
  const [matchAttempts, setMatchAttempts] = useState(0);
  const [matchMissedIds, setMatchMissedIds] = useState<string[]>([]);
  const matchTimeoutRef = useRef<number | null>(null);

  // ---- Game 2: Lightning Sprint State ----
  const [sprintTimeLeft, setSprintTimeLeft] = useState(60);
  const [sprintLives, setSprintLives] = useState(3);
  const [sprintQueue, setSprintQueue] = useState<QueuedCard[]>([]);
  const [sprintIdx, setSprintIdx] = useState(0);
  const [sprintOptions, setSprintOptions] = useState<string[]>([]);
  const [sprintCorrectOption, setSprintCorrectOption] = useState('');
  const [sprintFeedback, setSprintFeedback] = useState<{
    chosen: string;
    correct: string;
    isRight: boolean;
    requeued: boolean;
  } | null>(null);
  const [sprintCorrectCount, setSprintCorrectCount] = useState(0);
  const [sprintTotalCount, setSprintTotalCount] = useState(0);
  const [sprintPracticed, setSprintPracticed] = useState<VocabCard[]>([]);
  const [sprintMissedIds, setSprintMissedIds] = useState<string[]>([]);
  const sprintNextTimeoutRef = useRef<number | null>(null);

  // ---- Game 3: Word Builder State ----
  const [builderQueue, setBuilderQueue] = useState<QueuedCard[]>([]);
  const [builderIdx, setBuilderIdx] = useState(0);
  const [builderMode, setBuilderMode] = useState<'letters' | 'words'>('letters');
  const [builderTarget, setBuilderTarget] = useState<string[]>([]);
  const [builderPool, setBuilderPool] = useState<ScrambleToken[]>([]);
  const [builderPickedIds, setBuilderPickedIds] = useState<string[]>([]);
  const [builderStatus, setBuilderStatus] = useState<'idle' | 'correct' | 'wrong' | 'skipped'>(
    'idle',
  );
  const [builderHintsUsed, setBuilderHintsUsed] = useState(0);
  const [builderCorrectCount, setBuilderCorrectCount] = useState(0);
  const [builderMissedIds, setBuilderMissedIds] = useState<string[]>([]);
  const [builderRequeuedIds, setBuilderRequeuedIds] = useState<string[]>([]);
  const builderTimeoutRef = useRef<number | null>(null);

  // Aggregate all cards across decks
  const allCards = useMemo(() => {
    const list: VocabCard[] = [];
    for (const d of decks) {
      const deckCards = cardsByDeck[d.id] ?? [];
      list.push(...deckCards);
    }
    return list;
  }, [decks, cardsByDeck]);

  // Cards after Deck filter
  const deckScopedCards = useMemo(() => {
    if (deckFilter === 'all') return allCards;
    return cardsByDeck[deckFilter] ?? [];
  }, [allCards, cardsByDeck, deckFilter]);

  // Available topics in the currently selected deck scope
  const availableTopics = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of deckScopedCards) {
      const t = (c.topic || 'General Academic').trim();
      map.set(t, (map.get(t) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [deckScopedCards]);

  // Reset topic filter if chosen topic doesn't exist in newly selected deck
  useEffect(() => {
    if (
      topicFilter !== 'all' &&
      !availableTopics.some(([t]) => t.toLowerCase() === topicFilter.toLowerCase())
    ) {
      setTopicFilter('all');
    }
  }, [availableTopics, topicFilter]);

  // Cards after Deck + Topic filter
  const topicScopedCards = useMemo(() => {
    if (topicFilter === 'all') return deckScopedCards;
    return deckScopedCards.filter(
      (c) => (c.topic || 'General Academic').trim().toLowerCase() === topicFilter.toLowerCase(),
    );
  }, [deckScopedCards, topicFilter]);

  const statusCounts = useMemo(() => {
    let studying = 0;
    let mastered = 0;
    for (const c of topicScopedCards) {
      if (c.mastery === 'mastered') mastered++;
      else studying++;
    }
    return { all: topicScopedCards.length, studying, mastered };
  }, [topicScopedCards]);

  // Final filtered word pool for playing
  const filteredCards = useMemo(() => {
    if (statusFilter === 'all') return topicScopedCards;
    if (statusFilter === 'mastered') {
      return topicScopedCards.filter((c) => c.mastery === 'mastered');
    }
    return topicScopedCards.filter((c) => c.mastery !== 'mastered');
  }, [topicScopedCards, statusFilter]);

  // Adaptive pool insight: how many words are currently weak/unseen in this filter
  const priorityWordCount = useMemo(() => {
    void memoryVersion;
    const mem = memoryRef.current;
    return filteredCards.filter((c) => {
      const stats = getCardMemory(mem, c);
      return stats.mistakes > 0 || c.mastery === 'new' || stats.strength < 1.5;
    }).length;
  }, [filteredCards, memoryVersion]);

  // Apply adaptive outcome + optional auto-mastery sync to Firestore/localStorage
  const trackAdaptiveOutcome = useCallback(
    (card: VocabCard, params: { isCorrect: boolean; mode: MiniGameId; usedHint?: boolean }) => {
      const result = recordCardOutcome(memoryRef.current, card, params);
      memoryRef.current = result.nextMap;
      setMemoryVersion((v) => v + 1);

      if (autoMastery && result.recommendedMastery && result.recommendedMastery !== card.mastery) {
        if (result.wasPromotedToMastered && !roundAutoPromotedRef.current.includes(card.id)) {
          roundAutoPromotedRef.current.push(card.id);
        }
        if (result.wasDemotedToStudying && !roundAutoDemotedRef.current.includes(card.id)) {
          roundAutoDemotedRef.current.push(card.id);
        }
        void onRateCard(card, result.recommendedMastery).catch((err) => {
          console.error('Auto-mastery update failed:', err);
        });
      }
    },
    [autoMastery, onRateCard],
  );

  // Clear pending timers on unmount or phase change
  const clearGameTimers = useCallback(() => {
    if (matchTimeoutRef.current !== null) {
      window.clearTimeout(matchTimeoutRef.current);
      matchTimeoutRef.current = null;
    }
    if (sprintNextTimeoutRef.current !== null) {
      window.clearTimeout(sprintNextTimeoutRef.current);
      sprintNextTimeoutRef.current = null;
    }
    if (builderTimeoutRef.current !== null) {
      window.clearTimeout(builderTimeoutRef.current);
      builderTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearGameTimers();
  }, [clearGameTimers]);

  // Finish game & persist local high score
  const finishGame = useCallback(
    (payload: Omit<RoundSummary, 'isNewBest' | 'autoPromotedIds' | 'autoDemotedIds'>) => {
      clearGameTimers();
      if (soundEnabled) playVictorySound();

      // Deduplicate practiced cards in summary
      const seenIds = new Set<string>();
      const uniquePracticed: VocabCard[] = [];
      for (const c of payload.practicedCards) {
        if (!seenIds.has(c.id)) {
          seenIds.add(c.id);
          uniquePracticed.push(c);
        }
      }

      const promoted = [...roundAutoPromotedRef.current];
      const demoted = [...roundAutoDemotedRef.current];

      setHighScores((prev) => {
        const isNewBest = payload.score > prev[payload.gameId];
        const next = isNewBest ? { ...prev, [payload.gameId]: payload.score } : prev;
        if (isNewBest) saveHighScores(next);
        setSummary({
          ...payload,
          practicedCards: uniquePracticed,
          isNewBest,
          autoPromotedIds: promoted,
          autoDemotedIds: demoted,
        });
        return next;
      });
      setPhase('SUMMARY');
    },
    [clearGameTimers, soundEnabled],
  );

  // Elapsed timer for Pair Match & Word Builder
  useEffect(() => {
    if (phase !== 'PLAYING' || isPaused) return;
    if (selectedGame === 'speed-sprint') return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, isPaused, selectedGame]);

  // Countdown timer for Lightning Sprint
  useEffect(() => {
    if (phase !== 'PLAYING' || isPaused || selectedGame !== 'speed-sprint') return;
    const id = window.setInterval(() => {
      setSprintTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, isPaused, selectedGame]);

  // End Lightning Sprint when countdown reaches 0
  useEffect(() => {
    if (phase === 'PLAYING' && selectedGame === 'speed-sprint' && sprintTimeLeft === 0) {
      finishGame({
        gameId: 'speed-sprint',
        score,
        correctCount: sprintCorrectCount,
        totalAttempts: Math.max(1, sprintTotalCount),
        bestStreak,
        elapsedSeconds: 60,
        practicedCards: sprintPracticed,
        missedCardIds: sprintMissedIds,
      });
    }
  }, [
    phase,
    selectedGame,
    sprintTimeLeft,
    finishGame,
    score,
    sprintCorrectCount,
    sprintTotalCount,
    bestStreak,
    sprintPracticed,
    sprintMissedIds,
  ]);

  // Helper: build 4 smart same-class/same-topic options for Lightning Sprint
  const prepareSprintQuestion = useCallback(
    (card: VocabCard, sourcePool: VocabCard[]) => {
      const correctMeaning = getCardMeaning(card);
      const distractors = adaptiveMode
        ? buildSmartDistractors(card, sourcePool, getCardMeaning, 3)
        : shuffleArray(
            sourcePool
              .filter((c) => c.id !== card.id)
              .map((c) => getCardMeaning(c))
              .filter((m) => m.toLowerCase() !== correctMeaning.toLowerCase()),
          ).slice(0, 3);

      setSprintCorrectOption(correctMeaning);
      setSprintOptions(shuffleArray([correctMeaning, ...distractors]));
      setSprintFeedback(null);
    },
    [adaptiveMode],
  );

  // Helper: setup a Word Builder round
  const setupBuilderRound = useCallback((card: VocabCard) => {
    const built = buildScrambleTokens(card.word);
    setBuilderMode(built.mode);
    setBuilderTarget(built.target);
    setBuilderPool(built.pool);
    setBuilderPickedIds([]);
    setBuilderStatus('idle');
    setBuilderHintsUsed(0);
  }, []);

  // ---- Start any of the 3 Mini Games ----
  const startGame = useCallback(
    (gameId: MiniGameId) => {
      const minRequired = gameId === 'word-builder' ? 1 : 2;
      if (filteredCards.length < minRequired) return;

      clearGameTimers();
      roundAutoPromotedRef.current = [];
      roundAutoDemotedRef.current = [];
      setSelectedGame(gameId);
      setSummary(null);
      setScore(0);
      setStreak(0);
      setBestStreak(0);
      setElapsedSeconds(0);
      setIsPaused(false);

      const interleaveMastered = statusFilter === 'all';
      const pickCards = (count: number): VocabCard[] =>
        adaptiveMode
          ? selectAdaptiveCards(filteredCards, count, memoryRef.current, { interleaveMastered })
          : shuffleArray(filteredCards).slice(0, Math.min(count, filteredCards.length));

      if (gameId === 'pair-match') {
        const roundCards = pickCards(Math.min(6, filteredCards.length));
        setMatchWordCards(shuffleArray(roundCards));
        setMatchMeaningCards(shuffleArray(roundCards));
        setSelectedWordId(null);
        setSelectedMeaningId(null);
        setMatchedIds([]);
        setWrongPair(null);
        setMatchAttempts(0);
        setMatchMissedIds([]);
        setPhase('PLAYING');
        return;
      }

      if (gameId === 'speed-sprint') {
        const ordered = pickCards(filteredCards.length);
        const queue: QueuedCard[] = ordered.map((card) => ({ card, isRetry: false }));
        setSprintTimeLeft(60);
        setSprintLives(3);
        setSprintQueue(queue);
        setSprintIdx(0);
        setSprintCorrectCount(0);
        setSprintTotalCount(0);
        setSprintPracticed([]);
        setSprintMissedIds([]);
        prepareSprintQuestion(queue[0].card, allCards.length >= 4 ? allCards : filteredCards);
        setPhase('PLAYING');
        return;
      }

      // Word Builder
      const roundCards = pickCards(Math.min(8, filteredCards.length));
      const queue: QueuedCard[] = roundCards.map((card) => ({ card, isRetry: false }));
      setBuilderQueue(queue);
      setBuilderIdx(0);
      setBuilderCorrectCount(0);
      setBuilderMissedIds([]);
      setBuilderRequeuedIds([]);
      setupBuilderRound(queue[0].card);
      setPhase('PLAYING');
    },
    [
      filteredCards,
      allCards,
      statusFilter,
      adaptiveMode,
      clearGameTimers,
      prepareSprintQuestion,
      setupBuilderRound,
    ],
  );

  // ---- Game 1: Pair Match Logic ----
  const evaluatePair = useCallback(
    (wordId: string, meaningId: string) => {
      setMatchAttempts((a) => a + 1);
      const wordCard = matchWordCards.find((c) => c.id === wordId);

      if (wordId === meaningId) {
        const nextStreak = streak + 1;
        const gained = 100 + Math.min(nextStreak - 1, 5) * 25;
        const nextScore = score + gained;
        const nextBestStreak = Math.max(bestStreak, nextStreak);
        const nextMatched = [...matchedIds, wordId];

        if (wordCard) {
          trackAdaptiveOutcome(wordCard, { isCorrect: true, mode: 'pair-match' });
        }

        if (soundEnabled) playCorrectSound(nextStreak);
        setStreak(nextStreak);
        setBestStreak(nextBestStreak);
        setScore(nextScore);
        setMatchedIds(nextMatched);
        setSelectedWordId(null);
        setSelectedMeaningId(null);
        setWrongPair(null);

        if (nextMatched.length >= matchWordCards.length) {
          const speedBonus = Math.max(0, 120 - elapsedSeconds * 2);
          const finalScore = nextScore + speedBonus;
          setScore(finalScore);
          matchTimeoutRef.current = window.setTimeout(() => {
            finishGame({
              gameId: 'pair-match',
              score: finalScore,
              correctCount: matchWordCards.length,
              totalAttempts: matchAttempts + 1,
              bestStreak: nextBestStreak,
              elapsedSeconds,
              practicedCards: matchWordCards,
              missedCardIds: matchMissedIds,
            });
          }, 320);
        }
      } else {
        if (wordCard) {
          trackAdaptiveOutcome(wordCard, { isCorrect: false, mode: 'pair-match' });
        }
        if (soundEnabled) playWrongSound();
        setStreak(0);
        setWrongPair({ wordId, meaningId });
        setMatchMissedIds((prev) => (prev.includes(wordId) ? prev : [...prev, wordId]));
        matchTimeoutRef.current = window.setTimeout(() => {
          setWrongPair(null);
          setSelectedWordId(null);
          setSelectedMeaningId(null);
        }, 420);
      }
    },
    [
      streak,
      score,
      bestStreak,
      matchedIds,
      soundEnabled,
      matchWordCards,
      elapsedSeconds,
      matchAttempts,
      matchMissedIds,
      finishGame,
      trackAdaptiveOutcome,
    ],
  );

  const handlePickWordTile = (cardId: string) => {
    if (matchedIds.includes(cardId) || wrongPair) return;
    if (soundEnabled) playClickSound();
    if (selectedWordId === cardId) {
      setSelectedWordId(null);
      return;
    }
    setSelectedWordId(cardId);
    if (selectedMeaningId) {
      evaluatePair(cardId, selectedMeaningId);
    }
  };

  const handlePickMeaningTile = (cardId: string) => {
    if (matchedIds.includes(cardId) || wrongPair) return;
    if (soundEnabled) playClickSound();
    if (selectedMeaningId === cardId) {
      setSelectedMeaningId(null);
      return;
    }
    setSelectedMeaningId(cardId);
    if (selectedWordId) {
      evaluatePair(selectedWordId, cardId);
    }
  };

  // ---- Game 2: Lightning Sprint Answer Handler ----
  const currentSprintEntry = sprintQueue[sprintIdx] ?? null;
  const currentSprintCard = currentSprintEntry?.card ?? null;

  const handleSprintAnswer = useCallback(
    (option: string) => {
      if (!currentSprintCard || sprintFeedback || isPaused) return;
      const isRight = option.toLowerCase() === sprintCorrectOption.toLowerCase();
      const nextTotal = sprintTotalCount + 1;
      const nextPracticed = sprintPracticed.some((c) => c.id === currentSprintCard.id)
        ? sprintPracticed
        : [...sprintPracticed, currentSprintCard];

      trackAdaptiveOutcome(currentSprintCard, { isCorrect: isRight, mode: 'speed-sprint' });

      let nextScore = score;
      let nextCorrect = sprintCorrectCount;
      let nextBestStreak = bestStreak;
      let nextLives = sprintLives;
      let nextMissed = sprintMissedIds;
      let updatedQueue = sprintQueue;
      let requeued = false;

      if (isRight) {
        const nextStreak = streak + 1;
        nextScore = score + 100 + Math.min(nextStreak - 1, 6) * 30;
        nextCorrect = sprintCorrectCount + 1;
        nextBestStreak = Math.max(bestStreak, nextStreak);
        setStreak(nextStreak);
        setBestStreak(nextBestStreak);
        setScore(nextScore);
        setSprintCorrectCount(nextCorrect);
        if (soundEnabled) playCorrectSound(nextStreak);
      } else {
        nextLives = sprintLives - 1;
        nextMissed = sprintMissedIds.includes(currentSprintCard.id)
          ? sprintMissedIds
          : [...sprintMissedIds, currentSprintCard.id];
        setStreak(0);
        setSprintLives(nextLives);
        setSprintMissedIds(nextMissed);
        if (soundEnabled) playWrongSound();

        // Adaptive In-Round Error Re-queue: bring missed word back 3 turns later
        if (adaptiveMode && nextLives > 0) {
          updatedQueue = requeueMissedCard(sprintQueue, sprintIdx, currentSprintCard, 3);
          requeued = updatedQueue.length > sprintQueue.length;
          if (requeued) setSprintQueue(updatedQueue);
        }
      }

      setSprintFeedback({ chosen: option, correct: sprintCorrectOption, isRight, requeued });
      setSprintTotalCount(nextTotal);
      setSprintPracticed(nextPracticed);

      sprintNextTimeoutRef.current = window.setTimeout(() => {
        if (nextLives <= 0) {
          finishGame({
            gameId: 'speed-sprint',
            score: nextScore,
            correctCount: nextCorrect,
            totalAttempts: nextTotal,
            bestStreak: nextBestStreak,
            elapsedSeconds: 60 - sprintTimeLeft,
            practicedCards: nextPracticed,
            missedCardIds: nextMissed,
          });
          return;
        }

        const nextIndex = sprintIdx + 1;
        if (nextIndex < updatedQueue.length) {
          setSprintIdx(nextIndex);
          prepareSprintQuestion(
            updatedQueue[nextIndex].card,
            allCards.length >= 4 ? allCards : filteredCards,
          );
        } else {
          // Rebuild adaptive queue for continuous 60s sprint
          const refreshed = (
            adaptiveMode
              ? selectAdaptiveCards(filteredCards, filteredCards.length, memoryRef.current, {
                  interleaveMastered: statusFilter === 'all',
                })
              : shuffleArray(filteredCards)
          ).map((card) => ({ card, isRetry: false }));
          setSprintQueue(refreshed);
          setSprintIdx(0);
          prepareSprintQuestion(
            refreshed[0].card,
            allCards.length >= 4 ? allCards : filteredCards,
          );
        }
      }, 520);
    },
    [
      currentSprintCard,
      sprintFeedback,
      isPaused,
      sprintCorrectOption,
      sprintTotalCount,
      sprintPracticed,
      score,
      sprintCorrectCount,
      bestStreak,
      sprintLives,
      sprintMissedIds,
      streak,
      soundEnabled,
      sprintTimeLeft,
      sprintIdx,
      sprintQueue,
      allCards,
      filteredCards,
      adaptiveMode,
      statusFilter,
      finishGame,
      prepareSprintQuestion,
      trackAdaptiveOutcome,
    ],
  );

  // Keyboard shortcuts (1-4) for Lightning Sprint
  useEffect(() => {
    if (phase !== 'PLAYING' || selectedGame !== 'speed-sprint' || isPaused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0 && sprintOptions[idx]) {
        e.preventDefault();
        handleSprintAnswer(sprintOptions[idx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, selectedGame, isPaused, sprintOptions, handleSprintAnswer]);

  // ---- Game 3: Word Builder Logic ----
  const currentBuilderEntry = builderQueue[builderIdx] ?? null;
  const currentBuilderCard = currentBuilderEntry?.card ?? null;

  const advanceBuilder = useCallback(
    (
      queueToUse: QueuedCard[],
      nextScore: number,
      nextCorrect: number,
      nextBestStreak: number,
      nextMissed: string[],
    ) => {
      const nextIndex = builderIdx + 1;
      if (nextIndex >= queueToUse.length) {
        finishGame({
          gameId: 'word-builder',
          score: nextScore,
          correctCount: nextCorrect,
          totalAttempts: queueToUse.length,
          bestStreak: nextBestStreak,
          elapsedSeconds,
          practicedCards: queueToUse.map((q) => q.card),
          missedCardIds: nextMissed,
        });
      } else {
        setBuilderIdx(nextIndex);
        setupBuilderRound(queueToUse[nextIndex].card);
      }
    },
    [builderIdx, elapsedSeconds, finishGame, setupBuilderRound],
  );

  const handleBuilderPickToken = useCallback(
    (tokenId: string) => {
      if (builderStatus !== 'idle' || !currentBuilderCard) return;
      if (builderPickedIds.includes(tokenId)) return;

      const nextPicked = [...builderPickedIds, tokenId];
      setBuilderPickedIds(nextPicked);
      if (soundEnabled) playClickSound();

      if (nextPicked.length === builderTarget.length) {
        const assembled = nextPicked
          .map((id) => builderPool.find((t) => t.id === id)?.label ?? '')
          .join(builderMode === 'words' ? ' ' : '');
        const expected = builderTarget.join(builderMode === 'words' ? ' ' : '');

        if (assembled.toLowerCase() === expected.toLowerCase()) {
          const nextStreak = streak + 1;
          const penalty = builderHintsUsed * 25;
          const gained = Math.max(40, 140 + Math.min(nextStreak - 1, 5) * 20 - penalty);
          const nextScore = score + gained;
          const nextCorrect = builderCorrectCount + 1;
          const nextBestStreak = Math.max(bestStreak, nextStreak);

          trackAdaptiveOutcome(currentBuilderCard, {
            isCorrect: true,
            mode: 'word-builder',
            usedHint: builderHintsUsed > 0,
          });

          setBuilderStatus('correct');
          setStreak(nextStreak);
          setBestStreak(nextBestStreak);
          setScore(nextScore);
          setBuilderCorrectCount(nextCorrect);
          if (soundEnabled) playCorrectSound(nextStreak);

          builderTimeoutRef.current = window.setTimeout(() => {
            advanceBuilder(builderQueue, nextScore, nextCorrect, nextBestStreak, builderMissedIds);
          }, 700);
        } else {
          trackAdaptiveOutcome(currentBuilderCard, { isCorrect: false, mode: 'word-builder' });
          setBuilderStatus('wrong');
          setStreak(0);
          if (soundEnabled) playWrongSound();
          setBuilderMissedIds((prev) =>
            prev.includes(currentBuilderCard.id) ? prev : [...prev, currentBuilderCard.id],
          );

          // Queue 1 extra adaptive retry 2-3 steps later if not already retried this round
          if (adaptiveMode && !builderRequeuedIds.includes(currentBuilderCard.id)) {
            const nextQueue = requeueMissedCard(builderQueue, builderIdx, currentBuilderCard, 3);
            if (nextQueue.length > builderQueue.length) {
              setBuilderQueue(nextQueue);
              setBuilderRequeuedIds((prev) => [...prev, currentBuilderCard.id]);
            }
          }

          builderTimeoutRef.current = window.setTimeout(() => {
            setBuilderPickedIds([]);
            setBuilderStatus('idle');
          }, 620);
        }
      }
    },
    [
      builderStatus,
      currentBuilderCard,
      builderPickedIds,
      builderTarget,
      builderPool,
      builderMode,
      soundEnabled,
      streak,
      builderHintsUsed,
      score,
      builderCorrectCount,
      bestStreak,
      builderMissedIds,
      builderQueue,
      builderIdx,
      adaptiveMode,
      builderRequeuedIds,
      advanceBuilder,
      trackAdaptiveOutcome,
    ],
  );

  const handleBuilderUndo = useCallback(() => {
    if (builderStatus !== 'idle' || builderPickedIds.length === 0) return;
    setBuilderPickedIds((prev) => prev.slice(0, -1));
  }, [builderStatus, builderPickedIds.length]);

  const handleBuilderHint = () => {
    if (builderStatus !== 'idle' || !currentBuilderCard) return;
    let firstMismatch = 0;
    while (firstMismatch < builderPickedIds.length) {
      const pickedTok = builderPool.find((t) => t.id === builderPickedIds[firstMismatch]);
      if (pickedTok?.label.toLowerCase() !== builderTarget[firstMismatch]?.toLowerCase()) {
        break;
      }
      firstMismatch++;
    }
    const prefix = builderPickedIds.slice(0, firstMismatch);
    const neededLabel = builderTarget[firstMismatch];
    if (!neededLabel) return;
    const matchToken = builderPool.find(
      (t) => !prefix.includes(t.id) && t.label.toLowerCase() === neededLabel.toLowerCase(),
    );
    if (!matchToken) return;

    setBuilderHintsUsed((h) => h + 1);
    const nextPicked = [...prefix, matchToken.id];
    setBuilderPickedIds(nextPicked);
    if (soundEnabled) playClickSound();

    if (nextPicked.length === builderTarget.length) {
      const nextStreak = streak + 1;
      const gained = Math.max(40, 140 - (builderHintsUsed + 1) * 25);
      const nextScore = score + gained;
      const nextCorrect = builderCorrectCount + 1;
      const nextBestStreak = Math.max(bestStreak, nextStreak);
      trackAdaptiveOutcome(currentBuilderCard, {
        isCorrect: true,
        mode: 'word-builder',
        usedHint: true,
      });
      setBuilderStatus('correct');
      setStreak(nextStreak);
      setBestStreak(nextBestStreak);
      setScore(nextScore);
      setBuilderCorrectCount(nextCorrect);
      if (soundEnabled) playCorrectSound(nextStreak);
      builderTimeoutRef.current = window.setTimeout(() => {
        advanceBuilder(builderQueue, nextScore, nextCorrect, nextBestStreak, builderMissedIds);
      }, 700);
    }
  };

  const handleBuilderSkip = () => {
    if (builderStatus !== 'idle' || !currentBuilderCard) return;
    trackAdaptiveOutcome(currentBuilderCard, { isCorrect: false, mode: 'word-builder' });
    const nextMissed = builderMissedIds.includes(currentBuilderCard.id)
      ? builderMissedIds
      : [...builderMissedIds, currentBuilderCard.id];
    setBuilderStatus('skipped');
    setStreak(0);
    setBuilderMissedIds(nextMissed);
    if (soundEnabled) playWrongSound();

    let nextQueue = builderQueue;
    if (adaptiveMode && !builderRequeuedIds.includes(currentBuilderCard.id)) {
      const requeued = requeueMissedCard(builderQueue, builderIdx, currentBuilderCard, 3);
      if (requeued.length > builderQueue.length) {
        nextQueue = requeued;
        setBuilderQueue(requeued);
        setBuilderRequeuedIds((prev) => [...prev, currentBuilderCard.id]);
      }
    }

    builderTimeoutRef.current = window.setTimeout(() => {
      advanceBuilder(nextQueue, score, builderCorrectCount, bestStreak, nextMissed);
    }, 950);
  };

  // Keyboard support for letter-mode Word Builder
  useEffect(() => {
    if (
      phase !== 'PLAYING' ||
      selectedGame !== 'word-builder' ||
      builderMode !== 'letters' ||
      builderStatus !== 'idle'
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBuilderUndo();
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const keyLower = e.key.toLowerCase();
        const available = builderPool.find(
          (t) => !builderPickedIds.includes(t.id) && t.label.toLowerCase() === keyLower,
        );
        if (available) {
          e.preventDefault();
          handleBuilderPickToken(available.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    selectedGame,
    builderMode,
    builderStatus,
    builderPool,
    builderPickedIds,
    handleBuilderPickToken,
    handleBuilderUndo,
  ]);

  const handleToggleCardMastery = async (card: VocabCard) => {
    setRatingBusyId(card.id);
    try {
      const nextMastery: CardMastery = card.mastery === 'mastered' ? 'learning' : 'mastered';
      await onRateCard(card, nextMastery);
    } finally {
      setRatingBusyId(null);
    }
  };

  const resetFilters = () => {
    setDeckFilter('all');
    setTopicFilter('all');
    setStatusFilter('all');
  };

  const liveCardById = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of allCards) map.set(c.id, c);
    return map;
  }, [allCards]);

  const activeDeckTitle =
    deckFilter === 'all'
      ? 'All Decks'
      : decks.find((d) => d.id === deckFilter)?.title || 'Selected Deck';

  const statusLabel =
    statusFilter === 'all'
      ? 'All Words'
      : statusFilter === 'studying'
        ? 'Still Studying'
        : 'Mastered';

  const GAME_CARDS: Array<{
    id: MiniGameId;
    title: string;
    viSubtitle: string;
    description: string;
    minWords: number;
    bg: string;
    iconBg: string;
    icon: typeof Layers;
    meta: string;
  }> = [
    {
      id: 'pair-match',
      title: 'Pair Match',
      viSubtitle: 'Ghép từ & nghĩa tốc độ',
      description:
        'Match English IELTS words & phrases with their Vietnamese meanings. Weak and unseen words appear first.',
      minWords: 2,
      bg: 'bg-[#F2B6DC]',
      iconBg: 'bg-[#FFF5FB]',
      icon: Layers,
      meta: 'Up to 6 pairs · Weighted priority',
    },
    {
      id: 'speed-sprint',
      title: '60s Lightning Sprint',
      viSubtitle: 'Phản xạ nhanh 60 giây',
      description:
        'Same-class smart distractors with 3 lives. Missed words automatically return 3 turns later to lock in memory.',
      minWords: 2,
      bg: 'bg-[#FCE277]',
      iconBg: 'bg-[#FFFDF0]',
      icon: Zap,
      meta: 'Smart distractors · Error re-queue',
    },
    {
      id: 'word-builder',
      title: 'Word & Phrase Builder',
      viSubtitle: 'Ghép chữ cái & cụm từ IELTS',
      description:
        'Active recall: assemble letters or IELTS phrase tiles from meaning & audio. Missed items cycle back for retry.',
      minWords: 1,
      bg: 'bg-[#BDD7EE]',
      iconBg: 'bg-[#F3F9FF]',
      icon: Shuffle,
      meta: 'Active recall · Auto-Mastery boost',
    },
  ];

  // =========================================================================
  // RENDER: PLAYING VIEW
  // =========================================================================
  if (phase === 'PLAYING') {
    const activeMeta = GAME_CARDS.find((g) => g.id === selectedGame)!;

    return (
      <div className="space-y-6">
        {/* Clean Unobtrusive Game HUD */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EFF2EC]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                clearGameTimers();
                setPhase('LOBBY');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-full bg-[#F6F8F4] hover:bg-[#EAF4E2] text-xs font-semibold text-[#1A1C1A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Lobby</span>
            </button>

            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-[#1A1C1A] truncate">
                {activeMeta.title}
              </h1>
              <p className="text-xs text-[#737871] truncate">
                {activeDeckTitle} · {topicFilter === 'all' ? 'All Topics' : topicFilter} ·{' '}
                {statusLabel}
                {adaptiveMode ? ' · Adaptive SRS' : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-4 text-xs sm:text-sm font-mono tabular-nums text-[#1A1C1A]">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <Trophy className="w-4 h-4 text-[#C7A030]" aria-hidden="true" />
                <span>{score}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[#5B615A]">
                <Flame className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
                <span>x{streak}</span>
              </span>
              {selectedGame === 'speed-sprint' ? (
                <>
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      sprintTimeLeft <= 10 ? 'text-[#C0304F]' : 'text-[#1A1C1A]'
                    }`}
                  >
                    <Clock className="w-4 h-4" aria-hidden="true" />
                    <span>{sprintTimeLeft}s</span>
                  </span>
                  <span
                    className="inline-flex items-center gap-0.5"
                    aria-label={`${sprintLives} lives left`}
                  >
                    {[0, 1, 2].map((i) => (
                      <Heart
                        key={i}
                        className={`w-4 h-4 ${
                          i < sprintLives
                            ? 'fill-[#E05372] text-[#E05372]'
                            : 'text-[#D6DBD3]'
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#5B615A]">
                  <Clock className="w-4 h-4" aria-hidden="true" />
                  <span>{formatTimer(elapsedSeconds)}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {selectedGame === 'speed-sprint' && (
                <button
                  type="button"
                  onClick={() => setIsPaused((p) => !p)}
                  aria-label={isPaused ? 'Resume game' : 'Pause game'}
                  className="w-9 h-9 rounded-full bg-[#F6F8F4] hover:bg-[#EAF4E2] text-[#1A1C1A] flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isPaused ? (
                    <Play className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Pause className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                className="w-9 h-9 rounded-full bg-[#F6F8F4] hover:bg-[#EAF4E2] text-[#1A1C1A] flex items-center justify-center transition-colors cursor-pointer"
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#8C918A]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => startGame(selectedGame)}
                aria-label="Restart game"
                title="Restart round"
                className="w-9 h-9 rounded-full bg-[#F6F8F4] hover:bg-[#EAF4E2] text-[#1A1C1A] flex items-center justify-center transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* ---- GAME 1: PAIR MATCH ARENA ---- */}
        {selectedGame === 'pair-match' && (
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#626861]">
              <span>Tap one English word and its matching meaning</span>
              <span className="font-bold text-[#1A1C1A]">
                Matched {matchedIds.length} / {matchWordCards.length}
              </span>
            </div>

            <div className="h-2 rounded-full bg-[#EFF2EC] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#CBE5B4] transition-all duration-200"
                style={{
                  width: `${
                    matchWordCards.length > 0
                      ? Math.round((matchedIds.length / matchWordCards.length) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              {/* Left Column: English Words & Phrases */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#737871] px-1">English IELTS Words</p>
                {matchWordCards.map((card) => {
                  const isMatched = matchedIds.includes(card.id);
                  const isSelected = selectedWordId === card.id;
                  const isWrong = wrongPair?.wordId === card.id;

                  let style =
                    'bg-white border-[#E4E8E0] text-[#1A1C1A] hover:border-[#1A1C1A] hover:bg-[#FAFDF7]';
                  if (isMatched) {
                    style = 'bg-[#EFF8E7] border-[#CBE5B4] text-[#3D6425] opacity-65';
                  } else if (isWrong) {
                    style = 'bg-[#FFF1F3] border-[#E07B93] text-[#9A243C]';
                  } else if (isSelected) {
                    style = 'bg-[#1A1C1A] border-[#1A1C1A] text-white';
                  }

                  return (
                    <div
                      key={`w-${card.id}`}
                      className={`w-full rounded-2xl border px-4 py-3.5 min-h-[60px] flex items-center justify-between gap-3 transition-all ${style}`}
                    >
                      <button
                        type="button"
                        disabled={isMatched}
                        onClick={() => handlePickWordTile(card.id)}
                        className="flex-1 text-left cursor-pointer disabled:cursor-default min-w-0"
                      >
                        <p className="font-display text-base font-bold leading-snug break-words">
                          {card.word}
                        </p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            isSelected ? 'text-white/75' : 'text-[#737871]'
                          }`}
                        >
                          {WORD_CLASS_META[normalizeWordClass(card.partOfSpeech)].shortLabel}
                          {card.phonetic ? ` · ${card.phonetic}` : ''}
                        </p>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isMatched ? (
                          <CheckCircle2 className="w-5 h-5 text-[#2E7D32]" aria-hidden="true" />
                        ) : (
                          <button
                            type="button"
                            aria-label={`Listen to ${card.word}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              speakText(card.word, accent);
                            }}
                            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-white/15 text-white hover:bg-white/25'
                                : 'bg-[#F6F8F4] text-[#5B615A] hover:bg-[#CBE5B4] hover:text-[#1A1C1A]'
                            }`}
                          >
                            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right Column: Vietnamese Meanings / Definitions */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#737871] px-1">Meanings</p>
                {matchMeaningCards.map((card) => {
                  const isMatched = matchedIds.includes(card.id);
                  const isSelected = selectedMeaningId === card.id;
                  const isWrong = wrongPair?.meaningId === card.id;

                  let style =
                    'bg-white border-[#E4E8E0] text-[#1A1C1A] hover:border-[#1A1C1A] hover:bg-[#FFFDF3]';
                  if (isMatched) {
                    style = 'bg-[#EFF8E7] border-[#CBE5B4] text-[#3D6425] opacity-65';
                  } else if (isWrong) {
                    style = 'bg-[#FFF1F3] border-[#E07B93] text-[#9A243C]';
                  } else if (isSelected) {
                    style = 'bg-[#FCE277] border-[#1A1C1A] text-[#1A1C1A]';
                  }

                  return (
                    <button
                      key={`m-${card.id}`}
                      type="button"
                      disabled={isMatched}
                      onClick={() => handlePickMeaningTile(card.id)}
                      className={`w-full text-left rounded-2xl border px-4 py-3.5 min-h-[60px] flex items-center justify-between gap-3 transition-all cursor-pointer disabled:cursor-default ${style}`}
                    >
                      <span className="text-sm font-medium leading-snug break-words flex-1">
                        {getCardMeaning(card)}
                      </span>
                      {isMatched && (
                        <CheckCircle2
                          className="w-5 h-5 text-[#2E7D32] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ---- GAME 2: 60s LIGHTNING SPRINT ARENA ---- */}
        {selectedGame === 'speed-sprint' && currentSprintCard && (
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="h-2.5 rounded-full bg-[#EFF2EC] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  sprintTimeLeft <= 10 ? 'bg-[#E05372]' : 'bg-[#FCE277]'
                }`}
                style={{ width: `${Math.round((sprintTimeLeft / 60) * 100)}%` }}
              />
            </div>

            {isPaused ? (
              <div className="bento-card p-10 text-center space-y-4">
                <h2 className="font-display text-2xl font-bold text-[#1A1C1A]">Game Paused</h2>
                <p className="text-sm text-[#626861]">
                  Take a breath. {sprintTimeLeft} seconds and {sprintLives} lives remaining.
                </p>
                <button
                  type="button"
                  onClick={() => setIsPaused(false)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 min-h-[44px] rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] cursor-pointer"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>Resume Sprint</span>
                </button>
              </div>
            ) : (
              <div className="bento-card p-6 sm:p-9 space-y-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[#737871]">
                      {WORD_CLASS_META[normalizeWordClass(currentSprintCard.partOfSpeech)].shortLabel}{' '}
                      · {currentSprintCard.topic || 'General Academic'} · Answered{' '}
                      {sprintTotalCount}
                      {currentSprintEntry?.isRetry && (
                        <span className="font-semibold text-[#C0304F]"> · Review retry</span>
                      )}
                    </p>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1C1A] leading-tight break-words">
                      {currentSprintCard.word}
                    </h2>
                    {currentSprintCard.phonetic && (
                      <p className="font-mono text-xs sm:text-sm text-[#737871]">
                        {currentSprintCard.phonetic}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => speakText(currentSprintCard.word, accent)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full bg-[#F6F8F4] hover:bg-[#CBE5B4] text-xs font-semibold text-[#1A1C1A] transition-colors shrink-0 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                    <span>Listen</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  {sprintOptions.map((option, idx) => {
                    let btnStyle =
                      'bg-[#FAFBF9] border-[#E6EBE2] text-[#1A1C1A] hover:border-[#1A1C1A] hover:bg-[#F3F8EE]';
                    if (sprintFeedback) {
                      const isCorrectOpt =
                        option.toLowerCase() === sprintFeedback.correct.toLowerCase();
                      const isChosenOpt =
                        option.toLowerCase() === sprintFeedback.chosen.toLowerCase();
                      if (isCorrectOpt) {
                        btnStyle = 'bg-[#ECF6E3] border-[#8CC462] text-[#1A1C1A]';
                      } else if (isChosenOpt && !sprintFeedback.isRight) {
                        btnStyle = 'bg-[#FCE8EE] border-[#E07B93] text-[#8E2036]';
                      } else {
                        btnStyle = 'bg-[#F7F9F5] border-[#EFF2EC] text-[#8C918A]';
                      }
                    }

                    return (
                      <button
                        key={`sprint-opt-${idx}`}
                        type="button"
                        disabled={Boolean(sprintFeedback)}
                        onClick={() => handleSprintAnswer(option)}
                        className={`w-full text-left px-4 py-3.5 min-h-[54px] rounded-2xl border transition-colors flex items-center gap-3.5 cursor-pointer disabled:cursor-default ${btnStyle}`}
                      >
                        <span className="font-mono text-xs font-bold w-7 h-7 rounded-full bg-white border border-current/20 flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-sm sm:text-[15px] font-medium leading-snug flex-1">
                          {option}
                        </span>
                        {sprintFeedback &&
                          option.toLowerCase() === sprintFeedback.correct.toLowerCase() && (
                            <CheckCircle2
                              className="w-5 h-5 text-[#2E7D32] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        {sprintFeedback &&
                          !sprintFeedback.isRight &&
                          option.toLowerCase() === sprintFeedback.chosen.toLowerCase() && (
                            <XCircle
                              className="w-5 h-5 text-[#C0304F] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                      </button>
                    );
                  })}
                </div>

                <p className="text-center text-xs text-[#8C918A]">
                  {sprintFeedback && !sprintFeedback.isRight && sprintFeedback.requeued
                    ? 'Queued to reappear in 3 turns so you can lock it in'
                    : 'Tip: Press keys 1–4 on your keyboard to answer faster'}
                </p>
              </div>
            )}
          </div>
        )}

        {/* ---- GAME 3: WORD & PHRASE BUILDER ARENA ---- */}
        {selectedGame === 'word-builder' && currentBuilderCard && (
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#737871]">
              <span>
                Word {builderIdx + 1} of {builderQueue.length} ·{' '}
                {builderMode === 'words' ? 'Phrase Order' : 'Letter Scramble'}
              </span>
              <span className="font-bold text-[#1A1C1A]">
                Solved {builderCorrectCount} / {builderIdx}
              </span>
            </div>

            <div className="h-2 rounded-full bg-[#EFF2EC] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#BDD7EE] transition-all duration-300"
                style={{
                  width: `${Math.round(
                    ((builderIdx + (builderStatus === 'correct' ? 1 : 0)) /
                      Math.max(1, builderQueue.length)) *
                      100,
                  )}%`,
                }}
              />
            </div>

            <div className="bento-card p-6 sm:p-8 space-y-6">
              {/* Clue Block */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#737871]">
                    {WORD_CLASS_META[normalizeWordClass(currentBuilderCard.partOfSpeech)].shortLabel}{' '}
                    ({WORD_CLASS_META[normalizeWordClass(currentBuilderCard.partOfSpeech)].viLabel})
                    {' · '}
                    {currentBuilderCard.topic || 'General Academic'}
                    {currentBuilderEntry?.isRetry && (
                      <span className="text-[#C0304F]"> · Review retry</span>
                    )}
                  </p>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1A1C1A] leading-snug">
                    {getCardMeaning(currentBuilderCard)}
                  </h2>
                  {currentBuilderCard.vietnameseMeaning && currentBuilderCard.definition && (
                    <p className="text-sm text-[#5B615A] leading-relaxed">
                      {currentBuilderCard.definition}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => speakText(currentBuilderCard.word, accent)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full bg-[#F6F8F4] hover:bg-[#CBE5B4] text-xs font-semibold text-[#1A1C1A] transition-colors shrink-0 cursor-pointer self-start"
                >
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                  <span>Hear Word</span>
                </button>
              </div>

              {/* Assembly Tray */}
              <div
                className={`min-h-[76px] rounded-2xl border-2 border-dashed p-4 flex flex-wrap items-center justify-center gap-2 transition-colors ${
                  builderStatus === 'correct'
                    ? 'bg-[#EFF8E7] border-[#8CC462]'
                    : builderStatus === 'wrong' || builderStatus === 'skipped'
                      ? 'bg-[#FFF1F3] border-[#E07B93]'
                      : 'bg-[#FAFBF9] border-[#DCE2D7]'
                }`}
              >
                {builderStatus === 'skipped' ? (
                  <p className="font-display text-lg font-bold text-[#9A243C]">
                    Answer: {currentBuilderCard.word}
                  </p>
                ) : builderPickedIds.length === 0 ? (
                  <span className="text-xs sm:text-sm text-[#8C918A]">
                    {builderMode === 'words'
                      ? 'Tap the word tiles below in the right order...'
                      : 'Tap letters below or type on your keyboard...'}
                  </span>
                ) : (
                  builderPickedIds.map((id, pos) => {
                    const tok = builderPool.find((t) => t.id === id);
                    if (!tok) return null;
                    return (
                      <button
                        key={`picked-${id}-${pos}`}
                        type="button"
                        disabled={builderStatus !== 'idle'}
                        onClick={() => {
                          if (builderStatus !== 'idle') return;
                          setBuilderPickedIds((prev) => prev.filter((item) => item !== id));
                        }}
                        className={`rounded-xl font-display font-bold transition-transform active:scale-95 cursor-pointer disabled:cursor-default ${
                          builderMode === 'words'
                            ? 'px-3.5 py-2 text-sm sm:text-base'
                            : 'min-w-[40px] h-11 px-2.5 text-lg'
                        } ${
                          builderStatus === 'correct'
                            ? 'bg-[#CBE5B4] text-[#1A1C1A]'
                            : builderStatus === 'wrong'
                              ? 'bg-[#FCE2E8] text-[#9A243C]'
                              : 'bg-[#1A1C1A] text-white hover:bg-[#333833]'
                        }`}
                      >
                        {tok.label}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Scrambled Tile Pool */}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {builderPool.map((tok) => {
                  const isUsed = builderPickedIds.includes(tok.id);
                  return (
                    <button
                      key={tok.id}
                      type="button"
                      disabled={isUsed || builderStatus !== 'idle'}
                      onClick={() => handleBuilderPickToken(tok.id)}
                      className={`rounded-xl border font-display font-bold transition-all cursor-pointer disabled:cursor-default ${
                        builderMode === 'words'
                          ? 'px-4 py-2.5 text-sm sm:text-base min-h-[44px]'
                          : 'min-w-[44px] h-12 px-3 text-lg'
                      } ${
                        isUsed
                          ? 'bg-[#F3F5F0] border-[#ECEFE9] text-transparent select-none'
                          : 'bg-white border-[#DDE3D8] text-[#1A1C1A] hover:border-[#1A1C1A] hover:bg-[#F3F8EE] active:scale-95'
                      }`}
                    >
                      {tok.label}
                    </button>
                  );
                })}
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-[#EFF2EC]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleBuilderUndo}
                    disabled={builderPickedIds.length === 0 || builderStatus !== 'idle'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full bg-[#F6F8F4] hover:bg-[#EAF4E2] text-xs font-semibold text-[#1A1C1A] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuilderPickedIds([])}
                    disabled={builderPickedIds.length === 0 || builderStatus !== 'idle'}
                    className="px-3.5 py-2 min-h-[38px] rounded-full bg-[#F6F8F4] hover:bg-[#EAF4E2] text-xs font-semibold text-[#1A1C1A] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    Clear
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleBuilderHint}
                    disabled={builderStatus !== 'idle'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-full bg-[#FCE277] hover:brightness-95 text-xs font-bold text-[#1A1C1A] disabled:opacity-40 transition-all cursor-pointer"
                  >
                    <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hint</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBuilderSkip}
                    disabled={builderStatus !== 'idle'}
                    className="px-4 py-2 min-h-[38px] rounded-full border border-[#E2E7DE] bg-white hover:bg-[#FFF1F3] hover:text-[#9A243C] text-xs font-semibold text-[#5B615A] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    Reveal &amp; Skip
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER: ROUND SUMMARY SCREEN
  // =========================================================================
  if (phase === 'SUMMARY' && summary) {
    const accuracy = Math.min(
      100,
      Math.round((summary.correctCount / Math.max(1, summary.totalAttempts)) * 100),
    );
    const missedSet = new Set(summary.missedCardIds);
    const promotedSet = new Set(summary.autoPromotedIds);
    const demotedSet = new Set(summary.autoDemotedIds);
    const orderedWords = [
      ...summary.practicedCards.filter((c) => missedSet.has(c.id)),
      ...summary.practicedCards.filter((c) => !missedSet.has(c.id)),
    ];

    return (
      <div className="max-w-2xl mx-auto bento-card p-7 sm:p-10 space-y-7">
        <div className="text-center space-y-4">
          <StoryImage
            src={APP_IMAGES.mascotCelebration}
            alt="Mochi celebrating game completion"
            fallbackLabel="Round Complete"
            className="w-32 h-32 mx-auto rounded-full object-cover border-4 border-[#CBE5B4]"
          />
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#5A7A3E]">
              {summary.isNewBest ? 'New Personal Best!' : 'Round Complete'}
            </p>
            <h2 className="font-display text-3xl font-bold text-[#1A1C1A] font-mono tabular-nums">
              {summary.score} pts
            </h2>
            <p className="text-sm font-mono tabular-nums text-[#626861]">
              {accuracy}% accuracy · Best streak x{summary.bestStreak} ·{' '}
              {formatTimer(summary.elapsedSeconds)}
            </p>
            {(summary.autoPromotedIds.length > 0 || summary.autoDemotedIds.length > 0) && (
              <p className="text-xs font-medium text-[#3D6425] pt-1">
                {summary.autoPromotedIds.length > 0 &&
                  `Auto-promoted ${summary.autoPromotedIds.length} ${summary.autoPromotedIds.length === 1 ? 'word' : 'words'} to Mastered`}
                {summary.autoPromotedIds.length > 0 && summary.autoDemotedIds.length > 0 && ' · '}
                {summary.autoDemotedIds.length > 0 &&
                  `Moved ${summary.autoDemotedIds.length} missed ${summary.autoDemotedIds.length === 1 ? 'word' : 'words'} back to Studying`}
              </p>
            )}
          </div>
        </div>

        {/* Practiced Words + Quick Mastery Status Toggle */}
        {orderedWords.length > 0 && (
          <div className="space-y-3 pt-4 border-t border-[#EFF2EC]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#1A1C1A]">
                Words Practiced ({orderedWords.length})
              </h3>
              <span className="text-xs text-[#737871]">Tap status to override anytime</span>
            </div>

            <div className="divide-y divide-[#F1F4EE] max-h-[300px] overflow-y-auto pr-1">
              {orderedWords.map((card) => {
                const live = liveCardById.get(card.id) ?? card;
                const wasMissed = missedSet.has(card.id);
                const wasPromoted = promotedSet.has(card.id);
                const wasDemoted = demotedSet.has(card.id);
                const isMastered = live.mastery === 'mastered';
                const mem = getCardMemory(memoryRef.current, live);

                return (
                  <div
                    key={card.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-display font-bold text-[#1A1C1A] truncate">
                          {live.word}
                        </span>
                        {wasPromoted && (
                          <span className="text-[11px] font-semibold text-[#2E7D32]">
                            · Auto-Mastered
                          </span>
                        )}
                        {wasDemoted && (
                          <span className="text-[11px] font-semibold text-[#C0304F]">
                            · Back to Studying
                          </span>
                        )}
                        {!wasDemoted && wasMissed && (
                          <span className="text-[11px] font-semibold text-[#C0304F]">
                            · Prioritized next round
                          </span>
                        )}
                        <span className="text-[11px] font-mono tabular-nums text-[#8C918A]">
                          · Memory {Math.round((mem.strength / 3) * 100)}%
                        </span>
                      </div>
                      <p className="text-xs text-[#626861] truncate">{getCardMeaning(live)}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => speakText(live.word, accent)}
                        aria-label={`Pronounce ${live.word}`}
                        className="w-8 h-8 rounded-full bg-[#F6F8F4] hover:bg-[#CBE5B4] text-[#5B615A] hover:text-[#1A1C1A] flex items-center justify-center cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={ratingBusyId === live.id}
                        onClick={() => void handleToggleCardMastery(live)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[32px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          isMastered
                            ? 'bg-[#EFF8E7] text-[#2E7D32] hover:bg-[#FCE277] hover:text-[#1A1C1A]'
                            : 'bg-[#F5F7F3] text-[#5B615A] hover:bg-[#CBE5B4] hover:text-[#1A1C1A]'
                        }`}
                      >
                        {isMastered ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Mastered</span>
                          </>
                        ) : (
                          <span>Mark Mastered</span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => startGame(summary.gameId)}
            className="inline-flex items-center gap-2 px-6 py-2.5 min-h-[44px] rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Play Next Adaptive Round</span>
          </button>

          <button
            type="button"
            onClick={() => setPhase('LOBBY')}
            className="inline-flex items-center gap-2 px-6 py-2.5 min-h-[44px] rounded-full bg-[#CBE5B4] text-[#1A1C1A] text-sm font-bold hover:bg-[#BBDCA0] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Gamepad2 className="w-4 h-4" aria-hidden="true" />
            <span>Change Game or Filters</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: LOBBY & FILTER PICKER
  // =========================================================================
  return (
    <div className="space-y-7">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#5A7A3E]">
            Adaptive Spaced-Repetition Arcade
          </p>
          <h1
            className="font-display text-3xl font-bold text-[#1A1C1A] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            IELTS Mini Games
          </h1>
          <p className="text-sm text-[#626861]">
            Filter by deck, topic, or study progress. Weak and missed words automatically get
            priority and re-queue for deeper retention.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            aria-pressed={adaptiveMode}
            onClick={() => setAdaptiveMode((m) => !m)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              adaptiveMode
                ? 'bg-[#CBE5B4] text-[#1A1C1A]'
                : 'bg-[#F6F8F4] text-[#5B615A] hover:text-[#1A1C1A]'
            }`}
          >
            <Brain className="w-4 h-4" aria-hidden="true" />
            <span>{adaptiveMode ? 'Smart Priority: On' : 'Smart Priority: Off'}</span>
          </button>

          <button
            type="button"
            aria-pressed={autoMastery}
            onClick={() => setAutoMastery((a) => !a)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              autoMastery
                ? 'bg-[#F3F8EE] border border-[#CBE5B4] text-[#1A1C1A]'
                : 'bg-[#F6F8F4] text-[#5B615A] hover:text-[#1A1C1A]'
            }`}
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{autoMastery ? 'Auto-Mastery: On' : 'Auto-Mastery: Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-full bg-[#F6F8F4] hover:bg-[#EAF4E2] text-xs font-semibold text-[#1A1C1A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="w-4 h-4 text-[#3D6425]" aria-hidden="true" />
                <span>Sound On</span>
              </>
            ) : (
              <>
                <VolumeX className="w-4 h-4 text-[#8C918A]" aria-hidden="true" />
                <span>Sound Off</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Filter Control Deck: Deck · Topic · Still Studying / Mastered */}
      <section className="bento-card p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
          {/* 1. Pick Deck */}
          <div className="lg:col-span-4 space-y-1.5">
            <label htmlFor="game-deck-filter" className="block text-xs font-bold text-[#1A1C1A]">
              1. Pick Deck
            </label>
            <select
              id="game-deck-filter"
              value={deckFilter}
              onChange={(e) => setDeckFilter(e.target.value)}
              className="w-full min-h-[42px] rounded-full border border-[#E2E7DE] bg-[#FAFBF9] px-4 py-2 text-sm font-semibold text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A] cursor-pointer"
            >
              <option value="all">All Decks ({allCards.length} words)</option>
              {decks.map((d) => {
                const loadedCount = (cardsByDeck[d.id] ?? []).length || d.cardCount;
                return (
                  <option key={d.id} value={d.id}>
                    {d.title} ({loadedCount})
                    {d.id === activeDeckId ? ' · Active' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* 2. Pick Topic */}
          <div className="lg:col-span-4 space-y-1.5">
            <label htmlFor="game-topic-filter" className="block text-xs font-bold text-[#1A1C1A]">
              2. Pick Topic
            </label>
            <select
              id="game-topic-filter"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="w-full min-h-[42px] rounded-full border border-[#E2E7DE] bg-[#FAFBF9] px-4 py-2 text-sm font-semibold text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A] cursor-pointer"
            >
              <option value="all">All Topics ({deckScopedCards.length} words)</option>
              {availableTopics.map(([topicName, count]) => (
                <option key={topicName} value={topicName}>
                  {topicName} ({count})
                </option>
              ))}
            </select>
          </div>

          {/* 3. Pick Study Status: All / Still Studying / Mastered */}
          <div className="lg:col-span-4 space-y-1.5">
            <span className="block text-xs font-bold text-[#1A1C1A]">3. Study Status</span>
            <div
              className="grid grid-cols-3 p-1 rounded-full bg-[#F4F6F2] gap-1"
              role="radiogroup"
              aria-label="Filter words by mastery status"
            >
              {(
                [
                  { id: 'all', label: 'All', count: statusCounts.all },
                  { id: 'studying', label: 'Studying', count: statusCounts.studying },
                  { id: 'mastered', label: 'Mastered', count: statusCounts.mastered },
                ] as const
              ).map((opt) => {
                const isActive = statusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    onClick={() => setStatusFilter(opt.id)}
                    className={`px-2.5 py-2 min-h-[34px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#1A1C1A] text-white'
                        : 'text-[#5B615A] hover:text-[#1A1C1A]'
                    }`}
                  >
                    {opt.label}{' '}
                    <span className="font-mono tabular-nums opacity-80">({opt.count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Pool & Adaptive Queue Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#EFF2EC]">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[#353934]">
            {isLoadingAllDecks ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#5A7A3E]" aria-hidden="true" />
                <span>Loading words from all decks...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#5A7A3E] shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-mono tabular-nums text-[#1A1C1A]">
                    {filteredCards.length}
                  </strong>{' '}
                  {filteredCards.length === 1 ? 'word' : 'words'} ready
                  {adaptiveMode && filteredCards.length > 0 && (
                    <span className="text-[#5A7A3E] font-medium">
                      {' '}
                      · {priorityWordCount} high-priority / weak words queued first
                    </span>
                  )}
                  <span className="text-[#737871]">
                    {' '}
                    · {activeDeckTitle} · {topicFilter === 'all' ? 'All Topics' : topicFilter}
                  </span>
                </span>
              </>
            )}
          </div>

          {(deckFilter !== 'all' || topicFilter !== 'all' || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-[#5A7A3E] hover:text-[#1A1C1A] underline underline-offset-4 cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </section>

      {/* Empty Filter Pool Notice */}
      {!isLoadingAllDecks && filteredCards.length === 0 ? (
        <section className="max-w-xl mx-auto bento-card p-8 text-center space-y-4">
          <HelpCircle className="w-10 h-10 mx-auto text-[#8C918A]" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-[#1A1C1A]">
              No words match these filters
            </h2>
            <p className="text-sm text-[#626861]">
              {statusFilter === 'mastered'
                ? 'You have not marked any words as Mastered in this topic yet. Try switching to "Studying" or "All".'
                : 'Try switching your deck, topic, or study status filter, or add new IELTS words first.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={resetFilters}
              className="px-5 py-2.5 min-h-[42px] rounded-full bg-[#CBE5B4] text-[#1A1C1A] text-xs font-bold hover:bg-[#BBDCA0] cursor-pointer"
            >
              Show All Words
            </button>
            <button
              type="button"
              onClick={onGoCreate}
              className="px-5 py-2.5 min-h-[42px] rounded-full bg-[#1A1C1A] text-white text-xs font-semibold hover:bg-[#333833] cursor-pointer"
            >
              Add New Words
            </button>
          </div>
        </section>
      ) : (
        /* 3 Pastel Mini Game Cards */
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {GAME_CARDS.map((game) => {
            const Icon = game.icon;
            const best = highScores[game.id];
            const canPlay = !isLoadingAllDecks && filteredCards.length >= game.minWords;

            return (
              <div
                key={game.id}
                className={`${game.bg} rounded-[28px] p-6 flex flex-col justify-between gap-6 transition-transform hover:-translate-y-0.5`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`w-13 h-13 rounded-full ${game.iconBg} border-2 border-white shadow-xs flex items-center justify-center text-[#1A1C1A] shrink-0`}
                    >
                      <Icon className="w-6 h-6" aria-hidden="true" />
                    </span>

                    <div className="text-right font-mono tabular-nums">
                      <p className="text-[11px] font-medium text-[#1A1C1A]/70">Best Score</p>
                      <p className="text-base font-bold text-[#1A1C1A]">{best} pts</p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="font-display text-2xl font-bold text-[#1A1C1A] leading-tight">
                      {game.title}
                    </h2>
                    <p className="text-xs font-semibold text-[#1A1C1A]/75">{game.viSubtitle}</p>
                    <p className="text-sm text-[#1A1C1A]/85 leading-relaxed pt-1">
                      {game.description}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <p className="text-xs font-mono text-[#1A1C1A]/75">{game.meta}</p>
                  <button
                    type="button"
                    disabled={!canPlay}
                    onClick={() => startGame(game.id)}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-full bg-[#1A1C1A] hover:bg-[#333833] text-white text-sm font-semibold disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {canPlay ? 'Start Game' : `Need at least ${game.minWords} words`}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
