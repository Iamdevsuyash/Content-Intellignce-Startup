"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Bookmark, Eye } from "lucide-react";
import { PlatformBadge, ScorePill } from "@/components/shared/badges";
import { PostThumb } from "@/components/shared/post-thumb";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { fmtNum, topPosts } from "@/lib/analytics/aggregate";
import { FEATURES } from "@/lib/features";
import type { Post } from "@/lib/types";

export function TopPosts({ posts }: { posts: Post[] }) {
  const top = topPosts(posts, 5);
  return (
    <SectionCard
      title="Best performing posts"
      description="Ranked by performance score"
      actions={
        FEATURES.analytics ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/analytics">
              All posts <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        ) : undefined
      }
      contentClassName="px-2"
    >
      <ul className="space-y-0.5">
        {top.map((p, i) => (
          <motion.li key={p.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.05 }}>
            <PostRow postId={p.id}>
              <span className="w-4 text-center text-xs font-semibold tabular text-muted-foreground">{i + 1}</span>
              <PostThumb post={p} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{p.title}</div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                  <PlatformBadge platform={p.platform} showLabel={false} className="border-0 bg-transparent px-0 py-0" />
                  <span className="inline-flex items-center gap-0.5 tabular">
                    <Eye className="size-3" /> {fmtNum(p.reach)}
                  </span>
                  <span className="inline-flex items-center gap-0.5 tabular">
                    <Bookmark className="size-3" /> {fmtNum(p.saves)}
                  </span>
                  <span className="tabular">{p.engagementRate}% ER</span>
                </div>
              </div>
              <ScorePill score={p.performanceScore} />
            </PostRow>
          </motion.li>
        ))}
      </ul>
    </SectionCard>
  );
}

/** Opens the post in Analytics when that module is enabled; a plain row otherwise. */
function PostRow({ postId, children }: { postId: string; children: React.ReactNode }) {
  const className = "flex items-center gap-3 rounded-md px-2 py-2 transition-colors";
  if (!FEATURES.analytics) return <div className={className}>{children}</div>;
  return (
    <Link href={`/analytics?post=${postId}`} className={`${className} hover:bg-accent/60`}>
      {children}
    </Link>
  );
}
