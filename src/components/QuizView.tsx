import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Volume2,
  Wand2,
  XCircle,
} from 'lucide-react';
import { APP_IMAGES } from '../data/starterDecks';
import { QuizMode, QuizQuestion, VocabCard, VocabDeck } from '../types';
import { buildLocalQuiz, EnglishAccent, speakText } from '../utils/studyHelpers';
import { StoryImage } from './StoryImage';

interface QuizViewProps {
  decks: VocabDeck[];
  activeDeck: VocabDeck | null;
  cards: VocabCard[];
  accent: EnglishAccent;
  isLoadingCards: boolean;
  onSelectDeck: (deckId: string) => void;
  onCompleteQuiz: (result: {
    deck: VocabDeck;
    mode: QuizMode;
    score: number;
    totalQuestions: number;
  }) => Promise<void>;
  onOpenFlashcards: () => void;
  onGoCreate: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function QuizView({
  decks,
  activeDeck,
  cards,
  accent,
  isLoadingCards,
  onSelectDeck,
  onCompleteQuiz,
  onOpenFlashcards,
  onGoCreate,
}: QuizViewProps) {
  const [mode, setMode] = useState<QuizMode>('multiple-choice');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [spellingInput, setSpellingInput] = useState('');
  const [isAnswered, setIsAnswered] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [score, setScore] = useState(0);
  const [missedQuestions, setMissedQuestions] = useState<QuizQuestion[]>([]);
  const [finished, setFinished] = useState(false);
  const [isGeneratingAiQuiz, setIsGeneratingAiQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  const startLocalQuiz = (targetMode: QuizMode, sourceCards: VocabCard[] = cards) => {
    const built = buildLocalQuiz(sourceCards, targetMode);
    setMode(targetMode);
    setQuestions(built);
    setCurrentIdx(0);
    setSelectedAnswer(null);
    setSpellingInput('');
    setIsAnswered(false);
    setIsCorrect(false);
    setScore(0);
    setMissedQuestions([]);
    setFinished(false);
    setQuizError(null);
  };

  useEffect(() => {
    if (cards.length > 0 && mode !== 'ai-custom') {
      startLocalQuiz(mode, cards);
    } else if (cards.length === 0) {
      setQuestions([]);
      setFinished(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDeck?.id, cards.length]);

  const handleGenerateAiQuiz = async () => {
    if (!activeDeck || cards.length === 0 || isGeneratingAiQuiz) return;
    setIsGeneratingAiQuiz(true);
    setQuizError(null);

    try {
      const response = await fetch('/api/generate-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cards: cards.map((c) => ({
            word: c.word,
            definition: c.definition,
            partOfSpeech: c.partOfSpeech,
            exampleSentence: c.exampleSentence,
          })),
          targetBand: activeDeck.language || 'IELTS Band 7.5',
          explanationLanguage: 'English',
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not generate a fresh AI quiz.');
      }

      interface RawAiQuestion {
        word: string;
        prompt: string;
        options: string[];
        correctAnswer: string;
        explanation: string;
      }

      const rawQs: unknown[] = Array.isArray(data.questions) ? data.questions : [];
      const mapped: QuizQuestion[] = rawQs
        .filter(
          (q: unknown): q is RawAiQuestion =>
            typeof q === 'object' &&
            q !== null &&
            typeof (q as { prompt?: unknown }).prompt === 'string' &&
            Array.isArray((q as { options?: unknown }).options) &&
            typeof (q as { correctAnswer?: unknown }).correctAnswer === 'string',
        )
        .map((q: RawAiQuestion, idx: number) => ({
          id: `ai-q-${idx}-${Date.now()}`,
          cardId: cards.find((c) => c.word.toLowerCase() === q.word.toLowerCase())?.id || `ai-${idx}`,
          word: q.word,
          prompt: q.prompt,
          options: q.options.slice(0, 4),
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          mode: 'ai-custom',
        }));

      if (mapped.length === 0) {
        throw new Error('No quiz questions were returned. Please try again.');
      }

      setMode('ai-custom');
      setQuestions(mapped);
      setCurrentIdx(0);
      setSelectedAnswer(null);
      setSpellingInput('');
      setIsAnswered(false);
      setIsCorrect(false);
      setScore(0);
      setMissedQuestions([]);
      setFinished(false);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Failed to generate AI quiz.');
    } finally {
      setIsGeneratingAiQuiz(false);
    }
  };

  const currentQuestion = questions[currentIdx] ?? null;

  const submitMultipleChoice = (option: string) => {
    if (!currentQuestion || isAnswered) return;
    const right = option.trim().toLowerCase() === currentQuestion.correctAnswer.trim().toLowerCase();
    setSelectedAnswer(option);
    setIsAnswered(true);
    setIsCorrect(right);
    if (right) {
      setScore((s) => s + 1);
    } else {
      setMissedQuestions((prev) => [...prev, currentQuestion]);
    }
  };

  const submitSpelling = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQuestion || isAnswered || !spellingInput.trim()) return;
    const normalizedInput = spellingInput.trim().toLowerCase();
    const normalizedAnswer = currentQuestion.correctAnswer.trim().toLowerCase();
    const right = normalizedInput === normalizedAnswer;
    setSelectedAnswer(spellingInput.trim());
    setIsAnswered(true);
    setIsCorrect(right);
    if (right) {
      setScore((s) => s + 1);
    } else {
      setMissedQuestions((prev) => [...prev, currentQuestion]);
    }
  };

  const handleNext = async () => {
    if (!activeDeck) return;
    if (currentIdx + 1 >= questions.length) {
      setFinished(true);
      await onCompleteQuiz({
        deck: activeDeck,
        mode,
        score,
        totalQuestions: questions.length,
      });
    } else {
      setCurrentIdx((idx) => idx + 1);
      setSelectedAnswer(null);
      setSpellingInput('');
      setIsAnswered(false);
      setIsCorrect(false);
    }
  };

  const handlePracticeMissed = () => {
    if (missedQuestions.length === 0) return;
    const missedIds = new Set(missedQuestions.map((q) => q.cardId));
    const missedCards = cards.filter((c) => missedIds.has(c.id));
    if (missedCards.length > 0) {
      startLocalQuiz(mode === 'ai-custom' ? 'multiple-choice' : mode, missedCards);
    } else {
      setQuestions(missedQuestions);
      setCurrentIdx(0);
      setSelectedAnswer(null);
      setSpellingInput('');
      setIsAnswered(false);
      setIsCorrect(false);
      setScore(0);
      setMissedQuestions([]);
      setFinished(false);
    }
  };

  if (!activeDeck) {
    return (
      <div className="max-w-lg mx-auto text-center bento-card p-10 space-y-5">
        <StoryImage
          src={APP_IMAGES.mascotStudy}
          alt="Mochi mascot"
          className="w-28 h-28 mx-auto rounded-full object-cover border-2 border-[#CBE5B4]"
        />
        <h2 className="font-display text-2xl font-bold text-[#1A1C1A]">
          Pick a deck to start a quiz
        </h2>
        <p className="text-sm text-[#626861]">
          Add your IELTS vocabulary words first, then challenge yourself with interactive quizzes.
        </p>
        <button
          type="button"
          onClick={onGoCreate}
          className="px-6 py-2.5 rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] cursor-pointer"
        >
          Create a Deck
        </button>
      </div>
    );
  }

  const accuracyPct = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;

  return (
    <div className="space-y-8">
      {/* Quiz Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#EFF2EC]">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="quiz-deck-select" className="sr-only">
            Choose quiz deck
          </label>
          <select
            id="quiz-deck-select"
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
          <span className="text-xs text-[#737871]">{activeDeck.language}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 rounded-full bg-[#F4F6F2]" role="tablist">
            {(
              [
                { id: 'multiple-choice', label: 'Meaning Match' },
                { id: 'fill-blank', label: 'IELTS Gap-Fill' },
                { id: 'spelling', label: 'Spelling' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mode === tab.id}
                onClick={() => startLocalQuiz(tab.id)}
                className={`px-3.5 py-1.5 min-h-[34px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === tab.id
                    ? 'bg-[#1A1C1A] text-white'
                    : 'text-[#626861] hover:text-[#1A1C1A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleGenerateAiQuiz()}
            disabled={isGeneratingAiQuiz || cards.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-full bg-[#CBE5B4] text-[#1A1C1A] text-xs font-bold hover:bg-[#BBDCA0] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGeneratingAiQuiz ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Writing IELTS Quiz...</span>
              </>
            ) : (
              <>
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Fresh IELTS AI Quiz</span>
              </>
            )}
          </button>
        </div>
      </div>

      {quizError && (
        <div
          role="alert"
          className="max-w-2xl mx-auto flex items-start gap-2.5 rounded-2xl bg-[#FFF1F3] border border-[#F5C2CB] px-4 py-3 text-sm text-[#9A243C]"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{quizError}</span>
        </div>
      )}

      {isLoadingCards || isGeneratingAiQuiz ? (
        <div className="max-w-2xl mx-auto bento-card p-12 text-center space-y-4">
          <StoryImage
            src={APP_IMAGES.mascotStudy}
            alt="Mochi preparing quiz"
            className="w-24 h-24 mx-auto rounded-full object-cover border-2 border-[#CBE5B4]"
          />
          <p className="font-display text-lg font-bold text-[#1A1C1A]">
            {isGeneratingAiQuiz
              ? 'Mochi is crafting brand-new IELTS quiz questions...'
              : 'Loading your deck...'}
          </p>
          <p className="text-sm text-[#626861]">Almost ready to test your memory.</p>
        </div>
      ) : finished ? (
        /* Celebration Result Screen */
        <div className="max-w-2xl mx-auto bento-card p-8 sm:p-10 space-y-8">
          <div className="text-center space-y-4">
            <StoryImage
              src={APP_IMAGES.mascotCelebration}
              alt="Mochi celebrating with a golden star trophy"
              fallbackLabel="Quiz Complete"
              className="w-36 h-36 mx-auto rounded-full object-cover border-4 border-[#FCE277]"
            />
            <div className="space-y-1.5">
              <h2 className="font-display text-3xl font-bold text-[#1A1C1A]">
                {accuracyPct === 100
                  ? 'Flawless Victory!'
                  : accuracyPct >= 75
                    ? 'Wonderful Study Session!'
                    : 'Great Practice Round!'}
              </h2>
              <p className="font-mono text-base font-medium tabular-nums text-[#626861]">
                {score} / {questions.length} correct · {accuracyPct}% accuracy
              </p>
            </div>
          </div>

          {missedQuestions.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[#EFF2EC]">
              <h3 className="font-display text-base font-bold text-[#1A1C1A]">
                Words to Review ({missedQuestions.length})
              </h3>
              <div className="divide-y divide-[#F1F4EE]">
                {missedQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2"
                  >
                    <span className="font-display font-bold text-[#1A1C1A]">{q.word}</span>
                    <span className="text-sm text-[#626861] sm:text-right">{q.explanation}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                mode === 'ai-custom' ? void handleGenerateAiQuiz() : startLocalQuiz(mode)
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full bg-[#CBE5B4] text-[#1A1C1A] text-sm font-bold hover:bg-[#BBDCA0] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Retry Quiz</span>
            </button>

            {missedQuestions.length > 0 && (
              <button
                type="button"
                onClick={handlePracticeMissed}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full bg-[#FCE277] text-[#1A1C1A] text-sm font-bold hover:brightness-95 transition-all cursor-pointer"
              >
                <span>Practice Missed ({missedQuestions.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenFlashcards}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full border border-[#1A1C1A] bg-white text-sm font-bold text-[#1A1C1A] hover:bg-[#1A1C1A] hover:text-white transition-colors cursor-pointer"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span>Back to Flashcards</span>
            </button>
          </div>
        </div>
      ) : !currentQuestion ? (
        <div className="max-w-xl mx-auto bento-card p-10 text-center space-y-4">
          <h3 className="font-display text-xl font-bold text-[#1A1C1A]">
            This deck has no cards yet
          </h3>
          <button
            type="button"
            onClick={onGoCreate}
            className="px-6 py-2.5 rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] cursor-pointer"
          >
            Add Vocabulary Words
          </button>
        </div>
      ) : (
        /* Active Quiz Question */
        <div className="max-w-2xl mx-auto space-y-5">
          {/* Progress Strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#737871]">
              <span>
                Question {currentIdx + 1} of {questions.length}
              </span>
              <span className="text-[#1A1C1A] font-bold">
                Score {score} / {currentIdx + (isAnswered ? 1 : 0)}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[#EFF2EC] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#CBE5B4] transition-all duration-300"
                style={{
                  width: `${Math.round(((currentIdx + (isAnswered ? 1 : 0)) / questions.length) * 100)}%`,
                }}
              />
            </div>
          </div>

          <div className="bento-card p-6 sm:p-9 space-y-6">
            {/* Question Header */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[#737871]">
                  {currentQuestion.mode === 'ai-custom'
                    ? 'IELTS Paraphrase & Context Quiz'
                    : currentQuestion.mode === 'fill-blank'
                      ? 'IELTS Academic Gap-Fill'
                      : currentQuestion.mode === 'spelling'
                        ? 'Type the IELTS English Word'
                        : 'Choose the Best Meaning'}
                </span>

                {(currentQuestion.mode === 'multiple-choice' ||
                  currentQuestion.mode === 'spelling') && (
                  <button
                    type="button"
                    onClick={() => speakText(currentQuestion.word, accent)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] rounded-full bg-[#F6F8F4] hover:bg-[#CBE5B4] text-xs font-semibold text-[#1A1C1A] transition-colors cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{currentQuestion.mode === 'spelling' ? 'Hear Word' : 'Listen'}</span>
                  </button>
                )}
              </div>

              {currentQuestion.mode === 'multiple-choice' ? (
                <div className="space-y-1">
                  <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1C1A]">
                    {currentQuestion.word}
                  </h2>
                  {currentQuestion.phonetic && (
                    <p className="font-mono text-sm text-[#737871]">{currentQuestion.phonetic}</p>
                  )}
                </div>
              ) : (
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1A1C1A] leading-snug">
                  {currentQuestion.prompt}
                </h2>
              )}

              {currentQuestion.hint && (
                <p className="text-xs font-mono text-[#737871]">{currentQuestion.hint}</p>
              )}
            </div>

            {/* Answer Interaction Area */}
            {currentQuestion.mode === 'spelling' ? (
              <form onSubmit={submitSpelling} className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={spellingInput}
                    disabled={isAnswered}
                    onChange={(e) => setSpellingInput(e.target.value)}
                    placeholder="Type the vocabulary word..."
                    autoFocus
                    className="flex-1 min-h-[48px] rounded-full border border-[#E2E7DE] bg-[#FAFBF9] px-5 py-2.5 text-base font-medium text-[#1A1C1A] placeholder:text-[#90968E] focus:outline-none focus:border-[#1A1C1A] disabled:bg-[#F3F5F0]"
                  />
                  {!isAnswered && (
                    <button
                      type="submit"
                      disabled={!spellingInput.trim()}
                      className="px-6 py-2.5 min-h-[48px] rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Check Answer
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                {currentQuestion.options.map((option, idx) => {
                  const isThisSelected = selectedAnswer === option;
                  const isThisCorrect =
                    option.trim().toLowerCase() ===
                    currentQuestion.correctAnswer.trim().toLowerCase();

                  let optionStyle =
                    'bg-[#FAFBF9] border-[#E6EBE2] text-[#1A1C1A] hover:border-[#1A1C1A] hover:bg-[#F3F8EE]';
                  if (isAnswered) {
                    if (isThisCorrect) {
                      optionStyle = 'bg-[#ECF6E3] border-[#8CC462] text-[#1A1C1A]';
                    } else if (isThisSelected && !isThisCorrect) {
                      optionStyle = 'bg-[#FCE8EE] border-[#E07B93] text-[#8E2036]';
                    } else {
                      optionStyle = 'bg-[#F7F9F5] border-[#EFF2EC] text-[#8C918A]';
                    }
                  }

                  return (
                    <button
                      key={`${currentQuestion.id}-opt-${idx}`}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => submitMultipleChoice(option)}
                      className={`w-full text-left px-4 py-3.5 min-h-[54px] rounded-2xl border transition-colors flex items-start gap-3.5 cursor-pointer disabled:cursor-default ${optionStyle}`}
                    >
                      <span className="font-mono text-xs font-bold mt-0.5 w-7 h-7 rounded-full bg-white border border-current/20 flex items-center justify-center shrink-0">
                        {OPTION_LETTERS[idx] ?? idx + 1}
                      </span>
                      <span className="text-sm sm:text-[15px] leading-snug flex-1">{option}</span>
                      {isAnswered && isThisCorrect && (
                        <CheckCircle2
                          className="w-5 h-5 text-[#2E7D32] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      {isAnswered && isThisSelected && !isThisCorrect && (
                        <XCircle
                          className="w-5 h-5 text-[#C0304F] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Instant Dual-Coded Feedback & Next CTA */}
            {isAnswered && (
              <div
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  isCorrect
                    ? 'bg-[#EFF8E7] border-[#CBE5B4] text-[#1A1C1A]'
                    : 'bg-[#FFF1F3] border-[#F5C2CB] text-[#8E2036]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-display text-base font-bold">
                    {isCorrect ? (
                      <>
                        <CheckCircle2 className="w-5 h-5 text-[#2E7D32]" aria-hidden="true" />
                        <span>Correct!</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-5 h-5 text-[#C0304F]" aria-hidden="true" />
                        <span>Not quite — answer: {currentQuestion.correctAnswer}</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm opacity-90 leading-relaxed">
                    {currentQuestion.explanation}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleNext()}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>
                    {currentIdx + 1 >= questions.length ? 'See Results' : 'Next Question'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
