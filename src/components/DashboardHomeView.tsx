import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Globe,
  GraduationCap,
  Heart,
  Layers,
  Loader2,
  Minus,
  Plus,
  Sparkles,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react';
import { APP_IMAGES } from '../data/starterDecks';
import { DeckColorTheme, QuizAttempt, VocabCard, VocabDeck } from '../types';
import {
  EnglishAccent,
  groupCardsByWordClass,
  normalizeWordClass,
  parseWordList,
  speakText,
  WORD_CLASS_META,
  WordClassKey,
} from '../utils/studyHelpers';
import { StoryImage } from './StoryImage';
import { TopicPickerRow } from './TopicPickerRow';

interface DashboardHomeViewProps {
  userName: string;
  decks: VocabDeck[];
  activeDeck: VocabDeck | null;
  activeCards: VocabCard[];
  quizHistory: QuizAttempt[];
  accent: EnglishAccent;
  onChangeAccent: (accent: EnglishAccent) => void;
  isGenerating: boolean;
  errorMessage: string | null;
  statusMessage: string | null;
  progressMessage: string | null;
  onDismissMessages: () => void;
  onSelectDeck: (deckId: string) => void;
  onGenerateDeck: (params: {
    words: string[];
    deckTitle: string;
    targetBand: string;
    ieltsFocus: string;
    topic: string;
    colorTheme: DeckColorTheme;
  }) => Promise<void>;
  onAddWordsToDeck: (
    deck: VocabDeck,
    words: string[],
    options: { topic: string; targetBand: string; ieltsFocus: string },
  ) => Promise<void>;
  onOpenFlashcards: (deckId: string, wordClass?: WordClassKey) => void;
  onOpenQuiz: (deckId: string) => void;
  onOpenDecks: () => void;
  addInputFocusKey: number;
  allTopics: string[];
  customTopics: string[];
  onAddCustomTopic: (newTopic: string) => string | null;
  onRemoveCustomTopic: (topicToRemove: string) => void;
}

const FEATURED_TOPICS = [
  { id: 'Environment', label: 'Environment', icon: Globe },
  { id: 'Education', label: 'Education', icon: GraduationCap },
  { id: 'Technology', label: 'Technology', icon: Cpu },
  { id: 'Society', label: 'Society', icon: Users },
] as const;

const BAND_STEPS = ['Band 6.5', 'Band 7.0', 'Band 7.5', 'Band 8.0', 'Band 8.5'];

const CAPSULE_COLORS = [
  'bg-[#CBE5B4] text-[#1A1C1A]',
  'bg-[#FCE277] text-[#1A1C1A]',
  'bg-[#F2B6DC] text-[#1A1C1A]',
  'bg-[#FAF0CA] text-[#1A1C1A]',
];

const DECK_RING_COLORS = [
  { bg: 'bg-[#F2B6DC]', stroke: '#93C46C' },
  { bg: 'bg-[#BDD7EE]', stroke: '#E7C547' },
  { bg: 'bg-[#CBE5B4]', stroke: '#E7C547' },
];

