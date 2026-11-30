import Link from "next/link";
import { isActive, navItems } from "./nav-items";

interface SideNavProps {
  pathname: string;
  onNavigate?: () => void;
}

/**
 * Sections without a route yet are rendered as plain text, not links, so
 * nothing in the nav pretends to go somewhere it cannot.
 */
export function SideNav({ pathname, onNavigate }: SideNavProps) {
  return (
    <nav aria-label="Main">
      <ul className="space-y-0.5">
        {navItems.map(({ label, href, icon: Icon }) => {
          if (!href) {
            return (
              <li key={label}>
                <span
                  aria-disabled="true"
                  aria-describedby={`nav-later-${label}`}
                  className="flex min-h-10 cursor-not-allowed items-center gap-3 rounded-md px-3 text-neutral-500"
                >
                  <Icon className="shrink-0 text-neutral-400" />
                  <span>{label}</span>
                  <span id={`nav-later-${label}`} className="ml-auto text-xs text-neutral-500">
                    Coming later
                  </span>
                </span>
              </li>
            );
          }

          const active = isActive(href, pathname);
          return (
            <li key={label}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "flex min-h-10 items-center gap-3 rounded-md bg-primary-100 px-3 font-bold text-primary-700"
                    : "flex min-h-10 items-center gap-3 rounded-md px-3 font-semibold text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900"
                }
              >
                <Icon className={active ? "shrink-0 text-primary-600" : "shrink-0 text-neutral-500"} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
