import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/analytics-view";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Content Analytics" };

export default async function AnalyticsPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { workspace } = await requireWorkspace();
  const searchParams = await props.searchParams;
  const initialPostId = typeof searchParams.post === "string" ? searchParams.post : undefined;
  const repo = await getRepository();
  const posts = await repo.listPosts(workspace!.id);
  return <AnalyticsView posts={posts} initialPostId={initialPostId} />;
}
