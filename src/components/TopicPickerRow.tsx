import React, { useRef, useState } from 'react';
import { Check, Plus, Tag, X } from 'lucide-react';

interface TopicPickerRowProps {
  idPrefix: string;
  selectedTopic: string;
  allTopics: string[];
  customTopics: string[];
  onSelectTopic: (topic: string) => void;
  onAddCustomTopic: (newTopic: string) => string | null;
  onRemoveCustomTopic: (topicToRemove: string) => void;
  activeChipClassName?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  draftTopic?: string;
  onDraftTopicChange?: (value: string) => void;
}

export function TopicPickerRow({
  idPrefix,
  selectedTopic,
  allTopics,
  customTopics,
  onSelectTopic,
  onAddCustomTopic,
  onRemoveCustomTopic,
  activeChipClassName = 'bg-[#CBE5B4] text-[#1A1C1A]',
  inputRef,
  draftTopic,
  onDraftTopicChange,
}: TopicPickerRowProps) {
  const [internalText, setInternalText] = useState('');
  const [justSavedTopic, setJustSavedTopic] = useState<string | null>(null);
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedInputRef = inputRef ?? localInputRef;

  const newTopicText = draftTopic !== undefined ? draftTopic : internalText;
  const setNewTopicText = (val: string) => {
    if (onDraftTopicChange) {
      onDraftTopicChange(val);
    } else {
      setInternalText(val);
    }
  };

  const customSet = new Set(customTopics.map((t) => t.toLowerCase()));

  const handleAdd = () => {
    const trimmed = newTopicText.trim();
    if (!trimmed) {
      resolvedInputRef.current?.focus();
      return;
    }
    const added = onAddCustomTopic(trimmed);
    if (added) {
      onSelectTopic(added);
      setJustSavedTopic(added);
    }
    setNewTopicText('');
  };

  return (
    <div className="space-y-2.5">
      {/* Row 1: Selectable Topic Pills (wrapped so newly added topics are always immediately visible) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1A1C1A]">
            <Tag className="w-3.5 h-3.5 text-[#5A7A3E]" aria-hidden="true" />
            <span>Choose Topic:</span>
          </span>
          {justSavedTopic && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2E7D32]">
              <Check className="w-3 h-3" aria-hidden="true" />
              <span>Saved &ldquo;{justSavedTopic}&rdquo;</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 py-0.5">
          {allTopics.map((t) => {
            const isActive = selectedTopic.toLowerCase() === t.toLowerCase();
            const isCustom = customSet.has(t.toLowerCase());
            return (
              <div
                key={t}
                className={`inline-flex items-center rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? activeChipClassName
                    : 'bg-[#F5F7F3] border border-[#EAECE7] text-[#5B615A] hover:bg-[#E8F3DE] hover:text-[#1A1C1A]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectTopic(t);
                    setJustSavedTopic(null);
                  }}
                  className={`py-1.5 min-h-[30px] cursor-pointer ${
                    isCustom ? 'pl-3 pr-1.5' : 'px-3'
                  }`}
                >
                  {t}
                </button>
                {isCustom && (
                  <button
                    type="button"
                    aria-label={`Remove topic ${t}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveCustomTopic(t);
                      if (justSavedTopic?.toLowerCase() === t.toLowerCase()) {
                        setJustSavedTopic(null);
                      }
                      if (isActive) {
                        const fallback = allTopics.find(
                          (item) => item.toLowerCase() !== t.toLowerCase(),
                        );
                        onSelectTopic(fallback || 'Environment');
                      }
                    }}
                    className="pr-2 pl-0.5 py-1 text-current/65 hover:text-current cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Row 2: Dedicated Add New Topic Input + Button */}
      <div className="flex items-center gap-2">
        <label htmlFor={`${idPrefix}-new-topic`} className="sr-only">
          Add a new IELTS topic
        </label>
        <input
          ref={resolvedInputRef}
          id={`${idPrefix}-new-topic`}
          type="text"
          maxLength={60}
          value={newTopicText}
          onChange={(e) => {
            setNewTopicText(e.target.value);
            if (justSavedTopic) setJustSavedTopic(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              handleAdd();
            }
          }}
          placeholder="Add new topic (e.g. Travel, Law, Urbanization)..."
          className="flex-1 min-w-0 min-h-[36px] rounded-full border border-dashed border-[#C9D3C3] bg-white px-3.5 py-1.5 text-xs text-[#1A1C1A] placeholder:text-[#8C918A] focus:outline-none focus:border-solid focus:border-[#1A1C1A]"
        />
        <button
          type="button"
          onClick={handleAdd}
          disabled={!newTopicText.trim()}
          className="inline-flex items-center gap-1 px-3.5 py-1.5 min-h-[36px] rounded-full bg-[#1A1C1A] hover:bg-[#333833] text-white text-xs font-semibold disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add Topic</span>
        </button>
      </div>
    </div>
  );
}