export function DashboardHomeView({
  userName,
  decks,
  activeDeck,
  activeCards,
  quizHistory,
  accent,
  onChangeAccent,
  isGenerating,
  errorMessage,
  statusMessage,
  progressMessage,
  onDismissMessages,
  onSelectDeck,
  onGenerateDeck,
  onAddWordsToDeck,
  onOpenFlashcards,
  onOpenQuiz,
  onOpenDecks,
  addInputFocusKey,
  allTopics,
  customTopics,
  onAddCustomTopic,
  onRemoveCustomTopic,
}: DashboardHomeViewProps) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const newTopicInputRef = useRef<HTMLInputElement | null>(null);
  const [studioMode, setStudioMode] = useState<'add-to-deck' | 'new-deck'>('add-to-deck');
  const [wordsText, setWordsText] = useState('');
  const [deckTitle, setDeckTitle] = useState('');
  const [topic, setTopic] = useState<string>(activeDeck?.topic || 'Environment');
  const [pendingTopicDraft, setPendingTopicDraft] = useState('');
  const [bandIdx, setBandIdx] = useState(2); // Band 7.5
  const [favoriteClasses, setFavoriteClasses] = useState<Record<string, boolean>>({});

  const targetBand = BAND_STEPS[bandIdx] ?? 'Band 7.5';
  const parsedWords = useMemo(() => parseWordList(wordsText), [wordsText]);

  // Focus add-words input when user clicks the black '+' CTA in the left rail
  React.useEffect(() => {
    if (addInputFocusKey > 0) {
      inputRef.current?.focus();
      inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [addInputFocusKey]);

  const grouped = useMemo(() => groupCardsByWordClass(activeCards), [activeCards]);
  const nounCards = useMemo(
    () => grouped.find((g) => g.key === 'noun')?.cards ?? [],
    [grouped],
  );
  const verbCards = useMemo(
    () => grouped.find((g) => g.key === 'verb')?.cards ?? [],
    [grouped],
  );
  const adjCards = useMemo(
    () =>
      activeCards.filter((c) => {
        const k = normalizeWordClass(c.partOfSpeech);
        return k === 'adjective' || k === 'adverb' || k === 'phrase';
      }),
    [activeCards],
  );

  const totalWordsAcrossDecks = useMemo(
    () => decks.reduce((sum, d) => sum + d.cardCount, 0),
    [decks],
  );

  // Calendar calculation for current month
  const calendarData = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const todayDate = now.getDate();

    const weekdayName = now.toLocaleDateString('en-US', { weekday: 'long' });
    const dayMonthLabel = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const activeDays = new Set<number>([todayDate]);
    quizHistory.forEach((q) => {
      const d = new Date(q.createdAt);
      if (d.getMonth() === month && d.getFullYear() === year) activeDays.add(d.getDate());
    });
    decks.forEach((dk) => {
      if (!dk.updatedAt) return;
      const d = new Date(dk.updatedAt);
      if (d.getMonth() === month && d.getFullYear() === year) activeDays.add(d.getDate());
    });

    const cells: Array<{ day: number; inMonth: boolean; isToday: boolean; hasActivity: boolean }> =
      [];
    for (let i = startOffset - 1; i >= 0; i--) {
      cells.push({
        day: prevMonthDays - i,
        inMonth: false,
        isToday: false,
        hasActivity: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        inMonth: true,
        isToday: d === todayDate,
        hasActivity: activeDays.has(d),
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({
        day: cells.length - (startOffset + daysInMonth) + 1,
        inMonth: false,
        isToday: false,
        hasActivity: false,
      });
    }

    return { weekdayName, dayMonthLabel, cells };
  }, [decks, quizHistory]);

  const existingWordSet = useMemo(
    () => new Set(activeCards.map((c) => c.word.trim().toLowerCase())),
    [activeCards],
  );

  const newWordsPreview = useMemo(() => {
    if (studioMode === 'new-deck') return parsedWords;
    return parsedWords.filter((w) => !existingWordSet.has(w.trim().toLowerCase()));
  }, [parsedWords, existingWordSet, studioMode]);

  const duplicateInputCount = parsedWords.length - newWordsPreview.length;

  const handleSubmitWords = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedWords.length === 0 || isGenerating) return;

    let cleanTopic = topic.trim() || 'General Academic';
    if (pendingTopicDraft.trim()) {
      const committed = onAddCustomTopic(pendingTopicDraft.trim());
      if (committed) {
        cleanTopic = committed;
        setTopic(committed);
      }
      setPendingTopicDraft('');
    }

    if (studioMode === 'add-to-deck' && activeDeck) {
      await onAddWordsToDeck(activeDeck, parsedWords, {
        topic: cleanTopic,
        targetBand,
        ieltsFocus: 'Academic Writing',
      });
      setWordsText('');
      return;
    }

    await onGenerateDeck({
      words: parsedWords,
      deckTitle: deckTitle.trim(),
      targetBand,
      ieltsFocus: 'Academic Writing',
      topic: cleanTopic,
      colorTheme: 'sage',
    });
    setWordsText('');
    setDeckTitle('');
  };

  const masteryPct =
    activeCards.length > 0
      ? Math.round(
          (activeCards.filter((c) => c.mastery === 'mastered').length / activeCards.length) * 100,
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Top Greeting + 4 Circular IELTS Topic Pickers (matching reference mockup header) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="text-sm font-medium text-[#7B8079]">Hello, {userName}</p>
          <h1
            className="font-display font-bold text-[#1A1C1A] leading-[1.08] tracking-tight"
            style={{ fontSize: 'clamp(1.85rem, 3vw, 2.55rem)', textWrap: 'balance' }}
          >
            What IELTS words do you want
            <br className="hidden sm:inline" /> to master today?
          </h1>
        </div>

        {/* 4 Circular Topic Quick Selectors */}
        <div className="flex items-center gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-1">
          {FEATURED_TOPICS.map((item) => {
            const Icon = item.icon;
            const isSelected = topic.toLowerCase() === item.id.toLowerCase();
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTopic(item.id)}
                className="inline-flex items-center gap-2.5 pr-3 py-1 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer group"
              >
                <span
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-[#1A1C1A] text-white'
                      : 'bg-[#F6F8F4] border border-[#EAECE7] text-[#1A1C1A] group-hover:bg-[#CBE5B4]'
                  }`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <span
                  className={`text-sm ${
                    isSelected ? 'font-bold text-[#1A1C1A]' : 'font-medium text-[#4D524C]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              newTopicInputRef.current?.focus();
              newTopicInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            className="inline-flex items-center gap-2 pr-3 py-1 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <span className="w-12 h-12 rounded-full border border-dashed border-[#C2CCBC] bg-white text-[#1A1C1A] group-hover:bg-[#CBE5B4] group-hover:border-[#CBE5B4] flex items-center justify-center transition-colors">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-sm font-medium text-[#4D524C] group-hover:text-[#1A1C1A]">
              New Topic
            </span>
          </button>
        </div>
      </div>

      {/* Main 3-Column Bento Grid matching reference image */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ================= COLUMN 1 (LEFT): Calendar + My Decks ================= */}
        <div className="lg:col-span-4 xl:col-span-3 space-y-5">
          {/* Date Pill */}
          <div className="rounded-full bg-white border border-[#ECEFE9] px-5 py-3 flex items-center justify-center gap-1.5 text-base font-display font-bold">
            <span className="text-[#1A1C1A]">{calendarData.weekdayName},</span>
            <span className="text-[#C7A030]">{calendarData.dayMonthLabel}</span>
          </div>

          {/* Study Activity Calendar */}
          <div className="bento-card p-5 space-y-3">
            <div className="grid grid-cols-7 text-center text-[11px] font-medium text-[#8C918A]">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-2 text-center text-xs font-mono tabular-nums">
              {calendarData.cells.map((cell, idx) => {
                if (!cell.inMonth) {
                  return (
                    <span
                      key={`empty-${idx}`}
                      className="h-8 flex items-center justify-center text-[#C4C8C1]"
                    >
                      {cell.day}
                    </span>
                  );
                }

                if (cell.isToday) {
                  return (
                    <button
                      key={`day-${cell.day}`}
                      type="button"
                      onClick={() => activeDeck && onOpenFlashcards(activeDeck.id)}
                      title="Today's IELTS Study Session"
                      className="mx-auto w-8 h-8 rounded-full bg-[#1A1C1A] text-white font-semibold flex items-center justify-center cursor-pointer"
                    >
                      {cell.day}
                    </button>
                  );
                }

                if (cell.hasActivity) {
                  const bg =
                    cell.day % 3 === 0
                      ? 'bg-[#CBE5B4]'
                      : cell.day % 3 === 1
                        ? 'bg-[#FCE277]'
                        : 'bg-[#E5AEA3]';
                  return (
                    <span
                      key={`day-${cell.day}`}
                      title="Studied IELTS vocabulary"
                      className={`mx-auto w-8 h-8 rounded-full ${bg} text-[#1A1C1A] font-semibold flex items-center justify-center`}
                    >
                      {cell.day}
                    </span>
                  );
                }

                return (
                  <span
                    key={`day-${cell.day}`}
                    className="h-8 flex items-center justify-center text-[#2E322D]"
                  >
                    {cell.day}
                  </span>
                );
              })}
            </div>
          </div>

          {/* My Decks Card (matching "My Courses" with circular progress rings) */}
          <div className="bento-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#1A1C1A]">My Decks</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenDecks}
                  className="text-xs font-semibold text-[#6E736C] hover:text-[#1A1C1A] cursor-pointer"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStudioMode('new-deck');
                    inputRef.current?.focus();
                  }}
                  aria-label="Create new IELTS deck"
                  className="w-8 h-8 rounded-full bg-[#1A1C1A] text-white flex items-center justify-center hover:bg-[#333833] cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {decks.slice(0, 4).map((deck, idx) => {
                const pct =
                  deck.cardCount > 0 ? Math.round((deck.masteredCount / deck.cardCount) * 100) : 0;
                const palette = DECK_RING_COLORS[idx % DECK_RING_COLORS.length];
                const isSelected = activeDeck?.id === deck.id;
                const radius = 17;
                const circumference = 2 * Math.PI * radius;
                const dashOffset = circumference - (pct / 100) * circumference;

                return (
                  <button
                    key={deck.id}
                    type="button"
                    onClick={() => onSelectDeck(deck.id)}
                    className={`w-full text-left p-2.5 rounded-2xl flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#F3F8EE] ring-1 ring-[#CBE5B4]' : 'hover:bg-[#F7F9F5]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-full ${palette.bg} text-[#1A1C1A] flex items-center justify-center shrink-0`}
                      >
                        <BookOpen className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#1A1C1A] truncate">{deck.title}</p>
                        <p className="text-[11px] text-[#737871] font-mono tabular-nums truncate">
                          {deck.cardCount} words · {deck.topic || 'IELTS'}
                        </p>
                      </div>
                    </div>

                    {/* Circular Mastery Ring */}
                    <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
                      <svg className="w-11 h-11 -rotate-90" viewBox="0 0 42 42" aria-hidden="true">
                        <circle
                          cx="21"
                          cy="21"
                          r={radius}
                          fill="none"
                          stroke="#EFF1EC"
                          strokeWidth="3.5"
                        />
                        <circle
                          cx="21"
                          cy="21"
                          r={radius}
                          fill="none"
                          stroke={palette.stroke}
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
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ================= COLUMN 2 (CENTER): 3 Steps + Pastel Word Class Cards + Wave + Add Words Studio ================= */}
        <div className="lg:col-span-8 xl:col-span-6 space-y-5">
          {/* 3-Step Navigation Capsules */}
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.focus()}
              className="rounded-full border-[1.5px] border-[#CBE5B4] bg-white px-4 py-3 min-h-[48px] flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-[#1A1C1A] cursor-pointer whitespace-nowrap"
            >
              <span className="w-6 h-6 rounded-full bg-[#CBE5B4] text-[#1A1C1A] font-mono text-xs font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <span>Add Words</span>
            </button>

            <button
              type="button"
              onClick={() => activeDeck && onOpenFlashcards(activeDeck.id)}
              className="rounded-full border border-[#ECEFE9] bg-[#FAFBF9] hover:border-[#CBE5B4] px-4 py-3 min-h-[48px] flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-[#4D524C] hover:text-[#1A1C1A] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="w-6 h-6 rounded-full bg-[#ECEFE9] text-[#4D524C] font-mono text-xs font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <span>Flashcards</span>
            </button>

            <button
              type="button"
              onClick={() => activeDeck && onOpenQuiz(activeDeck.id)}
              className="rounded-full border border-[#ECEFE9] bg-[#FAFBF9] hover:border-[#CBE5B4] px-4 py-3 min-h-[48px] flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-[#4D524C] hover:text-[#1A1C1A] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="w-6 h-6 rounded-full bg-[#ECEFE9] text-[#4D524C] font-mono text-xs font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <span>IELTS Quiz</span>
            </button>
          </div>

          {/* 3 Vibrant Pastel Word Class Cards (Pink / Yellow / Blue matching Grilling / Roasting / Baking) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              {
                key: 'noun' as WordClassKey,
                title: 'Nouns',
                vi: 'Danh từ',
                count: nounCards.length,
                sample: nounCards[0]?.word || 'catalyst',
                bg: 'bg-[#F2B6DC]',
                circleBg: 'bg-[#FFF5FB]',
              },
              {
                key: 'verb' as WordClassKey,
                title: 'Verbs',
                vi: 'Động từ',
                count: verbCards.length,
                sample: verbCards[0]?.word || 'mitigate',
                bg: 'bg-[#FCE277]',
                circleBg: 'bg-[#FFFDF0]',
              },
              {
                key: 'adjective' as WordClassKey,
                title: 'Adjectives',
                vi: 'Tính & Trạng từ',
                count: adjCards.length,
                sample: adjCards[0]?.word || 'ubiquitous',
                bg: 'bg-[#BDD7EE]',
                circleBg: 'bg-[#F3F9FF]',
              },
            ].map((tile) => {
              const isFav = Boolean(favoriteClasses[tile.key]);
              return (
                <div
                  key={tile.key}
                  onClick={() => activeDeck && onOpenFlashcards(activeDeck.id, tile.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (activeDeck) onOpenFlashcards(activeDeck.id, tile.key);
                    }
                  }}
                  className={`${tile.bg} rounded-[28px] p-4 flex flex-col items-center justify-between min-h-[176px] relative transition-transform hover:-translate-y-0.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A1C1A]`}
                >
                  <button
                    type="button"
                    aria-label={`Favorite ${tile.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setFavoriteClasses((prev) => ({ ...prev, [tile.key]: !prev[tile.key] }));
                    }}
                    className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/40 hover:bg-white/70 flex items-center justify-center text-[#1A1C1A] cursor-pointer"
                  >
                    <Heart
                      className={`w-4 h-4 ${isFav ? 'fill-[#1A1C1A]' : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  <div
                    className={`w-20 h-20 rounded-full ${tile.circleBg} border-2 border-white shadow-xs flex flex-col items-center justify-center mt-2`}
                  >
                    <span className="font-mono text-xl font-bold tabular-nums text-[#1A1C1A]">
                      {tile.count}
                    </span>
                    <span className="text-[10px] font-medium text-[#5B615A] max-w-[68px] truncate">
                      {tile.sample}
                    </span>
                  </div>

                  <div className="text-center mt-3">
                    <p className="font-display text-base font-bold text-[#1A1C1A] leading-tight">
                      {tile.title}
                    </p>
                    <p className="text-[11px] font-medium text-[#1A1C1A]/75">{tile.vi}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* IELTS Mastery Wave Timeline (matching the soft green wave curve with floating milestone circles) */}
          <div className="px-2 pt-2 pb-1">
            <div className="relative h-20 flex items-end">
              <svg
                viewBox="0 0 600 84"
                className="w-full h-full overflow-visible"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="ieltsWaveFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#CBE5B4" stopOpacity="0.65" />
                    <stop offset="100%" stopColor="#CBE5B4" stopOpacity="0.04" />
                  </linearGradient>
                </defs>
                <path
                  d="M0,74 C60,74 85,48 145,48 C210,48 235,66 295,46 C360,24 395,58 465,58 C520,58 555,22 600,32 L600,84 L0,84 Z"
                  fill="url(#ieltsWaveFill)"
                />
                <path
                  d="M0,74 C60,74 85,48 145,48 C210,48 235,66 295,46 C360,24 395,58 465,58 C520,58 555,22 600,32"
                  fill="none"
                  stroke="#B8DC9A"
                  strokeWidth="2.5"
                />
              </svg>

              {/* Floating Milestone Nodes */}
              <span className="absolute left-0 bottom-1 px-3 py-1 rounded-full bg-[#1A1C1A] text-white text-[11px] font-semibold">
                {masteryPct}%
              </span>
              <span
                title="Word Classes Sorted"
                className="absolute left-[22%] top-2 w-9 h-9 rounded-full bg-[#1A1C1A] text-white flex items-center justify-center shadow-xs"
              >
                <Layers className="w-4 h-4" aria-hidden="true" />
              </span>
              <span
                title="Vietnamese & IELTS Examples"
                className="absolute left-[50%] top-0 w-9 h-9 rounded-full bg-[#1A1C1A] text-white flex items-center justify-center shadow-xs"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              </span>
              <span
                title={`Target ${targetBand}`}
                className="absolute right-[8%] top-0 w-9 h-9 rounded-full bg-white border border-[#DCE5D5] text-[#1A1C1A] flex items-center justify-center shadow-xs"
              >
                <GraduationCap className="w-4 h-4" aria-hidden="true" />
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-[#737871] pt-1 px-1">
              <span>Band 6.5</span>
              <span>Band 7.0</span>
              <span>Band 7.5</span>
              <span className="font-bold text-[#1A1C1A]">{targetBand} Goal</span>
            </div>
          </div>

          {/* Bottom Interactive Card: Add More Words + Topic Line + Word Bubbles (matching the ingredients grid card) */}
          <form onSubmit={handleSubmitWords} className="bento-card p-5 space-y-4">
            {/* Header + Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 rounded-full bg-[#F4F6F2]" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioMode === 'add-to-deck'}
                  onClick={() => setStudioMode('add-to-deck')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    studioMode === 'add-to-deck'
                      ? 'bg-[#1A1C1A] text-white'
                      : 'text-[#626861] hover:text-[#1A1C1A]'
                  }`}
                >
                  Add More Words
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioMode === 'new-deck'}
                  onClick={() => setStudioMode('new-deck')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    studioMode === 'new-deck'
                      ? 'bg-[#1A1C1A] text-white'
                      : 'text-[#626861] hover:text-[#1A1C1A]'
                  }`}
                >
                  New IELTS Deck
                </button>
              </div>

              <span className="text-xs font-mono tabular-nums text-[#737871]">
                {parsedWords.length} / 80 words &amp; phrases
              </span>
            </div>

            {/* Word & Long Phrase Multi-line Input */}
            <div className="space-y-2.5">
              <textarea
                ref={inputRef}
                rows={3}
                value={wordsText}
                onChange={(e) => {
                  setWordsText(e.target.value);
                  if (errorMessage || statusMessage) onDismissMessages();
                }}
                placeholder="Paste words or long phrases separated by commas or new lines (up to 80 items, e.g. daytime temperatures, towards the end of a period of time, torrential rain...)"
                className="w-full rounded-2xl border border-[#E4E8E0] bg-[#FAFBF9] px-4 py-3 text-sm text-[#1A1C1A] placeholder:text-[#90968E] focus:outline-none focus:border-[#1A1C1A] resize-y leading-relaxed"
              />
              {studioMode === 'new-deck' && (
                <input
                  type="text"
                  maxLength={100}
                  value={deckTitle}
                  onChange={(e) => setDeckTitle(e.target.value)}
                  placeholder="Deck title (optional, e.g. IELTS Weather & Climate)"
                  className="w-full min-h-[42px] rounded-full border border-[#E4E8E0] bg-[#FAFBF9] px-4 py-2 text-sm text-[#1A1C1A] placeholder:text-[#90968E] focus:outline-none focus:border-[#1A1C1A]"
                />
              )}
            </div>

            {/* Dedicated Topic Selector + Add New Topic Row */}
            <TopicPickerRow
              idPrefix="home"
              selectedTopic={topic}
              allTopics={allTopics}
              customTopics={customTopics}
              onSelectTopic={setTopic}
              onAddCustomTopic={onAddCustomTopic}
              onRemoveCustomTopic={onRemoveCustomTopic}
              activeChipClassName="bg-[#CBE5B4] text-[#1A1C1A]"
              inputRef={newTopicInputRef}
              draftTopic={pendingTopicDraft}
              onDraftTopicChange={setPendingTopicDraft}
            />

            {/* Preview ONLY the newly pasted words/phrases ready to be added */}
            {parsedWords.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {newWordsPreview.slice(0, 6).map((w) => (
                  <span
                    key={w}
                    className="px-3 py-1 rounded-full bg-[#F3F8EE] border border-[#DCEAD0] text-xs font-semibold text-[#1A1C1A] max-w-[200px] truncate"
                  >
                    {w}
                  </span>
                ))}
                {newWordsPreview.length > 6 && (
                  <span className="px-2.5 py-1 rounded-full bg-[#F6F8F4] text-xs font-mono font-semibold text-[#5B615A]">
                    +{newWordsPreview.length - 6} more
                  </span>
                )}
                {duplicateInputCount > 0 && (
                  <span className="text-[11px] font-medium text-[#737871]">
                    ({duplicateInputCount} already in deck — will be skipped)
                  </span>
                )}
              </div>
            )}

            {/* Live Progress / Status / Error Feedback */}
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
                className="flex items-center gap-2 rounded-2xl bg-[#EFF8E7] border border-[#CBE5B4] px-3.5 py-2 text-xs font-semibold text-[#1A1C1A]"
              >
                <CheckCircle2 className="w-4 h-4 text-[#2E7D32] shrink-0" aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl bg-[#FFF1F3] border border-[#F5C2CB] px-3.5 py-2 text-xs font-medium text-[#9A243C]"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Bottom Summary + Add & Study Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#EFF2EC]">
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-[#1A1C1A] truncate">
                  {studioMode === 'new-deck'
                    ? `New deck · ${topic}`
                    : `Adding to: ${activeDeck?.title || 'IELTS Study Deck'}`}
                </p>
                <p className="text-xs text-[#737871] truncate">
                  Auto-sorts word class · Vietnamese meaning · {targetBand} IELTS examples
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="submit"
                  disabled={parsedWords.length === 0 || isGenerating}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[42px] rounded-full bg-[#CBE5B4] hover:bg-[#BBDCA0] text-[#1A1C1A] text-xs font-bold disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Analyzing...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{studioMode === 'new-deck' ? 'Create Deck' : 'Add & Sort'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => activeDeck && onOpenFlashcards(activeDeck.id)}
                  className="inline-flex items-center justify-center gap-1 px-5 py-2.5 min-h-[42px] rounded-full border border-[#1A1C1A] bg-white hover:bg-[#1A1C1A] hover:text-white text-[#1A1C1A] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Study</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* ================= COLUMN 3 (RIGHT): Spotlight + Band/Accent Controls + Dark Pill + Pastel Word Capsules ================= */}
        <div className="lg:col-span-12 xl:col-span-3 space-y-4">
          {/* Top Illustrated Spotlight Banner (matching "Prepare ingredients" card) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => activeDeck && onOpenFlashcards(activeDeck.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (activeDeck) onOpenFlashcards(activeDeck.id);
              }
            }}
            className="relative h-44 rounded-[28px] overflow-hidden cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A1C1A]"
          >
            <StoryImage
              src={APP_IMAGES.heroDesk}
              alt="Cozy illustrated IELTS study desk"
              fallbackLabel="Daily IELTS Practice"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/20 flex flex-col items-center justify-center text-center p-5">
              <span className="w-10 h-10 rounded-full bg-white text-[#1A1C1A] flex items-center justify-center mb-2.5 shadow-sm">
                <BookOpen className="w-4 h-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-lg font-bold text-white leading-tight">
                Daily IELTS Practice
              </h2>
              <p className="text-xs text-white/85 mt-1 truncate max-w-full">
                {activeDeck?.title || 'IELTS Academic Core'}
              </p>
            </div>
          </div>

          {/* Band Stepper + UK/US Accent Circles (matching - Amount 2 + | EU | Mtr) */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 flex items-center justify-between rounded-full bg-[#F7F9F5] border border-[#ECEFE9] p-1.5">
              <button
                type="button"
                aria-label="Decrease target IELTS band"
                onClick={() => setBandIdx((i) => Math.max(0, i - 1))}
                disabled={bandIdx === 0}
                className="w-9 h-9 rounded-full bg-[#CBE5B4] text-[#1A1C1A] flex items-center justify-center hover:bg-[#BBDCA0] disabled:opacity-40 cursor-pointer"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="text-center px-2">
                <p className="text-[10px] font-medium text-[#737871] leading-none">Target</p>
                <p className="font-mono text-xs font-bold text-[#1A1C1A] tabular-nums mt-0.5">
                  {targetBand}
                </p>
              </div>
              <button
                type="button"
                aria-label="Increase target IELTS band"
                onClick={() => setBandIdx((i) => Math.min(BAND_STEPS.length - 1, i + 1))}
                disabled={bandIdx === BAND_STEPS.length - 1}
                className="w-9 h-9 rounded-full bg-[#CBE5B4] text-[#1A1C1A] flex items-center justify-center hover:bg-[#BBDCA0] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onChangeAccent('en-GB')}
                aria-pressed={accent === 'en-GB'}
                className={`w-11 h-11 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  accent === 'en-GB'
                    ? 'bg-[#CBE5B4] text-[#1A1C1A]'
                    : 'bg-[#F7F9F5] border border-[#ECEFE9] text-[#5B615A]'
                }`}
              >
                UK
              </button>
              <button
                type="button"
                onClick={() => onChangeAccent('en-US')}
                aria-pressed={accent === 'en-US'}
                className={`w-11 h-11 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  accent === 'en-US'
                    ? 'bg-[#CBE5B4] text-[#1A1C1A]'
                    : 'bg-[#F7F9F5] border border-[#ECEFE9] text-[#5B615A]'
                }`}
              >
                US
              </button>
            </div>
          </div>

          {/* Dark Charcoal Word Bank Capsule (matching "Popular chefs 64") */}
          <button
            type="button"
            onClick={onOpenDecks}
            className="w-full rounded-full bg-[#1A1C1A] hover:bg-[#2C302C] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-full bg-white text-[#1A1C1A] flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-bold text-left leading-tight">
                IELTS Word
                <br />
                Bank
              </span>
              <span className="px-2.5 py-1 rounded-full bg-white/15 font-mono text-xs font-bold tabular-nums">
                {totalWordsAcrossDecks}
              </span>
            </div>

            <div className="flex items-center -space-x-2 shrink-0">
              <StoryImage
                src={APP_IMAGES.mascotStudy}
                alt="Mochi study mascot"
                className="w-9 h-9 rounded-full object-cover border-2 border-[#1A1C1A]"
              />
              <StoryImage
                src={APP_IMAGES.mascotCelebration}
                alt="Mochi celebration mascot"
                className="w-9 h-9 rounded-full object-cover border-2 border-[#1A1C1A]"
              />
            </div>
          </button>

          {/* Stacked Pastel Word Capsules (matching the green/yellow/pink/cream recipe pills) */}
          <div className="space-y-2.5">
            {activeCards.slice(0, 4).map((card, idx) => {
              const colorClass = CAPSULE_COLORS[idx % CAPSULE_COLORS.length];
              const clsMeta = WORD_CLASS_META[normalizeWordClass(card.partOfSpeech)];
              return (
                <div
                  key={card.id}
                  onClick={() => speakText(card.word, accent)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      speakText(card.word, accent);
                    }
                  }}
                  className={`${colorClass} rounded-full pl-5 pr-2.5 py-2.5 flex items-center justify-between gap-3 transition-transform hover:translate-x-0.5 cursor-pointer`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-bold leading-tight truncate">
                      {card.word}
                    </p>
                    <p className="text-[11px] opacity-80 truncate">
                      {card.vietnameseMeaning || card.definition}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="hidden sm:inline text-[10px] font-mono opacity-75">
                      {clsMeta.shortLabel}
                    </span>
                    <button
                      type="button"
                      aria-label={`Pronounce ${card.word}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        speakText(card.word, accent);
                      }}
                      className="w-8 h-8 rounded-full bg-white/75 text-[#1A1C1A] flex items-center justify-center hover:bg-white cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Study ${card.word}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (activeDeck) onOpenFlashcards(activeDeck.id);
                      }}
                      className="w-7 h-7 rounded-full bg-[#1A1C1A] text-white flex items-center justify-center hover:bg-[#333833] cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
