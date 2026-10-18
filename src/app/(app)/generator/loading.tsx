import { Skeleton } from "@/components/ui/skeleton";

/** The Create Post screen while it loads: a greeting, the post/video switch, the topic box and the button. */
export default function GeneratorLoading() {
  return (
    <div className="mx-auto w-full max-w-xl space-y-3">
      <Skeleton className="ml-1 h-4 w-44" />
      <div className="space-y-6 rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
        <Skeleton className="h-13 w-full rounded-xl" />
        <div className="space-y-3">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-24 w-full" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="h-8 w-16 rounded-full" />
            <Skeleton className="h-8 w-32 rounded-full" />
          </div>
        </div>
        <Skeleton className="h-12 w-full" />
      </div>
    </div>
  );
}
