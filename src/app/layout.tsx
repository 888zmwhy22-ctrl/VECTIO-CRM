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
import { cookies } from "next/headers";
import { Navigation } from "@/components/layout/navigation";
import { COOKIE_ENTITE, lireEntite } from "@/lib/entite";
import { authentificationLocale, utilisateurCourant } from "@/lib/utilisateur-courant";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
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

/**
 * La couleur de la barre du navigateur suit l’entité active : noir bleuté pour
 * MISTRAL, noir verdi pour CONSULTING. Une barre bleue au-dessus d’une
 * application verte trahirait immédiatement le raccourci.
 */
export async function generateViewport(): Promise<Viewport> {
  const entite = lireEntite((await cookies()).get(COOKIE_ENTITE)?.value);
  return { themeColor: entite === "consulting" ? "#03110a" : "#050a16" };
}

export default async function GabaritRacine({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // L'entité est lue côté SERVEUR pour que `data-entite` soit déjà présent dans
  // le HTML envoyé au navigateur. Sans cela, la page s'afficherait en bleu puis
  // virerait au vert une fois le JavaScript exécuté, à chaque navigation.
  const entite = lireEntite((await cookies()).get(COOKIE_ENTITE)?.value);
  const connexionLocale = authentificationLocale();
  const [utilisateur, utilisateurs] = await Promise.all([
    utilisateurCourant(),
    // La liste ne sert qu'au menu « Vous êtes » du développement : inutile
    // d'interroger la base pour elle quand la connexion Microsoft est active.
    connexionLocale ? listerOptionsUtilisateurs() : Promise.resolve([]),
  ]);

  return (
    <html lang="fr" data-entite={entite} className={policeSans.variable}>
      <body className="fond-vectio font-sans antialiased">
        <div className="flex h-dvh overflow-hidden">
          <Navigation
            entite={entite}
            utilisateurs={utilisateurs}
            utilisateur={utilisateur}
            connexionLocale={connexionLocale}
          />
          {/* `min-w-0` est indispensable : sans lui, un tableau large ferait
              déborder toute la mise en page au lieu de défiler dans sa zone.
              `pt-14` dégage la barre haute du mobile, qui est fixe pour rester
              atteignable après un défilement ; au-dessus de `lg`, la barre
              n'existe pas et le dégagement non plus. */}
          <main className="flex min-w-0 flex-1 flex-col overflow-y-auto pt-14 lg:pt-0">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
