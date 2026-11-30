"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon, ChevronDownIcon } from "../icons";
import { useOrganisation } from "./organisation";

export function OrgSwitcher() {
  const { current, organisations, select } = useOrganisation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!current) {
    return (
      <div className="min-w-0 px-2" aria-busy="true">
        <span className="block h-4 w-48 max-w-full rounded bg-neutral-100" />
        <span className="mt-1.5 block h-3 w-24 rounded bg-neutral-100" />
        <span className="sr-only">Loading organisations</span>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-10 max-w-full items-center gap-2 rounded-md px-2 text-left hover:bg-neutral-50"
      >
        <span className="min-w-0">
          <span className="sr-only">Organisation: </span>
          <span className="block truncate font-bold text-neutral-900">{current.name}</span>
          <span className="block truncate text-xs text-neutral-500">{current.site}</span>
        </span>
        <ChevronDownIcon className="shrink-0 text-neutral-500" width={16} height={16} />
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute left-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-neutral-100 bg-white p-1 shadow-lg"
        >
          <p className="px-3 pt-2 pb-1 text-xs text-neutral-500">Switch organisation</p>
          <ul>
            {organisations.map((org) => {
              const selected = org.id === current.id;
              return (
                <li key={org.id}>
                  <button
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    onClick={() => {
                      select(org.id);
                      setOpen(false);
                      buttonRef.current?.focus();
                    }}
                    className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-1.5 text-left hover:bg-neutral-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{org.name}</span>
                      <span className="block truncate text-xs text-neutral-500">{org.site}</span>
                    </span>
                    {selected && <CheckIcon className="shrink-0 text-primary-600" width={16} height={16} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
