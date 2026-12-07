'use client';

import * as React from 'react';
import * as AvatarPrimitive from '@radix-ui/react-avatar';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

export function Avatar({
  name,
  src,
  className,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  return (
    <AvatarPrimitive.Root
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-sage font-semibold text-ink select-none',
        {
          xs: 'size-6 text-[9px]',
          sm: 'size-8 text-[11px]',
          md: 'size-10 text-[13px]',
          lg: 'size-14 text-lg',
        }[size],
        className,
      )}
    >
      {src ? (
        <AvatarPrimitive.Image src={src} alt={name} className="size-full object-cover" />
      ) : null}
      <AvatarPrimitive.Fallback className="grid size-full place-items-center" delayMs={200}>
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
