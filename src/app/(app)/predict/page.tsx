import type { Metadata } from "next";
import { Suspense } from "react";
import { PredictView } from "@/components/predict/predict-view";
import { accountSignals } from "@/lib/analytics/aggregate";
import { getRepository } from "@/lib/data";
import { requireWorkspace } from "@/lib/auth/session";
import PredictLoading from "./loading";

export const metadata: Metadata = { title: "Predict Performance" };
export const dynamic = "force-dynamic";

export default async function PredictPage() {
  const { workspace } = await requireWorkspace();
  const repo = await getRepository();
  const [trends, posts] = await Promise.all([repo.listTrends(workspace!.id), repo.listPosts(workspace!.id)]);
  const signals = accountSignals(posts);
  return (
    <Suspense fallback={<PredictLoading />}>
      <PredictView trends={trends} signals={signals} industry={workspace?.industry ?? "healthcare-dental"} platforms={workspace?.platforms ?? ["instagram"]} />
    </Suspense>
  );
}
