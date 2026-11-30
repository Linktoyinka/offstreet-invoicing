"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export interface Organisation {
  id: string;
  name: string;
  site: string;
  /** Prefix used on invoice numbers, e.g. QVU-2026-0001. */
  invoicePrefix: string;
}

// Sample organisations. Names are invented for the concept.
export const organisations: Organisation[] = [
  { id: "qvu-main", name: "Qu'Appelle Valley University", site: "Main campus", invoicePrefix: "QVU" },
  { id: "qvu-mj", name: "Qu'Appelle Valley University", site: "Moose Jaw campus", invoicePrefix: "QVM" },
  { id: "wrh", name: "Wascana Regional Hospital", site: "Visitor and staff parking", invoicePrefix: "WRH" },
];

interface OrganisationState {
  current: Organisation;
  select: (id: string) => void;
}

const OrganisationContext = createContext<OrganisationState | null>(null);

export function OrganisationProvider({ children }: { children: ReactNode }) {
  const [currentId, setCurrentId] = useState(organisations[0]!.id);

  const value = useMemo<OrganisationState>(
    () => ({
      current: organisations.find((o) => o.id === currentId) ?? organisations[0]!,
      select: setCurrentId,
    }),
    [currentId],
  );

  return <OrganisationContext.Provider value={value}>{children}</OrganisationContext.Provider>;
}

export function useOrganisation(): OrganisationState {
  const state = useContext(OrganisationContext);
  if (!state) throw new Error("useOrganisation must be used inside OrganisationProvider");
  return state;
}
