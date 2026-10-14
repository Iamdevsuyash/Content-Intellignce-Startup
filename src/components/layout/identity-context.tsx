"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import { useT } from "@/lib/i18n/client";
import { navMessageKeys, type NavKey } from "@/lib/nav-keys";
import type { WorkspaceIdentity } from "@/lib/theme/identity";

const IdentityContext = createContext<WorkspaceIdentity | null>(null);

export function IdentityProvider({ identity, children }: { identity: WorkspaceIdentity; children: ReactNode }) {
  return <IdentityContext.Provider value={identity}>{children}</IdentityContext.Provider>;
}

export function useIdentity(): WorkspaceIdentity {
  const identity = useContext(IdentityContext);
  if (!identity) throw new Error("useIdentity needs an IdentityProvider");
  return identity;
}

/** The label of a navigation item: in the business's own words where its kind of business has them. */
export function useNavLabel(): (key: NavKey) => string {
  const t = useT();
  const identity = useIdentity();
  return useCallback((key) => identity.nav[key] ?? t(navMessageKeys(key).label), [identity, t]);
}
