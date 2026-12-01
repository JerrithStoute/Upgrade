import {
  AppWindow,
  DoorOpen,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarRange,
  Clock,
  Cable,
  Calculator,
  Copy,
  FilePen,
  FileSignature,
  FileStack,
  Layers,
  ListTree,
  Megaphone,
  Package,
  Percent,
  Receipt,
  Ruler,
  Table2,
  Bell,
  Users,
  Variable,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type SettingsPage = { href: string; label: string; about: string; icon: LucideIcon };
export type SettingsGroup = { title: string; icon: LucideIcon; pages: SettingsPage[] };

/**
 * Every Settings page, grouped by the part of the program it sets up — the Settings home lists
 * them, and each page's heading comes from here. Who sees a page: admins all of them; others the
 * ones their position allows (src/lib/access.ts — the lists and QuickBooks).
 */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    title: "Your company",
    icon: Building2,
    pages: [
      { href: "/settings/company", label: "Company profile", about: "Name, address, logo and colors, time zone, backups", icon: Building2 },
      { href: "/settings/security", label: "Security", about: "Two-step sign-in for all users, client portal logins, sign-in log", icon: Users },
      { href: "/settings/notifications", label: "Email notifications", about: "Which emails are sent automatically, and to whom", icon: Bell },
    ],
  },
  {
    title: "Sales",
    icon: Megaphone,
    pages: [{ href: "/settings/lead-sources", label: "Lead sources", about: "Lead sources", icon: Megaphone }],
  },
  {
    title: "Estimates & proposals",
    icon: Calculator,
    pages: [
      { href: "/settings/cost-codes", label: "Cost codes", about: "Your cost code library and its groups", icon: ListTree },
      { href: "/settings/estimate-divisions", label: "Estimate divisions", about: "How cost codes are grouped into divisions and categories", icon: Layers },
      { href: "/settings/estimate-parameters", label: "Estimate parameters", about: "Job values used in quantities, such as square feet", icon: Variable },
      { href: "/settings/markup", label: "Markup, margin & tax", about: "Default table for new estimates, and allowance profit", icon: Percent },
      { href: "/settings/proposals", label: "Proposal defaults", about: "What a new proposal includes, and its layout", icon: FileSignature },
    ],
  },
  {
    title: "Jobs",
    icon: Briefcase,
    pages: [
      { href: "/settings/schedule", label: "Work week & delays", about: "Workdays and delay reasons", icon: CalendarDays },
      { href: "/settings/change-orders", label: "Change order defaults", about: "Default wording, profit and terms for new change orders", icon: FilePen },
      { href: "/settings/time-clock", label: "Time clock", about: "Overtime, rounding, lunch, long shifts, job sites, pay", icon: Clock },
    ],
  },
  {
    title: "Financials",
    icon: Wallet,
    pages: [
      { href: "/settings/invoices", label: "Invoices", about: "Invoice numbers, and what is added to invoices automatically", icon: Receipt },
    ],
  },
  {
    title: "Connections",
    icon: Cable,
    pages: [{ href: "/settings/quickbooks", label: "QuickBooks", about: "Link QuickBooks Online or Desktop", icon: Cable }],
  },
];

/**
 * The Catalog: what you build jobs from and work out of every week — what you buy, how doors and
 * windows are described, lumber, and the templates new jobs start from. (Settings is the set-once part.)
 * Who sees it: admins, and positions with "lists & templates" (src/lib/access.ts).
 */
export const CATALOG_GROUPS: SettingsGroup[] = [
  {
    title: "Items you purchase",
    icon: Package,
    pages: [
      { href: "/catalog/items", label: "Item List", about: "Items you purchase: prices, units, waste, cost codes", icon: Package },
      { href: "/catalog/doors", label: "Doors", about: "Door attributes: the parts you track and their options", icon: DoorOpen },
      { href: "/catalog/windows", label: "Windows", about: "Window attributes: the parts you track and their options", icon: AppWindow },
    ],
  },
  {
    title: "Lumber",
    icon: Ruler,
    pages: [
      { href: "/catalog/member-sizes", label: "Member sizes", about: "Lumber sizes and the lengths you purchase", icon: Ruler },
      { href: "/catalog/span-tables", label: "Span tables", about: "Maximum span for each size", icon: Table2 },
    ],
  },
  {
    title: "Templates",
    icon: FileStack,
    pages: [
      { href: "/catalog/takeoff-templates", label: "Takeoff templates", about: "Your takeoff library", icon: Copy },
      { href: "/catalog/estimate-templates", label: "Estimate templates", about: "Estimate templates for new jobs", icon: FileStack },
      { href: "/catalog/schedule-templates", label: "Schedule templates", about: "Schedule templates for new jobs", icon: CalendarRange },
    ],
  },
];

/** The Settings or Catalog page an address is on (its own page or one inside it), if any. */
export function settingsPageFor(pathname: string, groups: SettingsGroup[] = SETTINGS_GROUPS) {
  for (const g of groups) for (const p of g.pages) if (pathname === p.href || pathname.startsWith(p.href + "/")) return p;
  return null;
}
