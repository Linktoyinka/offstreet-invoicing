"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CloseIcon, MenuIcon } from "../icons";
import { ApiStatus } from "./api-status";
import { OrgSwitcher } from "./org-switcher";
import { OrganisationProvider } from "./organisation";
import { SideNav } from "./side-nav";

function Wordmark() {
  return (
    <Link href="/invoices" className="flex min-h-10 items-baseline gap-1.5 rounded-md">
      <span className="text-lg font-extrabold tracking-tight text-primary-600">offstreet</span>
      <span className="text-xs font-semibold text-neutral-500">Invoicing</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (menuOpen && !dialog.open) dialog.showModal();
    if (!menuOpen && dialog.open) dialog.close();
  }, [menuOpen]);

  return (
    <OrganisationProvider>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-white px-3 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>

      <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-neutral-100 bg-white px-3 py-4 lg:flex">
          <div className="px-3 pb-6">
            <Wordmark />
          </div>
          <SideNav pathname={pathname} />
          <div className="mt-auto px-3">
            <ApiStatus />
          </div>
        </aside>

        <div className="flex min-h-dvh min-w-0 flex-col">
          <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-neutral-100 bg-white px-3 sm:px-4 lg:px-6">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation"
              aria-expanded={menuOpen}
              className="grid size-10 shrink-0 place-items-center rounded-md text-neutral-700 hover:bg-neutral-50 lg:hidden"
            >
              <MenuIcon />
            </button>
            <OrgSwitcher />
            <div className="ml-auto flex shrink-0 items-center gap-3">
              <span className="hidden text-right leading-tight sm:block">
                <span className="block font-semibold">Dana Whitford</span>
                <span className="block text-xs text-neutral-500">Parking Services</span>
              </span>
              <span
                className="grid size-9 place-items-center rounded-full bg-primary-700 text-xs font-bold text-white"
                aria-hidden="true"
              >
                DW
              </span>
              <span className="sr-only sm:hidden">Signed in as Dana Whitford, Parking Services</span>
            </div>
          </header>

          <main id="main" tabIndex={-1} className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">
            {children}
          </main>

          <footer className="px-4 pb-6 text-xs text-neutral-500 sm:px-6 lg:px-8">
            Concept by Abdullahi Afolabi. Sample data. Not affiliated with Offstreet.
          </footer>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        aria-label="Navigation"
        onClose={() => setMenuOpen(false)}
        onClick={(event) => {
          // A click on the backdrop lands on the dialog element itself.
          if (event.target === event.currentTarget) setMenuOpen(false);
        }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-white p-0 lg:hidden"
      >
        <div className="flex h-full flex-col px-3 py-3">
          <div className="flex items-center justify-between pb-4 pl-3">
            <Wordmark />
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation"
              className="grid size-10 place-items-center rounded-md text-neutral-700 hover:bg-neutral-50"
            >
              <CloseIcon />
            </button>
          </div>
          <SideNav pathname={pathname} onNavigate={() => setMenuOpen(false)} />
          <div className="mt-auto px-3 pb-2">
            <ApiStatus />
          </div>
        </div>
      </dialog>
    </OrganisationProvider>
  );
}
