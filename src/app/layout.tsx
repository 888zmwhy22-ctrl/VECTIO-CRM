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
import { AnnonceOuverture } from "@/components/layout/annonce-ouverture";
import { BandeauVoirComme } from "@/components/layout/bandeau-voir-comme";
import { BulleActions } from "@/components/layout/bulle-actions";
import { IndicateurBase } from "@/components/layout/indicateur-base";
import { lireBaseActive } from "@/lib/base-active";
import { Navigation } from "@/components/layout/navigation";
import { compterDemandesEnAttente } from "@/lib/services/acces-comptes";
import { lireChallengesVisibles } from "@/lib/services/challenges";
import { MenuProfil } from "@/components/layout/menu-profil";
import { OutilsDeveloppement } from "@/components/layout/outils-developpement";
import { COOKIE_ENTITE, infosEntite, lireEntite } from "@/lib/entite";
import {
  authentificationLocale,
  contexteLecture,
  observateurCourant,
  utilisateurCourant,
} from "@/lib/utilisateur-courant";
import { porteToutesLesPermissions } from "@/lib/services/droits";
import { lireMonProfil } from "@/lib/services/utilisateurs";
import { nomComplet } from "@/lib/utils";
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

  /**
   * L'outil qui change d'identité : en local SEULEMENT, et pour qui porte
   * tout le catalogue de permissions. Le service le revérifie (règle 15) —
   * ce test-ci ne fait qu'éviter d'afficher, et de charger, ce que la personne
   * ne pourrait pas utiliser.
   */
  const contexte = await contexteLecture();
  const outilDIdentite = connexionLocale && porteToutesLesPermissions(contexte);

  const [utilisateur, observateur, utilisateurs, profil, demandesEnAttente, base, challenges] = await Promise.all([
    utilisateurCourant(),
    // Mode « voir comme » : presque toujours `null`. Les deux appels partagent
    // la même résolution d'identité, mémorisée pour la requête — demander les
    // deux ne relit donc pas la base deux fois.
    observateurCourant(),
    // La liste ne sert qu'à l'outil de développement : on n'interroge pas la
    // base pour elle quand il n'a pas lieu d'être, c'est-à-dire presque
    // toujours.
    outilDIdentite ? listerOptionsUtilisateurs() : Promise.resolve([]),
    // Le menu « Mon profil » affiche l'agence et le responsable, que
    // l'identité courante ne porte pas : une lecture de plus par page, et la
    // seule du gabarit qui touche la base pour autre chose que l'identité.
    lireMonProfil(contexte),
    // Les demandes d'accès qui attendent cette personne (lot 9d) : zéro sans
    // la permission d'accorder, et sans requête dans ce cas.
    compterDemandesEnAttente(contexte),
    // Démo ou réelle : sur le poste seulement, et une requête par démarrage.
    lireBaseActive(),
    // Lot 10h : l'entrée « Challenge » n'apparaît que s'il y a quelque chose
    // à y voir. Une lecture par page, comme le compteur des demandes.
    contexte.utilisateurId ? lireChallengesVisibles(contexte) : Promise.resolve([]),
  ]);
  const participeAUnChallengePublic = challenges.some((challenge) => challenge.visibilite === "PUBLIC");

  const moi = profil.succes ? profil.donnees : null;

  const menuProfil = (
    <MenuProfil
      connexionLocale={connexionLocale}
      outilsDeveloppement={
        outilDIdentite ? (
          <OutilsDeveloppement
            utilisateurs={utilisateurs}
            utilisateurCourantId={moi?.id ?? null}
          />
        ) : undefined
      }
      profil={
        moi
          ? {
              prenom: moi.prenom,
              nom: moi.nom,
              email: moi.email,
              intitulePoste: moi.intitulePoste,
              habilitation: moi.habilitation.nom,
              agence: moi.agence?.nom ?? null,
              responsable: moi.responsable
                ? nomComplet(moi.responsable.prenom, moi.responsable.nom)
                : null,
              entite: infosEntite(entite).libelle,
            }
          : null
      }
    />
  );

  return (
    <html
      lang="fr"
      data-entite={entite}
      // LE RÉGLAGE EST POSÉ CÔTÉ SERVEUR, dans le HTML envoyé : s'il attendait
      // le JavaScript, la première page s'animerait sous les yeux de
      // quelqu'un qui a précisément demandé qu'elle ne le fasse pas.
      data-animations={moi?.preferences.animationsReduites ? "reduites" : undefined}
      // Lot 10h : « Grande » agrandit la base du document (`globals.css`) ;
      // toute la charte est en `rem`, donc tout suit.
      data-taille-texte={moi?.preferences.tailleTexte === "grande" ? "grande" : undefined}
      className={policeSans.variable}
    >
      <body className="fond-vectio font-sans antialiased">
        <div className="flex h-dvh overflow-hidden">
          <Navigation
            entite={entite}
            utilisateur={utilisateur}
            profil={menuProfil}
            demandesEnAttente={demandesEnAttente}
            participeAUnChallengePublic={participeAUnChallengePublic}
          />
          {/* `min-w-0` est indispensable : sans lui, un tableau large ferait
              déborder toute la mise en page au lieu de défiler dans sa zone.
              `pt-14` dégage la barre haute du mobile, qui est fixe pour rester
              atteignable après un défilement ; au-dessus de `lg`, la barre
              n'existe pas et le dégagement non plus. */}
          <main className="flex min-w-0 flex-1 flex-col overflow-y-auto pt-14 lg:pt-0">
            {/* --- La barre haute des grands écrans ---
                Sous `lg`, c'est la navigation qui porte sa propre barre (menu
                et bascule d'entité) : celle-ci ferait double emploi, et deux
                barres fixes se recouvriraient. `sticky` et non `fixed` : elle
                vit DANS le conteneur de défilement, donc elle n'a aucun
                dégagement à réserver et ne recouvre jamais le contenu. */}
            <div className="sticky top-0 z-30 hidden h-14 shrink-0 items-center justify-end border-b border-bordure bg-surface-basse/95 px-6 backdrop-blur-sm lg:flex">
              {menuProfil}
            </div>
            {/* LE BANDEAU EST DANS LE GABARIT, donc sur chaque écran : le
                risque du mode « voir comme » est d'oublier qu'on y est, et un
                rappel qu'une page pourrait ne pas afficher ne servirait à
                rien. Il est à l'INTÉRIEUR de `main`, qui est le conteneur de
                défilement : c'est ce qui lui permet de rester collé en haut. */}
            {observateur && utilisateur ? (
              <BandeauVoirComme
                vu={nomComplet(utilisateur.prenom, utilisateur.nom)}
                observateur={nomComplet(observateur.prenom, observateur.nom)}
              />
            ) : null}
            {children}
          </main>
        </div>
        {/* L'ANNONCE EST DANS LE GABARIT, comme le bandeau « voir comme » et
            pour une raison voisine : montée une seule fois, elle ne remonte
            jamais en changeant de page, et surtout elle ne provoque AUCUN
            rendu du contenu au-dessous — un formulaire à moitié rempli le
            reste. Hors du conteneur de défilement : elle est posée sur la
            fenêtre, pas dans la page. */}
        <AnnonceOuverture actif={Boolean(utilisateur)} />
        {/* LA BULLE D'ACTIONS (lot 10c) : montée une fois, posée sur la
            fenêtre, le seul bouton flottant du CRM. */}
        <BulleActions actif={Boolean(utilisateur)} />
        {/* Posé sur la fenêtre, comme l'annonce : il ne suit pas la page et
            se voit donc sur chaque écran, y compris la 404. */}
        {base ? <IndicateurBase base={base} /> : null}
      </body>
    </html>
  );
}
