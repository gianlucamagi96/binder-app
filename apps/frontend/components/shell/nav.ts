import {
  Award,
  BookOpen,
  Camera,
  Heart,
  Home,
  Layers,
  ChartPie,
  Search,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  description?: string;
  /** Azione principale: nella barra inferiore è il pulsante pieno al centro. */
  featured?: boolean;
};

export const NAV_SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: "Esplora",
    items: [
      { href: "/dashboard", label: "Home", icon: Home },
      { href: "/catalogo", label: "Catalogo", icon: Layers },
      { href: "/gradate", label: "Gradate", icon: Award },
    ],
  },
  {
    label: "La mia collezione",
    items: [
      { href: "/binders", label: "Binder", icon: BookOpen },
      { href: "/collezione", label: "Collezione", icon: ChartPie },
      { href: "/wishlist", label: "Wishlist", icon: Heart },
    ],
  },
  {
    label: "Strumenti",
    items: [{ href: "/scan", label: "Scansiona", icon: Camera }],
  },
];

/**
 * Barra inferiore su smartphone, con la scansione (l'azione chiave) al centro.
 * Wishlist e Profilo sono i pulsanti tondi accanto alla ricerca in alto;
 * cambio gioco ed uscita stanno in Profilo.
 */
export const MOBILE_TABS: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/catalogo", label: "Cerca", icon: Search },
  { href: "/scan", label: "Scansiona", icon: Camera, featured: true },
  { href: "/binders", label: "Binder", icon: BookOpen },
  { href: "/collezione", label: "Collezione", icon: ChartPie },
];

/**
 * Pagina "madre" di una pagina di dettaglio, per il pulsante indietro su
 * smartphone; null per le pagine principali.
 */
export function parentHref(pathname: string): string | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;
  return `/${segments[0]}`;
}

export function isNavActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}
