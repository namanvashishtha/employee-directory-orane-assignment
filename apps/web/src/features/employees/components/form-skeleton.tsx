import { Skeleton } from '@/components/ui/skeleton';

export function FormSkeleton() {
  return (
    <div role="status" aria-label="Loading form" className="grid gap-5 md:grid-cols-2">
      {Array.from({ length: 7 }, (_, index) => (
        <div key={index} className={index === 4 ? 'md:col-span-2' : undefined}>
          <Skeleton className="mb-2 h-4 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
    </div>
  );
}
