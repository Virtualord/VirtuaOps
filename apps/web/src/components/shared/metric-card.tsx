import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function MetricCard({
  label,
  value,
  detail,
  icon,
  tone = 'surface',
  className,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
  tone?: 'surface' | 'inset' | 'signal' | 'ink';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-card border p-4 sm:p-5',
        {
          surface: 'border-border bg-surface-raised',
          inset: 'border-border bg-surface-inset/70',
          signal: 'border-signal-strong/40 bg-signal text-signal-ink',
          ink: 'border-transparent bg-rail text-rail-ink',
        }[tone],
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p
          className={cn(
            'text-[11px] font-medium tracking-[0.08em] uppercase',
            tone === 'ink'
              ? 'text-rail-ink/45'
              : tone === 'signal'
                ? 'text-signal-ink/60'
                : 'text-ink-tertiary',
          )}
        >
          {label}
        </p>
        {icon ? (
          <span
            className={cn(
              'grid size-7 place-items-center rounded-full [&_svg]:size-3.5',
              tone === 'ink'
                ? 'bg-white/[0.08] text-rail-ink/70'
                : tone === 'signal'
                  ? 'bg-ink/10 text-signal-ink'
                  : 'bg-surface-inset text-ink-secondary',
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          'data-number mt-3 text-[clamp(0.9rem,4.5vw,2rem)] leading-none font-medium tracking-[-0.045em] break-words sm:mt-4',
          tone === 'ink' ? 'text-rail-ink' : 'text-ink',
        )}
      >
        {value}
      </p>
      {detail ? (
        <div
          className={cn(
            'mt-2.5 text-[11.5px] leading-snug',
            tone === 'ink'
              ? 'text-rail-ink/45'
              : tone === 'signal'
                ? 'text-signal-ink/65'
                : 'text-ink-secondary',
          )}
        >
          {detail}
        </div>
      ) : null}
    </div>
  );
}
