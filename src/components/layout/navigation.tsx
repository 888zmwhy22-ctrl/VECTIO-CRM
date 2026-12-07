"use client";

/**
 * =============================================================================
 *  Barre de navigation latérale
 * =============================================================================
 *  Composant client (`"use client"`) car il a besoin de connaître l'URL
 *  courante, via `usePathname`, pour mettre en évidence la rubrique active.
 *
 *  SOUS `lg`, ELLE DEVIENT UN TIROIR. Ses 240 px sont fixes : sur un écran de
 *  375, ils laissaient 135 px au contenu — le titre s'affichait « À fa… » et
 *  les phrases se coupaient à un mot par ligne. Le tiroir sort du flux et
 *  glisse par-dessus, une barre haute l'ouvre, et il se referme dès qu'on
 *  change de page : sans cela, on choisit une rubrique et l'on reste devant
 *  le menu, à se demander s'il s'est passé quelque chose.
 *
 *  LES ENTRÉES VIENNENT DU PLAN DU SITE (`src/lib/plan-du-site.ts`, lot 10h) :
 *  un menu court (règle 34), l'administration en bas, « Mes connexions »
 *  rangé dans le menu « Mon profil ».
 * =============================================================================
 */

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Briefcase,
  Building2,
  Calculator,
  Contact,
  Euro,
  Flag,
  LayoutDashboard,
  Menu,
  Phone,
  PhoneCall,
  Settings,
  Sun,
  TableProperties,
  Target,
  Trophy,
  UserSearch,
  X,
  type LucideIcon,
} from "lucide-react";
import { libelleVersion, versionCrm } from "@/lib/version";
import { cn } from "@/lib/utils";
import { BasculeEntite } from "@/components/layout/bascule-entite";
import { LogoVectio } from "@/components/marque/logo-vectio";
import type { Entite } from "@/lib/entite";
import {
  administrationVisible,
  ENTREE_ADMINISTRATION,
  MENU,
  satisfait,
  type CleMenu,
  type EntreeMenu,
  type OutilMenu,
  type Situation,
} from "@/lib/plan-du-site";
import { ouvrirMoulinette } from "@/components/moulinette/fenetre-moulinette";
import type { UtilisateurCourant } from "@/lib/utilisateur-courant";

/**
 * LE MENU EST LU DANS LE PLAN DU SITE (`src/lib/plan-du-site.ts`, lot 10h) :
 * les entrées, leur ordre et la condition qui les affiche y sont écrits une
 * fois, avec les onglets, les tuiles et les raccourcis ⌘K. Ce composant n'y
 * ajoute que les icônes et la règle « quelle entrée s'allume ».
 */
const ICONES: Record<CleMenu, LucideIcon> = {
  "ma-journee": Sun,
  "tableau-de-bord": LayoutDashboard,
  "tableau-de-bord-court": LayoutDashboard,
  "mode-appel": PhoneCall,
  appeler: PhoneCall,
  prospection: Phone,
  besoins: Target,
  comptes: Building2,
  candidats: Contact,
  objectifs: Flag,
  challenges: Trophy,
  missions: Briefcase,
  consultants: UserSearch,
  finance: Euro,
  explorateur: TableProperties,
  moulinette: Calculator,
  administration: Settings,
};

/**
 * Les pages sans entrée s'allument sous celle d'où on les ouvre : sur une
 * fiche contact, c'est « Comptes & contacts » ; sur le point hebdo, le tableau
 * de bord. Le plus long préfixe l'emporte.
 */
const RATTACHEMENTS: readonly [string, CleMenu][] = [
  ["/tableau-de-bord", "tableau-de-bord"],
  ["/pilotage/point-hebdo", "tableau-de-bord"],
  ["/taches", "tableau-de-bord"],
  ["/prospection/appel", "mode-appel"],
  ["/prospection", "prospection"],
  ["/listes", "prospection"],
  ["/besoins", "besoins"],
  ["/comptes", "comptes"],
  ["/contacts", "comptes"],
  ["/echanges", "comptes"],
  ["/reunions", "comptes"],
  ["/candidats", "candidats"],
  ["/pilotage/objectifs", "objectifs"],
  ["/challenges", "challenges"],
  ["/missions", "missions"],
  ["/consultants", "consultants"],
  ["/pilotage/explorateur", "explorateur"],
  ["/administration", "administration"],
  ["/pilotage/synchronisations", "administration"],
  ["/pilotage/rapprochement", "administration"],
  ["/acces", "administration"],
  ["/import", "administration"],
  ["/documentation-api", "administration"],
];

