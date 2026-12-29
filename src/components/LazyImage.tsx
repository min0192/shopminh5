import React, { useState } from 'react';

const SPINNER_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#eab308',
  '#84cc16', '#22c55e', '#10b981', '#06b6d4',
  '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899',
];

export const LazyImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  fit?: 'cover' | 'contain' | 'auto';
}> = ({ src, alt, className = '', fit = 'cover' }) => {
  const [loaded, setLoaded] = useState(false);
  const isAuto = fit === 'auto';

  return (
    <div
      className={`relative overflow-hidden ${
        isAuto ? (loaded ? '' : 'min-h-[140px] bg-slate-100 dark:bg-slate-900') : 'bg-slate-100 dark:bg-slate-900'
      } ${className}`}
    >
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="img-spinner" aria-label="Đang tải ảnh">
            {SPINNER_COLORS.map((color, idx) => (
              <span
                key={idx}
                style={{
                  backgroundColor: color,
                  transform: `rotate(${idx * 30}deg)`,
                  animationDelay: `${-1 + idx * (1 / 12)}s`,
                }}
              />
            ))}
          </div>
        </div>
      )}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={`${
          isAuto
            ? 'w-full h-auto block'
            : `w-full h-full ${fit === 'contain' ? 'object-contain' : 'object-cover'}`
        } transition-all duration-500 ${
          loaded ? 'opacity-100 scale-100' : isAuto ? 'opacity-0' : 'opacity-0 scale-105'
        }`}
      />
    </div>
  );
};
