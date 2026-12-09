'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/providers/auth-provider';

function WorkspaceSplash() {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="w-full max-w-sm text-center" aria-busy="true" aria-label="Loading workspace">
        <div className="mx-auto mb-5 grid size-14 place-items-center rounded-full bg-ink font-mono text-lg font-semibold text-signal shadow-soft">
          V.
        </div>
        <p className="text-[15px] font-semibold tracking-[-0.02em] text-ink">
          Opening your workspace
        </p>
        <p className="mt-1 text-[12.5px] text-ink-secondary">
          Restoring your session and policy context.
        </p>
        <div className="mx-auto mt-6 h-1 w-40 overflow-hidden rounded-full bg-border">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-ink/50" />
        </div>
      </div>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'anonymous') router.replace('/login');
  }, [status, router]);

  if (status !== 'authenticated') return <WorkspaceSplash />;
  return children;
}
