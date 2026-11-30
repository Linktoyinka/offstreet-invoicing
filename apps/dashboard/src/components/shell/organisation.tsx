"use client";

import type { Organisation } from "@offstreet/domain";
import { useQuery } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useTRPC } from "@/trpc/client";

export type { Organisation };

interface OrganisationState {
  /** Null only while the list is loading for the first time. */
  current: Organisation | null;
  organisations: Organisation[];
  select: (id: string) => void;
}

const STORAGE_KEY = "offstreet-invoicing:organisation";
const OrganisationContext = createContext<OrganisationState | null>(null);

function readStoredId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Loads the organisations from the API and remembers the chosen one in this browser. */
export function OrganisationProvider({ children }: { children: ReactNode }) {
  const trpc = useTRPC();
  const { data: organisations = [] } = useQuery({
    ...trpc.organisations.list.queryOptions(),
    staleTime: 5 * 60_000,
  });
  const [chosenId, setChosenId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : readStoredId(),
  );

  const select = useCallback((id: string) => {
    setChosenId(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // Private mode or blocked storage: the choice lasts for this visit only.
    }
  }, []);

  const value = useMemo<OrganisationState>(
    () => ({
      current: organisations.find((o) => o.id === chosenId) ?? organisations[0] ?? null,
      organisations,
      select,
    }),
    [organisations, chosenId, select],
  );

  return <OrganisationContext.Provider value={value}>{children}</OrganisationContext.Provider>;
}

export function useOrganisation(): OrganisationState {
  const state = useContext(OrganisationContext);
  if (!state) throw new Error("useOrganisation must be used inside OrganisationProvider");
  return state;
}
