import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Edit3,
  HelpCircle,
  Loader2,
  Plus,
  Trash2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { APP_IMAGES } from '../data/starterDecks';
import { QuizAttempt, VocabCard, VocabDeck } from '../types';
import {
  DECK_THEME_STYLES,
  EnglishAccent,
  formatRelativeDate,
  groupCardsByWordClass,
  normalizeWordClass,
  parseWordList,
  speakText,
  WORD_CLASS_META,
} from '../utils/studyHelpers';
import { StoryImage } from './StoryImage';
import { TopicPickerRow } from './TopicPickerRow';

interface DecksViewProps {
  decks: VocabDeck[];
  activeDeck: VocabDeck | null;
  cards: VocabCard[];
  quizHistory: QuizAttempt[];
  accent: EnglishAccent;
  allTopics: string[];
  customTopics: string[];
  onAddCustomTopic: (newTopic: string) => string | null;
  onRemoveCustomTopic: (topicToRemove: string) => void;
  isLoadingCards: boolean;
  isAddingWords: boolean;
  errorMessage: string | null;
  statusMessage: string | null;
  progressMessage: string | null;
  onDismissMessages: () => void;
  onSelectDeck: (deckId: string) => void;
  onOpenFlashcards: (deckId: string) => void;
  onOpenQuiz: (deckId: string) => void;
  onDeleteDeck: (deck: VocabDeck) => Promise<void>;
  onDeleteCard: (deck: VocabDeck, card: VocabCard) => Promise<void>;
  onUpdateCard: (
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
  ) => Promise<void>;
  onAddWordsToDeck: (
    deck: VocabDeck,
    words: string[],
    options: { topic: string; targetBand: string; ieltsFocus: string },
  ) => Promise<void>;
  onGoCreate: () => void;
}

const WORD_CLASS_OPTIONS = ['noun', 'verb', 'adjective', 'adverb', 'phrase'];

const DECK_RING_COLORS = [
  { bg: 'bg-[#F2B6DC]', stroke: '#8CC462' },
  { bg: 'bg-[#BDD7EE]', stroke: '#E7C547' },
  { bg: 'bg-[#CBE5B4]', stroke: '#8CC462' },
  { bg: 'bg-[#FCE277]', stroke: '#1A1C1A' },
];

