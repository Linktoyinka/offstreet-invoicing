import type { PermitAmount } from "@offstreet/domain";

/** Selected permits: id to amount, so the total needs no extra request. */
export type Selection = ReadonlyMap<number, number>;

export type SelectionAction =
  | { type: "toggle"; permit: PermitAmount }
  | { type: "set"; permits: readonly PermitAmount[]; selected: boolean }
  | { type: "replace"; permits: readonly PermitAmount[] }
  | { type: "clear" };

export const emptySelection: Selection = new Map();

export function selectionReducer(state: Selection, action: SelectionAction): Selection {
  switch (action.type) {
    case "toggle": {
      const next = new Map(state);
      if (next.has(action.permit.id)) next.delete(action.permit.id);
      else next.set(action.permit.id, action.permit.amountCents);
      return next;
    }
    case "set": {
      const next = new Map(state);
      for (const p of action.permits) {
        if (action.selected) next.set(p.id, p.amountCents);
        else next.delete(p.id);
      }
      return next;
    }
    case "replace":
      return new Map(action.permits.map((p) => [p.id, p.amountCents]));
    case "clear":
      return state.size === 0 ? state : emptySelection;
  }
}

export function selectionTotal(selection: Selection): number {
  let total = 0;
  for (const cents of selection.values()) total += cents;
  return total;
}

/** "all", "some" or "none" of `ids` are selected; drives the header checkbox. */
export function pageSelectionState(selection: Selection, ids: readonly number[]): "all" | "some" | "none" {
  if (ids.length === 0) return "none";
  const selected = ids.filter((id) => selection.has(id)).length;
  if (selected === 0) return "none";
  return selected === ids.length ? "all" : "some";
}
