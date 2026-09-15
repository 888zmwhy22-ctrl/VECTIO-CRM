/**
 * =============================================================================
 *  Gabarit racine de l'application
 * =============================================================================
 *  Tout écran du CRM est rendu à l'intérieur de ce composant : la navigation
 *  latérale y est donc déclarée une seule fois, et elle ne se recharge jamais
 *  lors d'un changement de page.
 * =============================================================================
 */

import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Navigation } from "@/components/layout/navigation";
import "./globals.css";

/**
 * Plus Jakarta Sans : sans-serif géométrique, très proche de la typographie
 * des supports VECTIO (formes rondes, graisses lourdes bien tenues).
 * `next/font` télécharge la police au moment du build et la sert depuis votre
 * domaine : aucune requête vers Google au chargement — c'est aussi un point
 * favorable côté RGPD.
 */
const policeSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--police-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "VECTIO CRM",
    template: "%s · VECTIO CRM",
  },
  description:
    "CRM de VECTIO — prospection, comptes clients et pilotage commercial.",
};

export const viewport: Viewport = {
  themeColor: "#070d1a",
};

export default function GabaritRacine({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={policeSans.variable}>
      <body className="font-sans antialiased">
        <div className="flex h-dvh overflow-hidden">
          <Navigation />
          {/* `min-w-0` est indispensable : sans lui, un tableau large ferait
              déborder toute la mise en page au lieu de défiler dans sa zone. */}
          <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