export function DecksView({
  decks,
  activeDeck,
  cards,
  quizHistory,
  accent,
  allTopics,
  customTopics,
  onAddCustomTopic,
  onRemoveCustomTopic,
  isLoadingCards,
  isAddingWords,
  errorMessage,
  statusMessage,
  progressMessage,
  onDismissMessages,
  onSelectDeck,
  onOpenFlashcards,
  onOpenQuiz,
  onDeleteDeck,
  onDeleteCard,
  onUpdateCard,
  onAddWordsToDeck,
  onGoCreate,
}: DecksViewProps) {
  const [confirmDeleteDeckId, setConfirmDeleteDeckId] = useState<string | null>(null);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    word: '',
    phonetic: '',
    partOfSpeech: 'noun',
    vietnameseMeaning: '',
    topic: 'General Academic',
    definition: '',
    exampleSentence: '',
    mnemonic: '',
  });

  // Add More Words panel state
  const [addWordsText, setAddWordsText] = useState('');
  const [addTopic, setAddTopic] = useState<string>(activeDeck?.topic || 'Environment');
  const [pendingTopicDraft, setPendingTopicDraft] = useState('');
  const [viewMode, setViewMode] = useState<'grouped' | 'list'>('grouped');
  const [topicFilter, setTopicFilter] = useState<string>('all');

  const parsedAddWords = useMemo(() => parseWordList(addWordsText), [addWordsText]);

  const availableTopics = useMemo(() => {
    const set = new Set<string>();
    for (const c of cards) {
      if (c.topic && c.topic.trim()) set.add(c.topic.trim());
    }
    return Array.from(set);
  }, [cards]);

  const filteredCards = useMemo(() => {
    if (topicFilter === 'all') return cards;
    return cards.filter((c) => (c.topic || 'General Academic') === topicFilter);
  }, [cards, topicFilter]);

  const groupedByClass = useMemo(() => groupCardsByWordClass(filteredCards), [filteredCards]);

  const beginEdit = (card: VocabCard) => {
    setEditingCardId(card.id);
    setEditDraft({
      word: card.word,
      phonetic: card.phonetic,
      partOfSpeech: normalizeWordClass(card.partOfSpeech),
      vietnameseMeaning: card.vietnameseMeaning || '',
      topic: card.topic || 'General Academic',
      definition: card.definition,
      exampleSentence: card.exampleSentence,
      mnemonic: card.mnemonic,
    });
  };

  const handleSaveEdit = async (card: VocabCard) => {
    if (!activeDeck || !editDraft.word.trim() || !editDraft.definition.trim()) return;
    await onUpdateCard(activeDeck, card, editDraft);
    setEditingCardId(null);
  };

  const handleAddMoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeck || isAddingWords || parsedAddWords.length === 0) return;
    let resolvedTopic = addTopic.trim() || activeDeck.topic || 'General Academic';
    if (pendingTopicDraft.trim()) {
      const committed = onAddCustomTopic(pendingTopicDraft.trim());
      if (committed) {
        resolvedTopic = committed;
        setAddTopic(committed);
      }
      setPendingTopicDraft('');
    }
    const [bandPart, focusPart] = activeDeck.language.split('·').map((s) => s.trim());
    await onAddWordsToDeck(activeDeck, parsedAddWords, {
      topic: resolvedTopic,
      targetBand: bandPart || 'Band 7.5',
      ieltsFocus: focusPart || 'Academic Writing',
    });
    setAddWordsText('');
  };

  const renderCardRow = (card: VocabCard) => {
    const isEditing = editingCardId === card.id;

    if (isEditing) {
      return (
        <div key={card.id} className="py-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={editDraft.word}
              onChange={(e) => setEditDraft({ ...editDraft, word: e.target.value })}
              placeholder="English word"
              className="rounded-2xl border border-[#E2E7DE] bg-[#FAFBF9] px-3.5 py-2 text-sm font-semibold text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A]"
            />
            <select
              value={editDraft.partOfSpeech}
              onChange={(e) => setEditDraft({ ...editDraft, partOfSpeech: e.target.value })}
              className="rounded-2xl border border-[#E2E7DE] bg-white px-3.5 py-2 text-sm text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A]"
            >
              {WORD_CLASS_OPTIONS.map((cls) => (
                <option key={cls} value={cls}>
                  {WORD_CLASS_META[normalizeWordClass(cls)].shortLabel} (
                  {WORD_CLASS_META[normalizeWordClass(cls)].viLabel})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={editDraft.topic}
              onChange={(e) => setEditDraft({ ...editDraft, topic: e.target.value })}
              placeholder="IELTS Topic"
              className="rounded-2xl border border-[#E2E7DE] bg-[#FAFBF9] px-3.5 py-2 text-sm text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A]"
            />
            <input
              type="text"
              value={editDraft.phonetic}
              onChange={(e) => setEditDraft({ ...editDraft, phonetic: e.target.value })}
              placeholder="IPA phonetic"
              className="rounded-2xl border border-[#E2E7DE] bg-[#FAFBF9] px-3.5 py-2 text-sm font-mono text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A]"
            />
          </div>

          <input
            type="text"
            value={editDraft.vietnameseMeaning}
            onChange={(e) => setEditDraft({ ...editDraft, vietnameseMeaning: e.target.value })}
            placeholder="Vietnamese translation (Nghĩa tiếng Việt)"
            className="w-full rounded-2xl border border-[#E2E7DE] bg-[#FAFBF9] px-3.5 py-2 text-sm text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A]"
          />
          <input
            type="text"
            value={editDraft.definition}
            onChange={(e) => setEditDraft({ ...editDraft, definition: e.target.value })}
            placeholder="English IELTS definition"
            className="w-full rounded-2xl border border-[#E2E7DE] bg-[#FAFBF9] px-3.5 py-2 text-sm text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A]"
          />
          <input
            type="text"
            value={editDraft.exampleSentence}
            onChange={(e) => setEditDraft({ ...editDraft, exampleSentence: e.target.value })}
            placeholder="IELTS exam example sentence"
            className="w-full rounded-2xl border border-[#E2E7DE] bg-[#FAFBF9] px-3.5 py-2 text-sm text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A]"
          />
          <input
            type="text"
            value={editDraft.mnemonic}
            onChange={(e) => setEditDraft({ ...editDraft, mnemonic: e.target.value })}
            placeholder="IELTS collocation & usage tip"
            className="w-full rounded-2xl border border-[#E2E7DE] bg-[#FAFBF9] px-3.5 py-2 text-sm text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A]"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSaveEdit(card)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#CBE5B4] text-[#1A1C1A] text-xs font-bold hover:bg-[#BBDCA0] cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save Changes</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingCardId(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#E2E7DE] bg-white text-xs font-semibold text-[#5B615A] hover:text-[#1A1C1A] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      );
    }

    const clsKey = normalizeWordClass(card.partOfSpeech);
    const clsMeta = WORD_CLASS_META[clsKey];

    return (
      <div
        key={card.id}
        className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
      >
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className="font-display text-lg font-bold text-[#1A1C1A]">{card.word}</span>
            {card.phonetic && (
              <span className="font-mono text-xs text-[#6E736C]">{card.phonetic}</span>
            )}
            <span className={`text-xs font-semibold ${clsMeta.accent}`}>
              · {clsMeta.shortLabel} ({clsMeta.viLabel})
            </span>
            {card.topic && <span className="text-xs text-[#737871]">· {card.topic}</span>}
            {card.mastery === 'mastered' && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E7D32]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Mastered
              </span>
            )}
          </div>

          {card.vietnameseMeaning && (
            <p className="text-sm font-semibold text-[#3D6425]">{card.vietnameseMeaning}</p>
          )}

          <p className="text-sm text-[#353934] leading-relaxed">{card.definition}</p>

          {card.exampleSentence && (
            <p className="text-xs sm:text-sm text-[#626861] italic leading-relaxed">
              IELTS Example: &ldquo;{card.exampleSentence}&rdquo;
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => speakText(card.word, accent)}
            aria-label={`Pronounce ${card.word}`}
            className="w-9 h-9 rounded-full bg-[#F6F8F4] text-[#5B615A] hover:text-[#1A1C1A] hover:bg-[#CBE5B4] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => beginEdit(card)}
            aria-label={`Edit ${card.word}`}
            className="w-9 h-9 rounded-full bg-[#F6F8F4] text-[#5B615A] hover:text-[#1A1C1A] hover:bg-[#FCE277] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Edit3 className="w-4 h-4" aria-hidden="true" />
          </button>
          {activeDeck && (
            <button
              type="button"
              onClick={() => void onDeleteCard(activeDeck, card)}
              aria-label={`Delete ${card.word}`}
              className="w-9 h-9 rounded-full bg-[#F6F8F4] text-[#5B615A] hover:text-[#9A243C] hover:bg-[#FCE2E8] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Library Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#737871]">
            IELTS Vocabulary Library
          </p>
          <h1 className="font-display text-3xl font-bold text-[#1A1C1A]">My IELTS Word Bank</h1>
          <p className="text-sm text-[#626861] font-mono tabular-nums">
            {decks.length} {decks.length === 1 ? 'deck' : 'decks'} ·{' '}
            {decks.reduce((acc, d) => acc + d.cardCount, 0)} total words ·{' '}
            {decks.reduce((acc, d) => acc + d.masteredCount, 0)} mastered
          </p>
        </div>

        <button
          type="button"
          onClick={onGoCreate}
          className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>New Deck</span>
        </button>
      </section>

      {/* Decks Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {decks.map((deck, idx) => {
          const theme = DECK_THEME_STYLES[deck.colorTheme] || DECK_THEME_STYLES.sage;
          const ringPalette = DECK_RING_COLORS[idx % DECK_RING_COLORS.length];
          const pct =
            deck.cardCount > 0 ? Math.round((deck.masteredCount / deck.cardCount) * 100) : 0;
          const isSelected = activeDeck?.id === deck.id;
          const isConfirmingDelete = confirmDeleteDeckId === deck.id;
          const radius = 19;
          const circumference = 2 * Math.PI * radius;
          const dashOffset = circumference - (pct / 100) * circumference;

          return (
            <div
              key={deck.id}
              className={`bento-card overflow-hidden flex flex-col justify-between transition-all ${
                isSelected ? 'ring-2 ring-[#CBE5B4] bg-[#FBFEFA]' : ''
              }`}
            >
              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className={`w-11 h-11 rounded-full ${ringPalette.bg} text-[#1A1C1A] flex items-center justify-center shrink-0`}
                    >
                      <BookOpen className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectDeck(deck.id);
                          setTopicFilter('all');
                          if (deck.topic) setAddTopic(deck.topic);
                        }}
                        className="text-left font-display text-lg font-bold text-[#1A1C1A] hover:text-[#3D6425] transition-colors cursor-pointer leading-snug block truncate max-w-full"
                      >
                        {deck.title}
                      </button>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#737871] font-mono tabular-nums">
                        <span>{deck.cardCount} words</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">{deck.topic || deck.language}</span>
                      </div>
                    </div>
                  </div>

                  {/* Circular Progress Ring + Optional Delete */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="relative w-12 h-12 flex items-center justify-center">
                      <svg className="w-12 h-12 -rotate-90" viewBox="0 0 46 46" aria-hidden="true">
                        <circle
                          cx="23"
                          cy="23"
                          r={radius}
                          fill="none"
                          stroke="#EFF2EC"
                          strokeWidth="3.5"
                        />
                        <circle
                          cx="23"
                          cy="23"
                          r={radius}
                          fill="none"
                          stroke={ringPalette.stroke}
                          strokeWidth="3.5"
                          strokeDasharray={circumference}
                          strokeDashoffset={dashOffset}
                          strokeLinecap="round"
                        />
                      </svg>
                      <span className="absolute text-[10px] font-mono font-bold tabular-nums text-[#1A1C1A]">
                        {pct}%
                      </span>
                    </div>

                    {decks.length > 1 && !isConfirmingDelete && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDeckId(deck.id)}
                        aria-label={`Delete ${deck.title}`}
                        className="w-8 h-8 rounded-full text-[#8C918A] hover:text-[#9A243C] hover:bg-[#FCE2E8] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {deck.description && !isConfirmingDelete && (
                  <p className="text-xs sm:text-sm text-[#626861] line-clamp-2">
                    {deck.description}
                  </p>
                )}

                {isConfirmingDelete ? (
                  <div className="rounded-2xl bg-[#FFF1F3] border border-[#F5C2CB] p-3.5 space-y-2.5">
                    <p className="text-xs font-semibold text-[#9A243C]">
                      Delete this deck and all its cards?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteDeckId(null);
                          void onDeleteDeck(deck);
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[#1A1C1A] text-white text-xs font-semibold hover:bg-[#333833] cursor-pointer"
                      >
                        Yes, Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDeckId(null)}
                        className="px-3.5 py-1.5 rounded-full bg-white border border-[#E2E7DE] text-xs font-semibold text-[#1A1C1A] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenFlashcards(deck.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-full bg-[#1A1C1A] text-white text-xs font-semibold hover:bg-[#333833] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Study</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenQuiz(deck.id)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-full ${theme.surface} text-[#1A1C1A] text-xs font-semibold hover:brightness-95 transition-all whitespace-nowrap cursor-pointer`}
                    >
                      <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Quiz</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDeck(deck.id);
                        setTopicFilter('all');
                        if (deck.topic) setAddTopic(deck.topic);
                      }}
                      className={`px-3.5 py-2 min-h-[40px] rounded-full border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        isSelected
                          ? 'bg-[#CBE5B4] border-[#CBE5B4] text-[#1A1C1A]'
                          : 'bg-white border-[#E2E7DE] text-[#5B615A] hover:bg-[#F6F8F4]'
                      }`}
                    >
                      Words
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Selected Deck: Add More Words with AI + Grouped Word Class Library */}
      {activeDeck && (
        <section className="bento-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#EFF2EC]">
            <div className="flex items-center gap-4">
              <StoryImage
                src={APP_IMAGES.deckFlatlay}
                alt="Pastel stationery notebooks and flashcards"
                fallbackLabel="Deck Words"
                className="w-16 h-12 rounded-2xl object-cover border border-[#ECEFE9] shrink-0 hidden sm:block"
              />
              <div>
                <h2 className="font-display text-2xl font-bold text-[#1A1C1A]">
                  {activeDeck.title}
                </h2>
                <p className="text-xs text-[#737871] font-mono tabular-nums">
                  {cards.length} words · {activeDeck.language} · Updated{' '}
                  {formatRelativeDate(activeDeck.updatedAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {availableTopics.length > 1 && (
                <select
                  aria-label="Filter words by topic"
                  value={topicFilter}
                  onChange={(e) => setTopicFilter(e.target.value)}
                  className="min-h-[38px] rounded-full border border-[#E2E7DE] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1A1C1A] focus:outline-none focus:border-[#1A1C1A] cursor-pointer"
                >
                  <option value="all">All Topics ({cards.length})</option>
                  {availableTopics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              )}

              <div className="inline-flex items-center p-1 rounded-full bg-[#F4F6F2]" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'grouped'}
                  onClick={() => setViewMode('grouped')}
                  className={`px-3.5 py-1.5 min-h-[32px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'grouped'
                      ? 'bg-[#1A1C1A] text-white'
                      : 'text-[#626861] hover:text-[#1A1C1A]'
                  }`}
                >
                  By Word Class
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'list'}
                  onClick={() => setViewMode('list')}
                  className={`px-3.5 py-1.5 min-h-[32px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-[#1A1C1A] text-white'
                      : 'text-[#626861] hover:text-[#1A1C1A]'
                  }`}
                >
                  All Words
                </button>
              </div>
            </div>
          </div>

          {/* Dedicated "Add More Words" Studio inside the deck */}
          <form onSubmit={handleAddMoreSubmit} className="bento-card-soft p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#1A1C1A]">
                  Add More Words to &ldquo;{activeDeck.title}&rdquo;
                </h3>
                <p className="text-xs text-[#626861]">
                  AI sorts words into Noun, Verb, Adjective, Adverb, or Phrase, translates to
                  Vietnamese, and adds IELTS exam examples.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#737871]">
                {parsedAddWords.length} / 80 words &amp; phrases
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <textarea
                rows={3}
                value={addWordsText}
                onChange={(e) => {
                  setAddWordsText(e.target.value);
                  if (errorMessage || statusMessage) onDismissMessages();
                }}
                placeholder="Paste words or long phrases separated by commas or new lines (up to 80 items, e.g. daytime temperatures, towards the end of a period of time, torrential rain...)"
                className="flex-1 rounded-2xl border border-[#E2E7DE] bg-white px-4 py-3 text-sm text-[#1A1C1A] placeholder:text-[#90968E] focus:outline-none focus:border-[#1A1C1A] resize-y leading-relaxed"
              />
              <button
                type="submit"
                disabled={isAddingWords || parsedAddWords.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-full bg-[#CBE5B4] text-[#1A1C1A] text-xs sm:text-sm font-bold hover:bg-[#BBDCA0] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isAddingWords ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Classifying &amp; Translating...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" aria-hidden="true" />
                    <span>Analyze &amp; Add</span>
                  </>
                )}
              </button>
            </div>

            {/* Dedicated Topic Selector + Add New Topic Row */}
            <TopicPickerRow
              idPrefix="deck"
              selectedTopic={addTopic}
              allTopics={allTopics}
              customTopics={customTopics}
              onSelectTopic={setAddTopic}
              onAddCustomTopic={onAddCustomTopic}
              onRemoveCustomTopic={onRemoveCustomTopic}
              activeChipClassName="bg-[#1A1C1A] text-white"
              draftTopic={pendingTopicDraft}
              onDraftTopicChange={setPendingTopicDraft}
            />

            {progressMessage && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-2xl bg-[#F3F8EE] border border-[#CBE5B4] px-3.5 py-2.5 text-xs font-semibold text-[#1A1C1A]"
              >
                <Loader2 className="w-4 h-4 text-[#3D6425] animate-spin shrink-0" aria-hidden="true" />
                <span>{progressMessage}</span>
              </div>
            )}

            {statusMessage && !progressMessage && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-2xl bg-[#EFF8E7] border border-[#CBE5B4] px-3.5 py-2.5 text-xs font-semibold text-[#1A1C1A]"
              >
                <CheckCircle2 className="w-4 h-4 text-[#2E7D32] shrink-0" aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl bg-[#FFF1F3] border border-[#F5C2CB] px-3.5 py-2.5 text-xs font-medium text-[#9A243C]"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}
          </form>

          {/* Word List Grouped by Word Class or Flat List */}
          {isLoadingCards ? (
            <p className="text-sm text-[#737871] py-6 text-center">Loading words...</p>
          ) : filteredCards.length === 0 ? (
            <p className="text-sm text-[#737871] py-6 text-center">
              No words match this filter yet. Type English words above to classify and add them.
            </p>
          ) : viewMode === 'grouped' ? (
            <div className="space-y-7">
              {groupedByClass.map((group) => {
                const meta = WORD_CLASS_META[group.key];
                return (
                  <div key={group.key} className="space-y-1">
                    <div className="flex items-center justify-between pb-2.5 border-b border-[#EFF2EC]">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-3.5 h-3.5 rounded-full ${meta.pillBg} shrink-0`}
                          aria-hidden="true"
                        />
                        <h3 className="font-display text-lg font-bold text-[#1A1C1A]">
                          {meta.label}{' '}
                          <span className="font-sans text-sm font-medium text-[#737871]">
                            · {meta.viLabel}
                          </span>
                        </h3>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#737871]">
                        {group.cards.length} {group.cards.length === 1 ? 'word' : 'words'}
                      </span>
                    </div>
                    <div className="divide-y divide-[#F1F4EE]">
                      {group.cards.map((card) => renderCardRow(card))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-[#F1F4EE]">
              {filteredCards.map((card) => renderCardRow(card))}
            </div>
          )}
        </section>
      )}

      {/* Recent Quiz History Table */}
      {quizHistory.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#1A1C1A]">Recent Quiz History</h2>
          <div className="bento-card overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#EFF2EC] text-xs font-semibold text-[#737871]">
                  <th className="py-3.5 px-5">Deck</th>
                  <th className="py-3.5 px-5">Mode</th>
                  <th className="py-3.5 px-5 text-right">Score</th>
                  <th className="py-3.5 px-5 text-right">Accuracy</th>
                  <th className="py-3.5 px-5 text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F5F0]">
                {quizHistory.slice(0, 10).map((attempt) => {
                  const pct = Math.round(
                    (attempt.score / Math.max(1, attempt.totalQuestions)) * 100,
                  );
                  const modeLabel =
                    attempt.mode === 'ai-custom'
                      ? 'IELTS AI Quiz'
                      : attempt.mode === 'fill-blank'
                        ? 'IELTS Gap-Fill'
                        : attempt.mode === 'spelling'
                          ? 'Spelling'
                          : 'Meaning Match';

                  return (
                    <tr key={attempt.id} className="hover:bg-[#F7F9F5] transition-colors">
                      <td className="py-3.5 px-5 font-semibold text-[#1A1C1A]">
                        {attempt.deckTitle}
                      </td>
                      <td className="py-3.5 px-5 text-[#626861]">{modeLabel}</td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-[#1A1C1A]">
                        {attempt.score} / {attempt.totalQuestions}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums font-bold text-[#2E7D32]">
                        {pct}%
                      </td>
                      <td className="py-3.5 px-5 text-right text-xs text-[#737871]">
                        {formatRelativeDate(attempt.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
