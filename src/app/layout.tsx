/**
 * =============================================================================
 *  Gabarit racine de l'application
 * =============================================================================
 *  Tout écran du CRM est rendu à l'intérieur de ce composant : la navigation
 *  latérale y est donc déclarée une seule fois, et elle ne se recharge jamais
 *  lors d'un changement de page.
 * =============================================================================
 */

import { FonctionsActives } from "@/components/fonctions/fonctions-actives";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Celebrations } from "@/components/layout/celebrations";
import { FluxAnnonces } from "@/components/layout/flux-annonces";
import { Suspense } from "react";
import { BarreNavigation } from "@/components/layout/barre-navigation";
import { lireAnimationsActives, lireSonsActifs } from "@/lib/services/animations";
import { BandeauVoirComme } from "@/components/layout/bandeau-voir-comme";
import { BanniereNouveautes } from "@/components/layout/banniere-nouveautes";
import { lireNouveautesAAfficher } from "@/lib/services/nouveautes";
import { versionCrm } from "@/lib/version";
import { BulleActions } from "@/components/layout/bulle-actions";
import { FenetreMoulinette } from "@/components/moulinette/fenetre-moulinette";
import { fonctionsActives } from "@/lib/interrupteurs";
import { IndicateurBase } from "@/components/layout/indicateur-base";
import { lireBaseActive } from "@/lib/base-active";
import { Navigation } from "@/components/layout/navigation";
import { compterDemandesEnAttente } from "@/lib/services/acces-comptes";
import { lireChallengesVisibles } from "@/lib/services/challenges";
import { MenuProfil } from "@/components/layout/menu-profil";
import { OutilsDeveloppement } from "@/components/layout/outils-developpement";
import { infosEntite, peutChangerDeSociete } from "@/lib/entite";
import { couleursBarreNavigateur } from "@/lib/couleur-barre-navigateur";
import { lireTheme } from "@/lib/referentiels";
import {
  authentificationLocale,
  contexteLecture,
  entiteActive,
  observateurCourant,
  utilisateurCourant,
} from "@/lib/utilisateur-courant";
import { porteToutesLesPermissions } from "@/lib/services/droits";
import { lireMonProfil } from "@/lib/services/utilisateurs";
import { nomComplet } from "@/lib/utils";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import "./globals.css";
import { ETOILE_CREATEUR, etoileVisible } from "@/lib/habilitations-affichage";

/**
 * Inter (lot 11a, à la place de Plus Jakarta Sans) : dessinée pour l'écran,
 * chiffres tabulaires bien tenus — ce qui compte dans un CRM fait de
 * tableaux et de grilles —, et la même en clair comme en sombre.
 * `next/font` télécharge la police au moment du build et la sert depuis votre
 * domaine : aucune requête vers Google au chargement — c'est aussi un point
 * favorable côté RGPD.
 */
