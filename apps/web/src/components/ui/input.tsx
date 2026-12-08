import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const fieldControlClasses =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors placeholder:text-slate-400 focus-visible:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/15 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-red-500/15';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        fieldControlClasses,
        'read-only:bg-slate-50 read-only:text-slate-600',
        className,
      )}
      {...props}
    />
  );
}
