"use client";

/**
 * =============================================================================
 *  Barre de navigation latérale
 * =============================================================================
 *  Composant client (`"use client"`) car il a besoin de connaître l'URL
 *  courante, via `usePathname`, pour mettre en évidence la rubrique active.
 *
 *  Les rubriques des lots à venir sont affichées mais désactivées : c'est une
 *  décision de conception assumée. Voir la cible dès le premier jour rassure
 *  les utilisateurs et évite la question « est-ce que ça fera aussi… ? ».
 * =============================================================================
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Users,
  ListChecks,
  Upload,
  LayoutDashboard,
  CheckSquare,
  Target,
  UserSearch,
  Receipt,
  CalendarClock,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BasculeEntite } from "@/components/layout/bascule-entite";
import { SelecteurUtilisateur } from "@/components/layout/selecteur-utilisateur";
import { IdentiteConnectee } from "@/components/layout/identite-connectee";
import type { Entite } from "@/lib/entite";
import type { OptionSimple } from "@/lib/options-formulaire";
import type { UtilisateurCourant } from "@/lib/utilisateur-courant";

type Rubrique = {
  libelle: string;
  href: string;
  icone: LucideIcon;
  /** Rubrique prévue mais non développée : affichée en grisé, non cliquable. */
  aVenir?: boolean;
};

const RUBRIQUES_PROSPECTION: Rubrique[] = [
  { libelle: "Tableau de bord", href: "/", icone: LayoutDashboard },
  { libelle: "À faire", href: "/taches", icone: CheckSquare },
  { libelle: "Comptes", href: "/comptes", icone: Building2 },
  { libelle: "Contacts", href: "/contacts", icone: Users },
  { libelle: "Besoins", href: "/besoins", icone: Target },
  { libelle: "Listes", href: "/listes", icone: ListChecks },
  { libelle: "Import", href: "/import", icone: Upload },
];

const RUBRIQUE_UTILISATEURS: Rubrique = {
  libelle: "Utilisateurs",
  href: "/administration/utilisateurs",
  icone: ShieldCheck,
};

const RUBRIQUES_A_VENIR: Rubrique[] = [
  { libelle: "Consultants", href: "#", icone: UserSearch, aVenir: true },
  { libelle: "CRA (Payfit)", href: "#", icone: CalendarClock, aVenir: true },
  { libelle: "Facturation (Qonto)", href: "#", icone: Receipt, aVenir: true },
];

export function Navigation({
  entite,
  utilisateurs,
  utilisateur,
  connexionLocale,
}: {
  entite: Entite;
  /** Pour le menu « Vous êtes » du développement local, inutile en ligne. */
  utilisateurs: OptionSimple[];
  utilisateur: UtilisateurCourant | null;
  connexionLocale: boolean;
}) {
  const chemin = usePathname();

  /**
   * Une rubrique est active si l'URL courante lui correspond exactement, ou si
   * elle en est une sous-page (`/comptes/abc` active bien « Comptes »).
   * L'accueil « / » est traité à part, sans quoi il resterait toujours actif.
   */
  function estActive(href: string) {
    if (href === "/") return chemin === "/";
    return chemin === href || chemin.startsWith(`${href}/`);
  }

  return (
    <aside className="flex h-dvh w-60 shrink-0 flex-col border-r border-bordure bg-surface-basse/85 backdrop-blur-sm">
      {/* --- Marque : cliquer bascule entre MISTRAL et CONSULTING --- */}
      <div className="flex h-16 items-center border-b border-bordure px-4">
        <BasculeEntite entiteInitiale={entite} />
      </div>

      {/* --- Rubriques --- */}
      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <p className="label-vectio mb-2 px-2">Prospection</p>
        <ul className="space-y-0.5">
          {RUBRIQUES_PROSPECTION.map((rubrique) => (
            <li key={rubrique.href}>
              <LienRubrique rubrique={rubrique} active={estActive(rubrique.href)} />
            </li>
          ))}
        </ul>

        {/* L'administration n'apparaît que pour un ADMIN. Ce n'est pas la
            protection — elle est dans les services (règle 15) — mais une page
            inaccessible n'a pas à encombrer la navigation des autres. */}
        {utilisateur?.role === "ADMIN" ? (
          <>
            <p className="label-vectio mt-7 mb-2 px-2">Administration</p>
            <ul className="space-y-0.5">
              <li>
                <LienRubrique
                  rubrique={RUBRIQUE_UTILISATEURS}
                  active={estActive(RUBRIQUE_UTILISATEURS.href)}
                />
              </li>
            </ul>
          </>
        ) : null}

        <p className="label-vectio mt-7 mb-2 px-2">Prochains lots</p>
        <ul className="space-y-0.5">
          {RUBRIQUES_A_VENIR.map((rubrique) => (
            <li key={rubrique.libelle}>
              <LienRubrique rubrique={rubrique} active={false} />
            </li>
          ))}
        </ul>
      </nav>

      {/* --- Qui agit : renseigne l'auteur de chaque modification --- */}
      <div className="border-t border-bordure px-4 py-3.5">
        {connexionLocale ? (
          <SelecteurUtilisateur
            utilisateurs={utilisateurs}
            utilisateurCourantId={utilisateur?.id ?? null}
          />
        ) : utilisateur ? (
          <IdentiteConnectee utilisateur={utilisateur} />
        ) : (
          <p className="text-[11px] text-texte-faible">Session expirée : rechargez la page.</p>
        )}
      </div>

      {/* --- Pied : rappel RGPD, volontairement toujours visible --- */}
      <div className="border-t border-bordure px-5 py-4">
        <p className="text-[11px] leading-relaxed text-texte-faible">
          Données personnelles soumises au RGPD.
          <br />
          Aucun contact en opposition n&apos;est démarché.
        </p>
      </div>
    </aside>
  );
}

function LienRubrique({
  rubrique,
  active,
}: {
  rubrique: Rubrique;
  active: boolean;
}) {
  const Icone = rubrique.icone;

  const contenu = (
    <>
      <Icone className="size-4 shrink-0" strokeWidth={2} />
      <span className="truncate">{rubrique.libelle}</span>
      {rubrique.aVenir ? (
        <span className="ml-auto rounded border border-bordure px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-texte-faible">
          BIENTÔT
        </span>
      ) : null}
    </>
  );

  if (rubrique.aVenir) {
    return (
      <span
        aria-disabled="true"
        title="Prévu dans un prochain lot"
        className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-texte-faible/60"
      >
        {contenu}
      </span>
    );
  }

  return (
    <Link
      href={rubrique.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
        active
          ? "bg-marque/12 font-medium text-marque-300"
          : "text-texte-doux hover:bg-white/5 hover:text-texte",
      )}
    >
      {/* Liseré aux couleurs de la marque : repère visuel immédiat. */}
      {active ? (
        <span className="absolute top-1/2 -left-3 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-marque" />
      ) : null}
      {contenu}
    </Link>
  );
}
