'use client';

import { cn } from '@/lib/cn';

export interface FilterOption {
  value: string;
  label: string;
  count?: number;
}

export function FilterTabs({
  options,
  value,
  onChange,
  label = 'Filter',
  className,
}: {
  options: FilterOption[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-1 rounded-full bg-surface-inset p-1',
        className,
      )}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            'focus-ring inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium transition-colors',
            value === option.value
              ? 'bg-ink text-surface'
              : 'text-ink-secondary hover:bg-surface-raised hover:text-ink',
          )}
        >
          {option.label}
          {option.count !== undefined ? (
            <span
              className={cn(
                'font-mono text-[9.5px] tabular-nums',
                value === option.value ? 'text-surface/60' : 'text-ink-tertiary',
              )}
            >
              {option.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