/**
 * Lot S1 : avec le menu court, une page dont l'entrée a quitté le menu
 * s'allume sous celle qui l'accueille désormais — l'objectif et le challenge
 * sous le tableau de bord, les consultants sous les missions, l'explorateur
 * sous la finance.
 */
const RATTACHEMENTS_MENU_COURT: Partial<Record<CleMenu, CleMenu>> = {
  "mode-appel": "appeler",
  objectifs: "tableau-de-bord-court",
  challenges: "tableau-de-bord-court",
  consultants: "missions",
  explorateur: "finance",
};

function rubriqueActive(chemin: string, menuCourt: { onglet: string | null } | null): CleMenu | null {
  let meilleure: [string, CleMenu] | null = null;
  for (const rattachement of RATTACHEMENTS) {
    const [prefixe] = rattachement;
    if (chemin === prefixe || chemin.startsWith(`${prefixe}/`)) {
      if (!meilleure || prefixe.length > meilleure[0].length) meilleure = rattachement;
    }
  }
  const cle = meilleure ? meilleure[1] : null;
  if (!menuCourt || !cle) return cle;
  // « Ma journée » et ses tâches d'un côté, les autres onglets de l'autre.
  if (cle === "tableau-de-bord") {
    return menuCourt.onglet === "journee" || chemin === "/taches" ? "ma-journee" : "tableau-de-bord-court";
  }
  return RATTACHEMENTS_MENU_COURT[cle] ?? cle;
}

type Rubrique = { cle: CleMenu; libelle: string; href: string } | { cle: CleMenu; libelle: string; outil: OutilMenu };

/** Ce qu'ouvre chaque outil du menu : la fenêtre montée une fois dans `layout.tsx`. */
const OUTILS: Record<OutilMenu, () => void> = {
  moulinette: ouvrirMoulinette,
};

