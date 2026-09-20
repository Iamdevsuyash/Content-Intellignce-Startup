import { Skeleton } from "@/components/ui/skeleton";

export default function StrategistLoading() {
  return (
    <div className="grid h-[calc(100dvh-8.5rem)] gap-4 lg:grid-cols-[1fr_300px]">
      <div className="flex flex-col rounded-xl bg-card ring-1 ring-foreground/10">
        <div className="flex items-center gap-3 border-b border-border p-4">
          <Skeleton className="size-9 rounded-lg" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="flex-1 space-y-4 p-4">
          <Skeleton className="h-16 w-2/3 rounded-xl" />
          <Skeleton className="ml-auto h-10 w-1/3 rounded-xl" />
          <Skeleton className="h-24 w-3/4 rounded-xl" />
        </div>
        <div className="border-t border-border p-4">
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
      <Skeleton className="hidden rounded-xl lg:block" />
    </div>
  );
}
