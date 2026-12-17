import { CardMastery, VocabCard } from '../types';
import { normalizeWordClass, shuffleArray } from './studyHelpers';

const MEMORY_STORAGE_KEY = 'mochiwords_adaptive_memory_v1';

export interface CardMemoryStats {
  streak: number;
  mistakes: number;
  lastSeenAt: number;
  lastMissedAt: number;
  strength: number; // 0.0 to 3.0
}

export type AdaptiveMemoryMap = Record<string, CardMemoryStats>;

export type AdaptiveGameMode = 'pair-match' | 'speed-sprint' | 'word-builder';

export interface OutcomeResult {
  nextMap: AdaptiveMemoryMap;
  recommendedMastery: CardMastery | null;
  wasPromotedToMastered: boolean;
  wasDemotedToStudying: boolean;
}

export function loadAdaptiveMemory(): AdaptiveMemoryMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<CardMemoryStats>>;
    const clean: AdaptiveMemoryMap = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      clean[id] = {
        streak: typeof val.streak === 'number' ? val.streak : 0,
        mistakes: typeof val.mistakes === 'number' ? val.mistakes : 0,
        lastSeenAt: typeof val.lastSeenAt === 'number' ? val.lastSeenAt : 0,
        lastMissedAt: typeof val.lastMissedAt === 'number' ? val.lastMissedAt : 0,
        strength: typeof val.strength === 'number' ? val.strength : 0,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveAdaptiveMemory(map: AdaptiveMemoryMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCardMemory(map: AdaptiveMemoryMap, card: VocabCard): CardMemoryStats {
  const existing = map[card.id];
  if (existing) return existing;
  return {
    streak: card.mastery === 'mastered' ? 3 : 0,
    mistakes: 0,
    lastSeenAt: 0,
    lastMissedAt: 0,
    strength: card.mastery === 'mastered' ? 2.8 : card.mastery === 'learning' ? 1.0 : 0,
  };
}

/**
 * Updates per-card Leitner/adaptive memory metrics after an attempt and
 * calculates whether mastery status should automatically promote or demote.
 */
export function recordCardOutcome(
  map: AdaptiveMemoryMap,
  card: VocabCard,
  params: { isCorrect: boolean; mode: AdaptiveGameMode; usedHint?: boolean },
): OutcomeResult {
  const now = Date.now();
  const prev = getCardMemory(map, card);
  let next: CardMemoryStats;

  if (params.isCorrect) {
    const gain =
      params.mode === 'word-builder'
        ? params.usedHint
          ? 0.5
          : 1.2
        : params.mode === 'speed-sprint'
          ? 0.85
          : 0.7;

    next = {
      streak: params.usedHint ? prev.streak : prev.streak + 1,
      mistakes: Math.max(0, prev.mistakes - 1),
      lastSeenAt: now,
      lastMissedAt: prev.lastMissedAt,
      strength: Math.min(3, Number((prev.strength + gain).toFixed(2))),
    };
  } else {
    next = {
      streak: 0,
      mistakes: Math.min(10, prev.mistakes + 2),
      lastSeenAt: now,
      lastMissedAt: now,
      strength: Math.max(0, Number((prev.strength - 1.0).toFixed(2))),
    };
  }

  const nextMap: AdaptiveMemoryMap = { ...map, [card.id]: next };
  saveAdaptiveMemory(nextMap);

  let recommendedMastery: CardMastery | null = null;
  let wasPromotedToMastered = false;
  let wasDemotedToStudying = false;

  if (params.isCorrect) {
    if (
      card.mastery !== 'mastered' &&
      !params.usedHint &&
      (next.streak >= 3 || next.strength >= 2.6)
    ) {
      recommendedMastery = 'mastered';
      wasPromotedToMastered = true;
    } else if (card.mastery === 'new') {
      recommendedMastery = 'learning';
    }
  } else if (card.mastery === 'mastered') {
    recommendedMastery = 'learning';
    wasDemotedToStudying = true;
  }

  return {
    nextMap,
    recommendedMastery,
    wasPromotedToMastered,
    wasDemotedToStudying,
  };
}

/**
 * Computes how urgently a card should appear in the next game round.
 * Higher score = higher priority (recent mistakes > new/weak > overdue > mastered).
 */
export function computeCardPriority(card: VocabCard, map: AdaptiveMemoryMap, now = Date.now()): number {
  const stats = getCardMemory(map, card);
  let weight = 10;

  // 1. Base mastery urgency
  if (card.mastery === 'new') {
    weight += 38;
  } else if (card.mastery === 'learning') {
    weight += 30;
  } else {
    weight += 5;
  }

  // 2. Mistake boost (weak words come back fast)
  if (stats.mistakes > 0) {
    weight += stats.mistakes * 42;
    const minsSinceMiss = (now - stats.lastMissedAt) / 60000;
    if (minsSinceMiss <= 15) {
      weight += 30;
    }
  }

  // 3. Low memory strength boost
  weight += Math.max(0, 3 - stats.strength) * 10;

  // 4. Spaced repetition recency decay
  if (stats.lastSeenAt === 0) {
    weight += 22;
  } else {
    const hoursSinceSeen = Math.max(0, (now - stats.lastSeenAt) / 3600000);
    weight += Math.min(36, hoursSinceSeen * 2.2);

    // Gentle cooldown if just practiced cleanly within the last 90 seconds
    const secsSinceSeen = (now - stats.lastSeenAt) / 1000;
    if (secsSinceSeen < 90 && stats.mistakes === 0) {
      weight *= 0.35;
    }
  }

  return Math.max(1, weight);
}

/**
 * Weighted sampling without replacement so high-priority cards strongly dominate
 * while keeping round order varied and engaging.
 */
function weightedSampleWithoutReplacement<T>(
  items: Array<{ item: T; weight: number }>,
  count: number,
): T[] {
  const pool = [...items];
  const picked: T[] = [];

  while (picked.length < count && pool.length > 0) {
    const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
    let r = Math.random() * totalWeight;
    let chosenIdx = pool.length - 1;

    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) {
        chosenIdx = i;
        break;
      }
    }

    picked.push(pool[chosenIdx].item);
    pool.splice(chosenIdx, 1);
  }

  return picked;
}