export function Navigation({
  entite,
  peutChangerDeSociete = false,
  utilisateur,
  profil,
  demandesEnAttente = 0,
  participeAUnChallengePublic = false,
  fonctionsActives = [],
}: {
  entite: Entite;
  /**
   * Lot 11a : le logo n'est un bouton de bascule que pour qui peut choisir sa
   * société (le Groupe, ou plusieurs sociétés — `peutChangerDeSociete`). Pour
   * les autres, il ne ferait rien : la société de rattachement l'emporte.
   */
  peutChangerDeSociete?: boolean;
  /**
   * Les demandes d'accès qui attendent CETTE personne (lot 9d). Comptées par
   * le gabarit à chaque page — jamais par un minuteur (règle 20) : une
   * demande arrivée pendant qu'on lit apparaît à la page suivante. Depuis le
   * lot 10h, elles s'annoncent sur l'entrée « Administration ».
   */
  demandesEnAttente?: number;
  /** Sert à n'afficher que les entrées que la personne peut ouvrir. */
  utilisateur: UtilisateurCourant | null;
  /**
   * Calculé par le gabarit (`lireChallengesVisibles`) : l'entrée « Challenge »
   * s'affiche pour qui gère les challenges ou participe à un challenge public.
   */
  participeAUnChallengePublic?: boolean;
  /**
   * Les fonctions allumées ici (règle 40), lues par le SERVEUR : le
   * navigateur ne connaît pas l'environnement. Sans elles, une entrée
   * derrière un interrupteur (la moulinette) ne s'affiche pas.
   */
  fonctionsActives?: readonly string[];
  /**
   * Le bouton « Mon profil », fabriqué par le gabarit. Sous `lg`, la barre
   * haute appartient à la navigation (c'est elle qui ouvre le tiroir) : le
   * bouton s'y range plutôt que de flotter dans une seconde barre fixe qui
   * recouvrirait la première.
   */
  profil?: ReactNode;
}) {
  const chemin = usePathname();
  const parametres = useSearchParams();
  /**
   * Le tiroir mémorise LA PAGE sur laquelle il a été ouvert, et non un simple
   * « ouvert / fermé ». Changer de page le referme alors tout seul, sans
   * effet qui se déclenche après coup — un `useEffect` qui appellerait
   * `setOuvert(false)` provoquerait un rendu en cascade, et ESLint le refuse
   * à juste titre. Le refermer est aussi ce qui prouve à l'utilisateur que
   * son choix a été pris : sans cela, on clique sur une rubrique et l'on
   * reste devant le menu.
   */
  const [ouvertSur, setOuvertSur] = useState<string | null>(null);
  const ouvert = ouvertSur === chemin;
  const setOuvert = (valeur: boolean) => setOuvertSur(valeur ? chemin : null);

  // Un bouton seulement pour qui peut changer de société ; sinon le logo seul,
  // aux couleurs de sa société de rattachement.
  const logo = peutChangerDeSociete ? (
    <BasculeEntite entiteInitiale={entite} />
  ) : (
    <span className="flex w-full items-center px-1 py-1">
      <LogoVectio entite={entite} />
    </span>
  );

  // Échap referme, comme toute surcouche modale. L'écouteur n'existe que
  // pendant que le tiroir est ouvert.
  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (evenement: KeyboardEvent) => {
      // `setOuvertSur` directement : le `setOuvert` local est refabriqué à
      // chaque rendu, et le mettre en dépendance réabonnerait l'écouteur
      // aussi souvent.
      if (evenement.key === "Escape") setOuvertSur(null);
    };
    document.addEventListener("keydown", surTouche);
    return () => document.removeEventListener("keydown", surTouche);
  }, [ouvert]);

  const situation: Situation = {
    permissions: utilisateur?.habilitation.permissions ?? new Set(),
    participeAUnChallengePublic,
    fonctionsActives: new Set(fonctionsActives),
  };
  // Sans identité, aucune entrée : l'écran de connexion dit quoi faire.
  const sections = utilisateur
    ? MENU.map((section) => ({
        titre: section.titre,
        rubriques: (section.entrees as readonly EntreeMenu[])
          .filter((entree) => satisfait(entree.condition, situation))
          .map((entree): Rubrique =>
            "href" in entree
              ? { cle: entree.cle as CleMenu, libelle: entree.libelle, href: entree.href }
              : { cle: entree.cle as CleMenu, libelle: entree.libelle, outil: entree.outil },
          ),
      })).filter((section) => section.rubriques.length > 0)
    : [];
  const administration = utilisateur && administrationVisible(situation);
  const active = rubriqueActive(
    chemin,
    fonctionsActives.includes("MENU_COURT") ? { onglet: parametres.get("onglet") } : null,
  );

  return (
    <>
      {/* --- Barre haute, sous `lg` seulement ---
          Elle est FIXE et le contenu reçoit le dégagement correspondant
          (`layout.tsx`) : en la laissant dans le flux, elle disparaîtrait au
          premier défilement, et avec elle le seul accès au menu. */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-2 border-b border-bordure bg-menu/95 px-3 backdrop-blur-sm lg:hidden">
        <button
          type="button"
          onClick={() => setOuvert(true)}
          aria-label="Ouvrir le menu"
          aria-expanded={ouvert}
          aria-controls="navigation-principale"
          // `shrink-0` : sans lui, la bascule d'entité à côté le comprime à
          // 38 px et la cible de 44 n'en est plus une (piège connu du projet).
          className="flex size-11 shrink-0 items-center justify-center rounded-lg text-texte-doux transition-colors hover:bg-surface-haute hover:text-texte"
        >
          <Menu className="size-5" />
        </button>
        {logo}
        <div className="ml-auto">{profil}</div>
      </div>

      {/* --- Le voile --- */}
      {ouvert ? (
        <button
          type="button"
          aria-label="Fermer le menu"
          onClick={() => setOuvert(false)}
          className="fixed inset-0 z-40 bg-fond/80 backdrop-blur-sm lg:hidden"
        />
      ) : null}

    <aside
      id="navigation-principale"
      className={cn(
        "fixed inset-y-0 left-0 z-50 flex h-dvh w-60 shrink-0 flex-col border-r border-bordure bg-menu/85 backdrop-blur-sm transition-transform duration-200",
        // Au-dessus de `lg`, elle reprend sa place dans le flux et ne bouge
        // plus : le `translate` ne vaut que pour le tiroir.
        "lg:static lg:z-auto lg:translate-x-0",
        ouvert ? "translate-x-0" : "-translate-x-full",
      )}
    >
      {/* Fermer depuis le tiroir lui-même : aller chercher le voile à côté
          n'est pas évident au pouce. */}
      <button
        type="button"
        onClick={() => setOuvert(false)}
        aria-label="Fermer le menu"
        className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-lg text-texte-doux transition-colors hover:bg-surface-haute hover:text-texte lg:hidden"
      >
        <X className="size-5" />
      </button>
      {/* --- Marque : cliquer bascule entre MISTRAL et CONSULTING --- */}
      <div className="flex h-16 items-center border-b border-bordure px-4">{logo}</div>

      {/* --- Rubriques --- */}
      <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-3 py-5">
        {sections.map((section, index) => (
          <div key={section.titre ?? "tete"} className={cn(index > 0 && "mt-7")}>
            {section.titre ? <p className="label-menu mb-2 px-2">{section.titre}</p> : null}
            <ul className="space-y-0.5">
              {section.rubriques.map((rubrique) => (
                <li key={rubrique.cle}>
                  {"outil" in rubrique ? (
                    <BoutonOutil
                      rubrique={rubrique}
                      ouvrir={() => {
                        // Le tiroir se referme, comme après un lien : sinon la
                        // fenêtre s'ouvrirait derrière lui sur un téléphone.
                        setOuvert(false);
                        OUTILS[rubrique.outil]();
                      }}
                    />
                  ) : (
                    <LienRubrique rubrique={rubrique} active={active === rubrique.cle} />
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* --- En bas : l'administration, une page de tuiles ---
          Elle n'apparaît que si une tuile au moins le justifie
          (`administrationVisible`). Les demandes d'accès en attente s'y
          annoncent : c'est là que la tuile les ouvre. */}
      {administration ? (
        <div className="border-t border-bordure px-3 py-2">
          <LienRubrique
            rubrique={{ ...ENTREE_ADMINISTRATION }}
            active={active === "administration"}
            compteur={demandesEnAttente}
          />
        </div>
      ) : null}

      {/* --- Pied : rappel RGPD, volontairement toujours visible --- */}
      <div className="border-t border-bordure px-5 py-4">
        <p className="text-xs leading-relaxed text-texte-faible">
          Données personnelles soumises au RGPD.
          <br />
          Aucun contact en opposition n&apos;est démarché.
        </p>
        {/* Lot 3b : la version qui tourne, pour qu'un signalement ou une
            question au support parle de la même chose. */}
        <p className="mt-2 text-xs text-texte-faible tabular-nums" data-version-crm={versionCrm()}>
          {libelleVersion()}
        </p>
      </div>
    </aside>
    </>
  );
}

/** Une entrée qui ouvre un outil en fenêtre : jamais « active », elle n'a pas de page. */
function BoutonOutil({ rubrique, ouvrir }: { rubrique: Extract<Rubrique, { outil: OutilMenu }>; ouvrir: () => void }) {
  const Icone = ICONES[rubrique.cle];
  return (
    <button
      type="button"
      onClick={ouvrir}
      data-outil={rubrique.outil}
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold text-texte-doux transition-colors hover:bg-survol hover:text-texte"
    >
      <Icone className="size-4 shrink-0" strokeWidth={2} />
      <span className="truncate">{rubrique.libelle}</span>
    </button>
  );
}

function LienRubrique({
  rubrique,
  active,
  compteur = 0,
}: {
  rubrique: Extract<Rubrique, { href: string }>;
  active: boolean;
  /** Un nombre à signaler à côté du libellé ; rien n'est affiché à zéro. */
  compteur?: number;
}) {
  const Icone = ICONES[rubrique.cle];

  return (
    <Link
      href={rubrique.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
        active
          ? "bg-marque/12 text-marque-texte"
          : "text-texte-doux hover:bg-survol hover:text-texte",
      )}
    >
      {/* Liseré aux couleurs de la marque : repère visuel immédiat. */}
      {active ? (
        <span className="absolute top-1/2 -left-3 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-marque" />
      ) : null}
      <Icone className="size-4 shrink-0" strokeWidth={2} />
      <span className="truncate">{rubrique.libelle}</span>
      {compteur > 0 ? (
        <span
          className="ml-auto rounded-full bg-attention-doux px-1.5 text-xs font-semibold tabular-nums text-attention"
          aria-label={`${compteur} en attente`}
        >
          {compteur}
        </span>
      ) : null}
    </Link>
  );
}
