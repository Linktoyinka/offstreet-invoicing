import { describe, expect, it } from "vitest";
import { emptySelection, pageSelectionState, selectionReducer, selectionTotal } from "./selection";

const a = { id: 1, amountCents: 1200 };
const b = { id: 2, amountCents: 750 };
const c = { id: 3, amountCents: 3450 };

describe("selectionReducer", () => {
  it("toggles one permit on and off", () => {
    const on = selectionReducer(emptySelection, { type: "toggle", permit: a });
    expect([...on.keys()]).toEqual([1]);
    expect(selectionReducer(on, { type: "toggle", permit: a }).size).toBe(0);
  });

  it("selects and clears a page without touching other pages", () => {
    let state = selectionReducer(emptySelection, { type: "toggle", permit: c });
    state = selectionReducer(state, { type: "set", permits: [a, b], selected: true });
    expect(selectionTotal(state)).toBe(1200 + 750 + 3450);

    state = selectionReducer(state, { type: "set", permits: [a, b], selected: false });
    expect([...state.keys()]).toEqual([3]);
  });

  it("replaces everything for select-all, and clears", () => {
    const state = selectionReducer(new Map([[9, 100]]), { type: "replace", permits: [a, b] });
    expect([...state.keys()]).toEqual([1, 2]);
    expect(selectionReducer(state, { type: "clear" }).size).toBe(0);
  });

  it("does not mutate the previous state", () => {
    const before = selectionReducer(emptySelection, { type: "toggle", permit: a });
    selectionReducer(before, { type: "toggle", permit: b });
    expect(before.size).toBe(1);
  });
});

describe("pageSelectionState", () => {
  it("reports all, some or none of a page", () => {
    const state = new Map([
      [1, 1200],
      [2, 750],
    ]);
    expect(pageSelectionState(state, [1, 2])).toBe("all");
    expect(pageSelectionState(state, [1, 3])).toBe("some");
    expect(pageSelectionState(state, [3])).toBe("none");
    expect(pageSelectionState(state, [])).toBe("none");
  });
});