/**
 * Selects a round of cards using adaptive priority + 15-20% mastered interleaving
 * (when playing mixed 'all' status pools).
 */
export function selectAdaptiveCards(
  cards: VocabCard[],
  count: number,
  map: AdaptiveMemoryMap,
  options: { interleaveMastered: boolean },
): VocabCard[] {
  if (cards.length <= 1) return [...cards];
  const targetCount = Math.min(count, cards.length);
  const now = Date.now();

  if (options.interleaveMastered && targetCount >= 4) {
    const studying = cards.filter((c) => c.mastery !== 'mastered');
    const mastered = cards.filter((c) => c.mastery === 'mastered');

    if (studying.length > 0 && mastered.length > 0) {
      // Reserve ~18% (at least 1 card) for mastered spaced-review interleaving
      const masteredQuota = Math.min(
        mastered.length,
        Math.max(1, Math.round(targetCount * 0.18)),
      );
      const studyingQuota = Math.min(studying.length, targetCount - masteredQuota);
      const actualMasteredQuota = Math.min(mastered.length, targetCount - studyingQuota);

      const pickedStudying = weightedSampleWithoutReplacement(
        studying.map((c) => ({ item: c, weight: computeCardPriority(c, map, now) })),
        studyingQuota,
      );
      const pickedMastered = weightedSampleWithoutReplacement(
        mastered.map((c) => ({ item: c, weight: computeCardPriority(c, map, now) })),
        actualMasteredQuota,
      );

      // Interleave mastered cards smoothly rather than clumping at the end
      return shuffleArray([...pickedStudying, ...pickedMastered]);
    }
  }

  return weightedSampleWithoutReplacement(
    cards.map((c) => ({ item: c, weight: computeCardPriority(c, map, now) })),
    targetCount,
  );
}

/**
 * Inserts a missed card back into an active queue 2-3 turns later for immediate
 * short-term active recall without duplicating adjacent cards.
 */
export function requeueMissedCard<T extends { card: VocabCard; isRetry: boolean }>(
  queue: T[],
  currentIdx: number,
  missedCard: VocabCard,
  offset = 3,
): T[] {
  const nextQueue = [...queue];
  const insertAt = Math.min(nextQueue.length, currentIdx + offset);

  // Avoid inserting right next to the same card
  const alreadyScheduledSoon = nextQueue
    .slice(currentIdx + 1, Math.min(nextQueue.length, currentIdx + offset + 2))
    .some((entry) => entry.card.id === missedCard.id);

  if (alreadyScheduledSoon) return nextQueue;

  nextQueue.splice(insertAt, 0, { card: missedCard, isRetry: true } as T);
  return nextQueue;
}

/**
 * Builds challenging distractors by prioritizing words of the SAME word class
 * and SAME topic (forcing genuine semantic recall instead of grammar guessing).
 */
export function buildSmartDistractors(
  targetCard: VocabCard,
  sourcePool: VocabCard[],
  getMeaning: (card: VocabCard) => string,
  count = 3,
): string[] {
  const targetMeaning = getMeaning(targetCard).trim().toLowerCase();
  const targetPos = normalizeWordClass(targetCard.partOfSpeech);
  const targetTopic = (targetCard.topic || '').trim().toLowerCase();
  const targetIsPhrase = targetCard.word.trim().includes(' ');

  const scoredCandidates = sourcePool
    .filter((c) => c.id !== targetCard.id)
    .map((c) => {
      const meaning = getMeaning(c).trim();
      let score = Math.random() * 1.5; // gentle tie-breaker randomness
      const pos = normalizeWordClass(c.partOfSpeech);
      const topic = (c.topic || '').trim().toLowerCase();
      const isPhrase = c.word.trim().includes(' ');

      if (pos === targetPos) score += 4;
      if (targetTopic && topic === targetTopic) score += 2.5;
      if (isPhrase === targetIsPhrase) score += 1;

      return { meaning, score };
    })
    .filter((item) => item.meaning.length > 0 && item.meaning.toLowerCase() !== targetMeaning)
    .sort((a, b) => b.score - a.score);

  const fallbackDistractors = shuffleArray(
    (targetCard.distractors ?? [])
      .map((d) => d.trim())
      .filter((d) => d.length > 0 && d.toLowerCase() !== targetMeaning),
  );

  const chosen: string[] = [];
  for (const cand of scoredCandidates) {
    if (chosen.length >= count) break;
    if (!chosen.some((m) => m.toLowerCase() === cand.meaning.toLowerCase())) {
      chosen.push(cand.meaning);
    }
  }
  for (const fb of fallbackDistractors) {
    if (chosen.length >= count) break;
    if (!chosen.some((m) => m.toLowerCase() === fb.toLowerCase())) {
      chosen.push(fb);
    }
  }

  return chosen;
}
