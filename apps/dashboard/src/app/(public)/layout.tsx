import type { ReactNode } from "react";

/** Pages outside the admin dashboard, opened by people who are not signed in. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <main id="main" className="flex-1 px-4 py-8 sm:py-14">
        {children}
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-neutral-500">
        Concept by Abdullahi Afolabi. Sample data. Not affiliated with Offstreet.
      </footer>
    </div>
  );
}
