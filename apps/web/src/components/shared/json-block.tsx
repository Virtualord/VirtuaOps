'use client';

import { useState } from 'react';
import { Check, ChevronDown, Copy } from 'lucide-react';
import { cn } from '@/lib/cn';

export function JsonBlock({
  value,
  label,
  defaultOpen = false,
  className,
}: {
  value: unknown;
  label?: string;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);
  const text = JSON.stringify(value ?? null, null, 2);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_600);
    } catch {
      // Clipboard access can be denied; the value remains selectable.
    }
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-control border border-border bg-surface-inset/60',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          className="focus-ring inline-flex min-w-0 flex-1 items-center gap-1.5 rounded-sm text-left font-mono text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase transition-colors hover:text-ink"
          aria-expanded={open}
        >
          <ChevronDown
            className={cn('size-3 transition-transform', open && 'rotate-180')}
            aria-hidden="true"
          />
          <span className="truncate">{label ?? 'Raw data'}</span>
        </button>
        <button
          type="button"
          onClick={() => void copy()}
          className="focus-ring inline-flex items-center gap-1 rounded-full px-1.5 py-1 text-[10px] text-ink-tertiary transition-colors hover:bg-surface hover:text-ink"
          aria-label={copied ? 'Copied' : 'Copy JSON'}
        >
          {copied ? (
            <Check className="size-3" aria-hidden="true" />
          ) : (
            <Copy className="size-3" aria-hidden="true" />
          )}
        </button>
      </div>
      {open ? (
        <pre className="max-h-72 overflow-auto p-3 font-mono text-[10.5px] leading-relaxed text-ink-secondary">
          {text}
        </pre>
      ) : null}
    </div>
  );
}
