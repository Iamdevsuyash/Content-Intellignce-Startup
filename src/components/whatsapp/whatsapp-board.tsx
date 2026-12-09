"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { FlaskConical, HeartHandshake, Lock, Settings2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/lib/i18n/client";
import type { WaOverview } from "@/lib/whatsapp/overview";
import { waApi } from "./api";
import { CampaignsPanel } from "./campaigns-panel";
import { ConnectionPanel } from "./connection-panel";
import { ContactsPanel } from "./contacts-panel";
import { InboxPanel } from "./inbox-panel";

export interface BoardContext {
  overview: WaOverview;
  timeZone: string;
  readOnly: boolean;
  reload: () => Promise<void>;
}

interface WhatsappBoardProps {
  initial: WaOverview;
  timeZone: string;
  /** When set, changes are disabled and this explains why. */
  lockedReason?: string;
  /** Show the Inbox tab (flag `whatsappInbox`, read on the server). */
  inbox?: boolean;
}

export function WhatsappBoard({ initial, timeZone, lockedReason, inbox = false }: WhatsappBoardProps) {
  const t = useT();
  const [overview, setOverview] = useState(initial);
  const readOnly = Boolean(lockedReason);

  /** Refetches everything; every change goes through the API so the rules stay on the server. */
  const reload = useCallback(async () => {
    setOverview(await waApi<WaOverview>("GET", "/overview"));
  }, []);

  const ctx: BoardContext = { overview, timeZone, readOnly, reload };
  const connected = overview.account?.status === "connected";
  const optedIn = overview.contacts.filter((c) => c.consentStatus === "opted_in").length;

  return (
    <div className="space-y-6">
      {lockedReason && (
        <div className="inline-flex items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-[11px] text-muted-foreground">
          <Lock className="size-3" /> {lockedReason}
        </div>
      )}

      {overview.setup.provider === "mock" && (
        <Alert>
          <FlaskConical />
          <AlertTitle>Test mode</AlertTitle>
          <AlertDescription>Nothing is sent to real customers. Sending and delivery are simulated so you can try the whole flow. Set WHATSAPP_MARKETING_PROVIDER=meta with your Meta credentials to send for real.</AlertDescription>
        </Alert>
      )}
      {overview.setup.provider === null && (
        <Alert>
          <Settings2 />
          <AlertTitle>WhatsApp marketing is not set up on this deployment</AlertTitle>
          <AlertDescription>
            An administrator needs to set <code>WHATSAPP_MARKETING_PROVIDER</code> (<code>meta</code> for real sending, <code>mock</code> to try it without sending). You can already prepare contacts below.
          </AlertDescription>
        </Alert>
      )}

      <div className="flex gap-2 rounded-lg border border-border bg-surface/60 p-3 text-xs text-muted-foreground">
        <HeartHandshake className="mt-0.5 size-4 shrink-0 text-primary" />
        <p>
          <b>{t("retention.vsCampaignsTitle")}</b> {t("retention.vsCampaignsBody")}{" "}
          <Link href="/retention" className="font-medium text-primary underline underline-offset-2">
            {t("nav.retention")}
          </Link>
          .
        </p>
      </div>

      <Tabs defaultValue={connected ? (inbox ? "inbox" : "campaigns") : "connection"}>
        <TabsList>
          {inbox && <TabsTrigger value="inbox">Inbox</TabsTrigger>}
          <TabsTrigger value="campaigns">
            Campaigns <span className="ml-1.5 opacity-60">{overview.campaigns.length}</span>
          </TabsTrigger>
          <TabsTrigger value="contacts">
            Contacts <span className="ml-1.5 opacity-60">{overview.contacts.length}</span>
          </TabsTrigger>
          <TabsTrigger value="connection">
            Connection
            {!connected && <Badge variant="outline" className="ml-1.5">Set up</Badge>}
          </TabsTrigger>
        </TabsList>
        {inbox && (
          <TabsContent value="inbox" className="mt-4">
            <InboxPanel {...ctx} />
          </TabsContent>
        )}
        <TabsContent value="campaigns" className="mt-4">
          <CampaignsPanel {...ctx} optedIn={optedIn} />
        </TabsContent>
        <TabsContent value="contacts" className="mt-4">
          <ContactsPanel {...ctx} />
        </TabsContent>
        <TabsContent value="connection" className="mt-4">
          <ConnectionPanel {...ctx} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
