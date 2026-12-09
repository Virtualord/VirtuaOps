'use client';

import { RefreshCw, TriangleAlert } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';

export function ErrorState({
  error,
  title = 'This view could not load',
  onRetry,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center rounded-card border border-border bg-surface-raised px-6 py-10 text-center">
      <span className="mb-4 grid size-11 place-items-center rounded-full bg-danger-soft text-danger">
        <TriangleAlert className="size-5" aria-hidden="true" />
      </span>
      <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
      <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed text-ink-secondary">
        {errorMessage(error)}
      </p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-5" onClick={onRetry}>
          <RefreshCw aria-hidden="true" />
          Try again
        </Button>
      ) : null}
    </div>
  );
}