const policeSans = Inter({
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
 * La couleur de la barre du navigateur suit le thème et la société : une barre
 * sombre au-dessus d'une page claire trahirait immédiatement le raccourci.
 */
export async function generateViewport(): Promise<Viewport> {
  const [utilisateur, entite] = await Promise.all([utilisateurCourant(), entiteActive()]);
  return { themeColor: couleursBarreNavigateur(themeDe(utilisateur), entite) };
}

/**
 * Le thème de qui regarde. SANS PERSONNE CONNECTÉE — l'écran de connexion —,
 * on suit l'ordinateur : il n'y a encore aucune préférence à lire.
 */
function themeDe(utilisateur: Awaited<ReturnType<typeof utilisateurCourant>>) {
  return utilisateur ? lireTheme(utilisateur.preferences.theme) : "systeme";
}

export default async function GabaritRacine({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // La société et le thème sont lus côté SERVEUR pour que `data-societe` et
  // `data-theme` soient déjà dans le HTML envoyé. Sans cela, la page
  // s'afficherait en clair et en bleu, puis virerait une fois le JavaScript
  // exécuté, à chaque navigation.
  const entite = await entiteActive();
  const connexionLocale = authentificationLocale();

  /**
   * L'outil qui change d'identité : en local SEULEMENT, et pour qui porte
   * tout le catalogue de permissions. Le service le revérifie (règle 15) —
   * ce test-ci ne fait qu'éviter d'afficher, et de charger, ce que la personne
   * ne pourrait pas utiliser.
   */
  const contexte = await contexteLecture();
  const outilDIdentite = connexionLocale && porteToutesLesPermissions(contexte);

  const [utilisateur, observateur, utilisateurs, profil, demandesEnAttente, base, challenges, nouveautes, animationsEtSons] = await Promise.all([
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
    // Lot 3b : les nouveautés de la version EN LIGNE, si cette personne ne
    // les a pas encore fermées. Une lecture par page.
    lireNouveautesAAfficher(contexte, versionCrm()),
    // Lot G : les animations choisies dans l'administration, sans leur
    // contenu (une petite lecture), et seulement pour qui est connecté. Lues
    // avec le reste (11/12/2026) : `contexte.utilisateurId` est l'identifiant
    // de `utilisateurCourant()`, la même identité mémorisée pour la requête.
    contexte.utilisateurId ? Promise.all([lireAnimationsActives(), lireSonsActifs()]) : Promise.resolve([{}, {}] as const),
  ]);
  const [animations, sons] = animationsEtSons;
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
              // Le nom qu'on lit (« Founder »), avec l'étoile du créateur pour
              // qui gère les utilisateurs seulement (passation 5.4.2).
              habilitation:
                moi.createurDuCrm && etoileVisible({ habilitation: moi.habilitation })
                  ? `${moi.habilitation.nomAffiche} ${ETOILE_CREATEUR}`
                  : moi.habilitation.nomAffiche,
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
      data-societe={entite}
      // Lot 11a : clair, sombre, ou « systeme » — `globals.css` en fait un
      // `color-scheme`, et le navigateur choisit la moitié de chaque jeton.
      data-theme={themeDe(utilisateur)}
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
            peutChangerDeSociete={peutChangerDeSociete(utilisateur?.societes ?? null)}
            utilisateur={utilisateur}
            profil={menuProfil}
            demandesEnAttente={demandesEnAttente}
            participeAUnChallengePublic={participeAUnChallengePublic}
            fonctionsActives={[...fonctionsActives()]}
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
            {nouveautes ? <BanniereNouveautes version={nouveautes.version} lignes={nouveautes.lignes} /> : null}
            <FonctionsActives cles={[...fonctionsActives()]}>{children}</FonctionsActives>
          </main>
        </div>
        {/* L'ANNONCE EST DANS LE GABARIT, comme le bandeau « voir comme » et
            pour une raison voisine : montée une seule fois, elle ne remonte
            jamais en changeant de page, et surtout elle ne provoque AUCUN
            rendu du contenu au-dessous — un formulaire à moitié rempli le
            reste. Hors du conteneur de défilement : elle est posée sur la
            fenêtre, pas dans la page. */}
        {/* Lot K : UN flux par écran, relayé à UNE file de célébrations, qui
            restent jusqu'au clic ; le son ne joue que chez qui l'a allumé
            dans Mon profil (coupé par défaut). */}
        {/* 11/12/2026 : un clic sur un lien réagit tout de suite. `Suspense` :
            la barre lit les paramètres de l'adresse. */}
        <Suspense fallback={null}>
          <BarreNavigation />
        </Suspense>
        <FluxAnnonces actif={Boolean(utilisateur)} />
        <Celebrations
          actif={Boolean(utilisateur)}
          animations={animations}
          sons={sons}
          sonActif={Boolean(moi?.preferences.sonAnimations)}
        />
        {/* LA BULLE D'ACTIONS (lot 10c) : montée une fois, posée sur la
            fenêtre, le seul bouton flottant du CRM. */}
        <BulleActions actif={Boolean(utilisateur)} />
        {/* Lot « Moulinette TJM » : la fenêtre que la bulle ouvre, montée une
            fois comme elle. */}
        <FenetreMoulinette actif={Boolean(utilisateur)} />
        {/* Posé sur la fenêtre, comme l'annonce : il ne suit pas la page et
            se voit donc sur chaque écran, y compris la 404. */}
        {base ? <IndicateurBase base={base} /> : null}
      </body>
    </html>
  );
}
