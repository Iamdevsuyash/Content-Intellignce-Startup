"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState
      icon={AlertTriangle}
      title="Something went wrong loading this page"
      description={error.message || "An unexpected error occurred."}
      className="mt-10"
      action={
        <Button onClick={reset} variant="outline" size="sm">
          <RotateCcw className="size-4" /> Try again
        </Button>
      }
    />
  );
}
