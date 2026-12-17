import { useState } from 'react';
import { BookOpen } from 'lucide-react';

interface StoryImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function StoryImage({ src, alt, className = '', fallbackLabel }: StoryImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#FFF3F5] border border-[#EFE4DC] text-[#9A243C] p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <BookOpen className="w-8 h-8 mb-2 opacity-75" aria-hidden="true" />
        <span className="font-display text-sm font-semibold text-center">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
