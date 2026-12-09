import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { toneClasses, toneDot, type Tone } from '@/lib/labels';

export function Badge({
  tone = 'neutral',
  children,
  className,
  dot = true,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] leading-none font-medium',
        toneClasses[tone],
        className,
      )}
    >
      {dot ? (
        <span className={cn('size-1.5 rounded-full', toneDot(tone))} aria-hidden="true" />
      ) : null}
      {children}
    </span>
  );
}

export function StatusBadge({
  meta,
  className,
  dot = true,
}: {
  meta: { label: string; tone: Tone };
  className?: string;
  dot?: boolean;
}) {
  return (
    <Badge tone={meta.tone} className={className} dot={dot}>
      {meta.label}
    </Badge>
  );
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full border border-border px-2.5 text-[11px] text-ink-secondary',
        className,
      )}
    >
      {children}
    </span>
  );
}
