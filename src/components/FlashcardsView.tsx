import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Plus,
  RotateCw,
  Shuffle,
  Volume2,
} from 'lucide-react';
import { APP_IMAGES } from '../data/starterDecks';
import { CardMastery, VocabCard, VocabDeck } from '../types';
import {
  EnglishAccent,
  normalizeWordClass,
  shuffleArray,
  speakText,
  WORD_CLASS_META,
  WordClassKey,
} from '../utils/studyHelpers';
import { StoryImage } from './StoryImage';

interface FlashcardsViewProps {
  decks: VocabDeck[];
  activeDeck: VocabDeck | null;
  cards: VocabCard[];
  accent: EnglishAccent;
  onChangeAccent: (accent: EnglishAccent) => void;
  initialWordClass?: 'all' | WordClassKey;
  isLoadingCards: boolean;
  onSelectDeck: (deckId: string) => void;
  onRateCard: (card: VocabCard, mastery: CardMastery) => Promise<void>;
  onStartQuiz: () => void;
  onAddMoreWords: () => void;
  onGoCreate: () => void;
}

type MasteryFilter = 'all' | 'practice' | 'mastered';

export function FlashcardsView({
  decks,
  activeDeck,
  cards,
  accent,
  onChangeAccent,
  initialWordClass = 'all',
  isLoadingCards,
  onSelectDeck,
  onRateCard,
  onStartQuiz,
  onAddMoreWords,
  onGoCreate,
}: FlashcardsViewProps) {
  const [filter, setFilter] = useState<MasteryFilter>('all');
  const [wordClassFilter, setWordClassFilter] = useState<'all' | WordClassKey>(initialWordClass);
  const [definitionFirst, setDefinitionFirst] = useState(false);
  const [shuffledIds, setShuffledIds] = useState<string[] | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  // Sync external word class selection (e.g. clicking a pastel Word Class card on the Dashboard)
  useEffect(() => {
    setWordClassFilter(initialWordClass);
  }, [initialWordClass]);

  // Reset position when switching deck or filter
  useEffect(() => {
    setCurrentIndex(0);
    setIsFlipped(false);
    setShuffledIds(null);
  }, [activeDeck?.id, filter, wordClassFilter]);

  const visibleCards = useMemo(() => {
    const filtered = cards.filter((c) => {
      if (filter === 'mastered' && c.mastery !== 'mastered') return false;
      if (filter === 'practice' && c.mastery === 'mastered') return false;
      if (wordClassFilter !== 'all') {
        const cls = normalizeWordClass(c.partOfSpeech);
        if (wordClassFilter === 'adjective') {
          if (cls !== 'adjective' && cls !== 'adverb' && cls !== 'phrase') return false;
        } else if (cls !== wordClassFilter) {
          return false;
        }
      }
      return true;
    });

    if (!shuffledIds) return filtered;
    const map = new Map(filtered.map((c) => [c.id, c]));
    const ordered: VocabCard[] = [];
    for (const id of shuffledIds) {
      const found = map.get(id);
      if (found) {
        ordered.push(found);
        map.delete(id);
      }
    }
    map.forEach((c) => ordered.push(c));
    return ordered;
  }, [cards, filter, wordClassFilter, shuffledIds]);

  const safeIndex = visibleCards.length > 0 ? Math.min(currentIndex, visibleCards.length - 1) : 0;
  const currentCard = visibleCards[safeIndex] ?? null;

  const goPrev = () => {
    if (visibleCards.length <= 1) return;
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev <= 0 ? visibleCards.length - 1 : prev - 1));
  };

  const goNext = () => {
    if (visibleCards.length <= 1) return;
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev >= visibleCards.length - 1 ? 0 : prev + 1));
  };

  const handleShuffle = () => {
    const ids = shuffleArray(visibleCards.map((c) => c.id));
    setShuffledIds(ids);
    setCurrentIndex(0);
    setIsFlipped(false);
  };

  const handleRate = async (mastery: CardMastery) => {
    if (!currentCard) return;
    await onRateCard(currentCard, mastery);
    setIsFlipped(false);
    if (visibleCards.length > 1) {
      setCurrentIndex((prev) => (prev >= visibleCards.length - 1 ? 0 : prev + 1));
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!currentCard) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === '1') {
        void handleRate('learning');
      } else if (e.key === '2') {
        void handleRate('mastered');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!activeDeck) {
    return (
      <div className="max-w-lg mx-auto text-center bento-card p-10 space-y-5">
        <StoryImage
          src={APP_IMAGES.mascotStudy}
          alt="Mochi mascot with notebook"
          className="w-28 h-28 mx-auto rounded-full object-cover border-2 border-[#CBE5B4]"
        />
        <h2 className="font-display text-2xl font-bold text-[#1A1C1A]">No deck selected yet</h2>
        <p className="text-sm text-[#626861]">
          Create your first IELTS vocabulary deck to start flipping interactive flashcards.
        </p>
        <button
          type="button"
          onClick={onGoCreate}
          className="px-6 py-2.5 rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] transition-colors cursor-pointer"
        >
          Create a Deck
        </button>
      </div>
    );
  }

  const masteredCount = cards.filter((c) => c.mastery === 'mastered').length;
  const practiceCount = cards.length - masteredCount;
  const currentClsMeta = currentCard
    ? WORD_CLASS_META[normalizeWordClass(currentCard.partOfSpeech)]
    : WORD_CLASS_META.noun;

  return (
    <div className="space-y-8">
      {/* Study Controls Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-5 border-b border-[#EFF2EC]">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="flashcard-deck-select" className="sr-only">
            Choose study deck
          </label>
          <select
            id="flashcard-deck-select"
            value={activeDeck.id}
            onChange={(e) => onSelectDeck(e.target.value)}
            className="min-h-[42px] rounded-full border border-[#E2E7DE] bg-white px-4 py-2 font-display text-base font-bold text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A] cursor-pointer"
          >
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title} ({d.cardCount})
              </option>
            ))}
          </select>

          <div className="text-xs text-[#737871] font-mono tabular-nums">
            <span>{activeDeck.language}</span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            <span>
              {masteredCount}/{cards.length} mastered
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Interactive Filter Tabs */}
          <div className="inline-flex items-center p-1 rounded-full bg-[#F4F6F2]" role="tablist">
            {(
              [
                { id: 'all', label: `All (${cards.length})` },
                { id: 'practice', label: `Practice (${practiceCount})` },
                { id: 'mastered', label: `Mastered (${masteredCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-1.5 min-h-[34px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#1A1C1A] text-white'
                    : 'text-[#626861] hover:text-[#1A1C1A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter flashcards by word class"
            value={wordClassFilter}
            onChange={(e) => setWordClassFilter(e.target.value as 'all' | WordClassKey)}
            className="min-h-[40px] rounded-full border border-[#E2E7DE] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A] cursor-pointer"
          >
            <option value="all">All Word Classes</option>
            <option value="noun">Nouns · Danh từ</option>
            <option value="verb">Verbs · Động từ</option>
            <option value="adjective">Adjectives · Tính từ</option>
            <option value="adverb">Adverbs · Trạng từ</option>
            <option value="phrase">Phrases · Cụm từ</option>
          </select>

          <button
            type="button"
            onClick={() => onChangeAccent(accent === 'en-GB' ? 'en-US' : 'en-GB')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-full border border-[#E2E7DE] bg-[#F7F9F5] text-xs font-semibold text-[#1A1C1A] hover:bg-[#CBE5B4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{accent === 'en-GB' ? 'UK Audio' : 'US Audio'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDefinitionFirst((prev) => !prev);
              setIsFlipped(false);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-full border border-[#E2E7DE] bg-white text-xs font-semibold text-[#1A1C1A] hover:bg-[#F7F9F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#626861]" aria-hidden="true" />
            <span>{definitionFirst ? 'Meaning First' : 'Word First'}</span>
          </button>

          <button
            type="button"
            onClick={handleShuffle}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-full border border-[#E2E7DE] bg-white text-xs font-semibold text-[#1A1C1A] hover:bg-[#F7F9F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#626861]" aria-hidden="true" />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            onClick={onAddMoreWords}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-full border border-[#E2E7DE] bg-white text-xs font-semibold text-[#1A1C1A] hover:bg-[#CBE5B4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Words</span>
          </button>

          <button
            type="button"
            onClick={onStartQuiz}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-full bg-[#CBE5B4] text-[#1A1C1A] text-xs font-bold hover:bg-[#BBDCA0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Quiz This Deck</span>
          </button>
        </div>
      </div>

      {/* Main Flashcard Stage */}
      {isLoadingCards ? (
        <div className="max-w-2xl mx-auto h-[380px] bento-card flex items-center justify-center text-sm text-[#737871]">
          Loading your flashcards...
        </div>
      ) : !currentCard ? (
        <div className="max-w-xl mx-auto bento-card p-10 text-center space-y-4">
          <StoryImage
            src={APP_IMAGES.mascotCelebration}
            alt="Celebrating red panda"
            className="w-28 h-28 mx-auto rounded-full object-cover border-2 border-[#FCE277]"
          />
          <h3 className="font-display text-xl font-bold text-[#1A1C1A]">
            {filter === 'practice'
              ? 'Every card in this deck is mastered!'
              : 'No cards match this filter yet'}
          </h3>
          <p className="text-sm text-[#626861]">
            {filter === 'practice'
              ? 'Switch back to All cards to review or jump into an IELTS quiz to test your speed.'
              : 'Show all word classes or add more IELTS words to this deck.'}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setWordClassFilter('all');
              }}
              className="px-5 py-2.5 rounded-full border border-[#1A1C1A] bg-white text-sm font-semibold text-[#1A1C1A] hover:bg-[#1A1C1A] hover:text-white transition-colors cursor-pointer"
            >
              Show All Cards
            </button>
            <button
              type="button"
              onClick={onStartQuiz}
              className="px-5 py-2.5 rounded-full bg-[#CBE5B4] text-[#1A1C1A] text-sm font-bold hover:bg-[#BBDCA0] transition-colors cursor-pointer"
            >
              Take a Quiz
            </button>
          </div>
        </div>
      ) : (
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Card Progress Header */}
          <div className="flex items-center justify-between text-xs text-[#737871]">
            <span className="font-mono tabular-nums font-bold text-[#1A1C1A]">
              Card {safeIndex + 1} of {visibleCards.length}
            </span>
            <div className="flex items-center gap-2">
              {currentCard.mastery === 'mastered' ? (
                <span className="inline-flex items-center gap-1 text-[#2E7D32] font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Mastered
                </span>
              ) : currentCard.mastery === 'learning' ? (
                <span className="font-semibold text-[#946C00]">Still learning</span>
              ) : (
                <span>New word</span>
              )}
            </div>
          </div>

          {/* 3D Flip Card */}
          <div className="perspective-1200">
            <div
              role="button"
              tabIndex={0}
              aria-label={isFlipped ? 'Show front of flashcard' : 'Flip flashcard to see answer'}
              onClick={() => setIsFlipped((f) => !f)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsFlipped((f) => !f);
                }
              }}
              className={`relative w-full min-h-[390px] sm:min-h-[410px] preserve-3d transition-transform duration-300 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1A1C1A] rounded-[28px] ${
                isFlipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* FRONT FACE */}
              <div className="absolute inset-0 backface-hidden bento-card overflow-hidden flex flex-col">
                <div className={`h-2.5 w-full ${currentClsMeta.pillBg}`} />
                <div className="flex-1 p-7 sm:p-10 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold text-[#626861]">
                      {definitionFirst
                        ? 'Meaning'
                        : `${currentClsMeta.shortLabel} (${currentClsMeta.viLabel})${currentCard.topic ? ` · ${currentCard.topic}` : ''}`}
                    </span>
                    {!definitionFirst && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakText(currentCard.word, accent);
                        }}
                        aria-label={`Pronounce ${currentCard.word}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] rounded-full bg-[#F6F8F4] hover:bg-[#CBE5B4] text-xs font-semibold text-[#1A1C1A] transition-colors cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                        <span>Listen ({accent === 'en-GB' ? 'UK' : 'US'})</span>
                      </button>
                    )}
                  </div>

                  <div className="text-center my-auto py-6 space-y-3">
                    {definitionFirst ? (
                      <div className="space-y-2 max-w-lg mx-auto">
                        {currentCard.vietnameseMeaning && (
                          <p className="font-display text-2xl sm:text-3xl font-bold text-[#3D6425]">
                            {currentCard.vietnameseMeaning}
                          </p>
                        )}
                        <p className="text-lg sm:text-xl font-medium text-[#1A1C1A] leading-snug">
                          {currentCard.definition}
                        </p>
                      </div>
                    ) : (
                      <>
                        <h2
                          className={`font-display font-bold text-[#1A1C1A] tracking-tight break-words leading-snug ${
                            currentCard.word.length > 55
                              ? 'text-xl sm:text-2xl'
                              : currentCard.word.length > 26
                                ? 'text-2xl sm:text-3xl'
                                : 'text-4xl sm:text-5xl'
                          }`}
                        >
                          {currentCard.word}
                        </h2>
                        {currentCard.phonetic && (
                          <p className="font-mono text-base text-[#737871]">
                            {currentCard.phonetic}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  <p className="text-center text-xs text-[#8C918A]">
                    Tap card or press Space to reveal{' '}
                    {definitionFirst ? 'word' : 'Vietnamese meaning & IELTS example'}
                  </p>
                </div>
              </div>

              {/* BACK FACE */}
              <div className="absolute inset-0 backface-hidden rotate-y-180 bento-card bg-[#FBFEFA] overflow-hidden flex flex-col">
                <div className={`h-2.5 w-full ${currentClsMeta.pillBg}`} />
                <div className="flex-1 p-7 sm:p-9 flex flex-col justify-between gap-4 overflow-y-auto">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        <h3 className="font-display text-2xl font-bold text-[#1A1C1A]">
                          {currentCard.word}
                        </h3>
                        {currentCard.phonetic && (
                          <span className="font-mono text-xs text-[#737871]">
                            {currentCard.phonetic}
                          </span>
                        )}
                        <span className={`text-xs font-semibold ${currentClsMeta.accent}`}>
                          · {currentClsMeta.shortLabel} ({currentClsMeta.viLabel})
                        </span>
                        {currentCard.topic && (
                          <span className="text-xs text-[#737871]">· {currentCard.topic}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakText(currentCard.exampleSentence || currentCard.word, accent);
                      }}
                      aria-label="Listen to IELTS example sentence"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] rounded-full bg-white border border-[#E2E7DE] text-xs font-semibold text-[#1A1C1A] hover:bg-[#CBE5B4] transition-colors shrink-0 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Read Example</span>
                    </button>
                  </div>

                  <div className="space-y-3.5">
                    {currentCard.vietnameseMeaning && (
                      <p className="font-display text-xl font-bold text-[#3D6425] leading-snug">
                        {currentCard.vietnameseMeaning}
                      </p>
                    )}

                    <p className="text-base font-semibold text-[#1A1C1A] leading-snug">
                      {currentCard.definition}
                    </p>

                    {currentCard.exampleSentence && (
                      <p className="text-sm text-[#4D524C] italic leading-relaxed">
                        &ldquo;{currentCard.exampleSentence}&rdquo;
                      </p>
                    )}

                    {currentCard.mnemonic && (
                      <div className="rounded-2xl bg-[#FEF6D3] border border-[#F5DF8E] px-4 py-3 flex items-start gap-2.5">
                        <Lightbulb
                          className="w-4 h-4 text-[#7C5E08] mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        <p className="text-xs sm:text-sm text-[#4A3904] leading-relaxed">
                          <span className="font-bold">IELTS Tip &amp; Collocations: </span>
                          {currentCard.mnemonic}
                        </p>
                      </div>
                    )}
                  </div>

                  {currentCard.synonyms.length > 0 && (
                    <div className="text-xs text-[#626861] pt-2 border-t border-[#EFF2EC]">
                      <span className="font-bold text-[#1A1C1A]">IELTS Paraphrases: </span>
                      {currentCard.synonyms.join(' · ')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Navigation & Mastery Rating Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={goPrev}
              disabled={visibleCards.length <= 1}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-full border border-[#E2E7DE] bg-white text-sm font-semibold text-[#1A1C1A] hover:bg-[#F6F8F4] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Previous</span>
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleRate('learning')}
                className={`px-5 py-2.5 min-h-[44px] rounded-full border text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  currentCard.mastery === 'learning'
                    ? 'bg-[#FCE277] border-[#FCE277] text-[#1A1C1A]'
                    : 'bg-white border-[#E2E7DE] text-[#5B615A] hover:bg-[#FEF6D3] hover:text-[#1A1C1A]'
                }`}
              >
                Still Learning
              </button>

              <button
                type="button"
                onClick={() => void handleRate('mastered')}
                className={`inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-full border text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  currentCard.mastery === 'mastered'
                    ? 'bg-[#1A1C1A] border-[#1A1C1A] text-white'
                    : 'bg-[#CBE5B4] border-[#CBE5B4] text-[#1A1C1A] hover:bg-[#BBDCA0]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Mastered</span>
              </button>
            </div>

            <button
              type="button"
              onClick={goNext}
              disabled={visibleCards.length <= 1}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-full border border-[#E2E7DE] bg-white text-sm font-semibold text-[#1A1C1A] hover:bg-[#F6F8F4] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <span>Next</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <p className="text-center text-xs text-[#8C918A]">
            Shortcuts: Space to flip · Left / Right arrows to browse · 1 Still Learning · 2 Mastered
          </p>
        </div>
      )}
    </div>
  );
}
