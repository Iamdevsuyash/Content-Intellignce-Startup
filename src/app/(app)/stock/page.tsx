import type { Metadata } from "next";
import { StockView } from "@/components/stock/stock-view";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { segmentOf } from "@/lib/plans";

export const metadata: Metadata = { title: "Stock & Margins" };

export default async function StockPage() {
  const { workspace } = await requireWorkspace();
  const clinic = segmentOf(workspace!.industry) === "clinic";
  return (
    <>
      <PageHeader
        title={clinic ? "Pharmacy Stock" : "Stock & Margins"}
        description="Your real margin on every item after schemes, discounts and credit — and which wholesaler to buy it from."
      />
      <StockView businessName={workspace!.name} />
    </>
  );
}
