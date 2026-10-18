import { CATEGORY_META, type ContentCategory } from "@/lib/types";
import type { accountSignals } from "./aggregate";

/** What this account's own published posts say about a category, once there are enough of them to say anything. */
export function learnedFromPosts(category: ContentCategory, signals: ReturnType<typeof accountSignals>): string | undefined {
  const posts = signals.categoryPosts[category] ?? 0;
  const lift = signals.categoryLift[category];
  if (posts < 3 || lift === undefined || (lift > 0.88 && lift < 1.12)) return undefined;
  return `Your ${CATEGORY_META[category].label.toLowerCase()} posts earn ${lift}× your average engagement (${posts} posts).`;
}
