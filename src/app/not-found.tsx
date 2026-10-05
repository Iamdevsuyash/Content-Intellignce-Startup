import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/shared/logo";
import { HOME_PATH } from "@/lib/features";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <Logo className="size-10" />
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">The page you are looking for does not exist or has moved.</p>
      <div className="flex gap-2">
        <Button asChild>
          <Link href={HOME_PATH}>Back to the app</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Back to website</Link>
        </Button>
      </div>
    </div>
  );
}
