import type { ComponentType, SVGProps } from "react";
import { CalendarIcon, InvoiceIcon, PermitIcon, ReportIcon, SettingsIcon } from "../icons";

export interface NavItem {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Present only for sections that exist in this build. */
  href?: string;
}

export const navItems: NavItem[] = [
  { label: "Permits", href: "/permits", icon: PermitIcon },
  { label: "Events", icon: CalendarIcon },
  { label: "Invoices", href: "/invoices", icon: InvoiceIcon },
  { label: "Reports", href: "/reports", icon: ReportIcon },
  { label: "Settings", icon: SettingsIcon },
];

export function isActive(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
