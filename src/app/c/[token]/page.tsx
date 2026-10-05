import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PortalView } from "@/components/customers/portal-view";
import { loadPortal, publicPortal } from "@/lib/customers/portal";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const view = await loadPortal((await params).token);
  // Private page: never indexed, no referrer leaking the token.
  return { title: view ? `${view.business.name} — your page` : "Link expired", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function CustomerPortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await loadPortal(token, { markRead: true });
  if (!view) notFound();
  return <PortalView token={token} initial={publicPortal(view)} />;
}
