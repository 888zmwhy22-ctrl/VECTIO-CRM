"use client";

/**
 * =============================================================================
 *  Barre de navigation latérale
 * =============================================================================
 *  Composant client (`"use client"`) car il a besoin de connaître l'URL
 *  courante, via `usePathname`, pour mettre en évidence la rubrique active.
 *
 *  Une rubrique peut être affichée mais désactivée (`aVenir`) : voir la cible
 *  dès le premier jour rassure les utilisateurs et évite la question « est-ce
 *  que ça fera aussi… ? ». Aucune ne l'est aujourd'hui — « CRA (Payfit) » et
 *  « Facturation (Qonto) » annonçaient ce que « Synchronisations » fait
 *  désormais vraiment, et une promesse tenue n'a plus à être affichée comme
 *  promesse. Le mécanisme reste là pour le prochain lot.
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
  Banknote,
  Link2,
  TableProperties,
  FolderSync,
  ShieldCheck,
  MailPlus,
  Plug,
  PlugZap,
  ShieldAlert,
  Sparkles,
  Contact,
  Columns3,
  GitPullRequestArrow,
  Briefcase,
  Gauge,
  Network,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BasculeEntite } from "@/components/layout/bascule-entite";
import { SelecteurUtilisateur } from "@/components/layout/selecteur-utilisateur";
import { IdentiteConnectee } from "@/components/layout/identite-connectee";
import type { Entite } from "@/lib/entite";
import type { OptionSimple } from "@/lib/options-formulaire";
import { peutSynchroniserFinance } from "@/lib/services/droits";
import type { UtilisateurCourant } from "@/lib/utilisateur-courant";

type Rubrique = {
  libelle: string;
  href: string;
  icone: LucideIcon;
  /** Rubrique prévue mais non développée : affichée en grisé, non cliquable. */
  aVenir?: boolean;
};

const RUBRIQUES_PROSPECTION: Rubrique[] = [
  // « Accueil » et non « Tableau de bord » : depuis le lot 5, cette adresse
  // mène chacun là où il agit — l'écran du jour pour un ingénieur d'affaires,
  // le pilotage pour un responsable ou la direction.
  { libelle: "Accueil", href: "/", icone: LayoutDashboard },
  { libelle: "À faire", href: "/taches", icone: CheckSquare },
  // Ce qu'Outlook sait déjà, consigné sans ressaisie (principe 2).
  { libelle: "Mes échanges", href: "/echanges", icone: MailPlus },
  // Une transcription Teams devient un compte rendu — que l'on valide.
  { libelle: "Réunions", href: "/reunions", icone: Sparkles },
  { libelle: "Comptes", href: "/comptes", icone: Building2 },
  { libelle: "Contacts", href: "/contacts", icone: Users },
  { libelle: "Besoins", href: "/besoins", icone: Target },
  { libelle: "Listes", href: "/listes", icone: ListChecks },
  { libelle: "Import", href: "/import", icone: Upload },
];

/**
 * Le recrutement a sa section : c'est un autre métier que la prospection, et
 * le recruteur y trouve tout ce qui le concerne sans chercher.
 */
const RUBRIQUES_RECRUTEMENT: Rubrique[] = [
  { libelle: "Tableau de bord", href: "/recrutement", icone: Gauge },
  { libelle: "Pipeline", href: "/candidats/pipeline", icone: Columns3 },
  { libelle: "Candidats", href: "/candidats", icone: Contact },
  { libelle: "Mes RT", href: "/positionnements", icone: GitPullRequestArrow },
];

/** Le placement, une fois le client convaincu : c'est là que la marge se lit. */
const RUBRIQUES_MISSIONS: Rubrique[] = [
  { libelle: "Pilotage", href: "/pilotage", icone: Gauge },
  { libelle: "Missions", href: "/missions", icone: Briefcase },
  { libelle: "Consultants", href: "/consultants", icone: UserSearch },
];

/**
 * Le pilotage financier (lot 7). Réservé à qui peut déclencher une lecture des
 * outils financiers — direction, administrateur, fonction support : ce n'est
 * pas l'écran d'un ingénieur d'affaires, et rapprocher demande de voir TOUTES
 * les factures. Comme pour l'administration, ce filtrage n'est pas la
 * protection — elle est dans les services (règle 15) — mais une page
 * inaccessible n'a pas à encombrer la navigation des autres.
 */
const RUBRIQUES_FINANCE: Rubrique[] = [
  { libelle: "Tableau de bord", href: "/pilotage/finance", icone: Banknote },
];

/**
 * Les deux écrans réservés à qui peut lire les outils financiers — direction,
 * administrateur, fonction support.
 *
 * LE TABLEAU DE BORD, LUI, EST OUVERT À TOUT LE MONDE, et c'est toute la
 * différence : un ingénieur d'affaires doit voir le CA et la marge de SES
 * missions, ses CRA manquants et ses factures en retard, sinon les contrôles
 * ne servent qu'à faire des reproches en réunion. Le périmètre borne ce qu'il
 * voit (règle 17), et la marge réelle lui reste masquée (règle 19).
 *
 * Rapprocher, en revanche, demande de voir TOUTES les factures, y compris
 * celles des équipes voisines ; et l'explorateur croise librement toutes les
 * dimensions. Ce filtrage n'est pas la protection — elle est dans les services
 * (règle 15) — mais une page inaccessible n'a pas à encombrer la navigation.
 */
const RUBRIQUES_FINANCE_RESERVEES: Rubrique[] = [
  // La porte par laquelle une donnée financière ENTRE : on y dépose un export
  // Payfit ou Qonto. Réservée pour la même raison que les deux suivantes —
  // une lecture réécrit les miroirs dont TOUS les tableaux de bord dépendent.
  { libelle: "Synchronisations", href: "/pilotage/synchronisations", icone: FolderSync },
  { libelle: "À rapprocher", href: "/pilotage/rapprochement", icone: Link2 },
  { libelle: "Explorateur", href: "/pilotage/explorateur", icone: TableProperties },
];

const RUBRIQUES_ADMINISTRATION: Rubrique[] = [
  { libelle: "Utilisateurs", href: "/administration/utilisateurs", icone: ShieldCheck },
  // Agences et rattachements : c'est ce qui décide de qui voit quelles
  // affaires (règle 17).
  { libelle: "Organigramme", href: "/administration/organigramme", icone: Network },
  // Rien n'y est automatique : c'est là qu'un ADMIN décide, à la main, du
  // sort des candidats dont la conservation arrive à échéance.
  { libelle: "Conservation RGPD", href: "/administration/rgpd", icone: ShieldAlert },
  // La preuve de ce qui est sorti du CRM vers un service d'IA.
  { libelle: "Appels à l'IA", href: "/administration/ia", icone: Sparkles },
  // L'API est réservée à l'administration de l'outil : c'est là qu'on va
  // chercher ce qu'un script ou un assistant IA peut appeler, et avec quels
  // droits. Les opérations, elles, obéissent au rôle de qui présente le jeton.
  { libelle: "API", href: "/documentation-api", icone: Plug },
];

/** Pour départager deux rubriques qui correspondent à la même adresse. */
const TOUTES_LES_RUBRIQUES: Rubrique[] = [
  ...RUBRIQUES_PROSPECTION,
  ...RUBRIQUES_RECRUTEMENT,
  ...RUBRIQUES_MISSIONS,
  ...RUBRIQUES_FINANCE,
  ...RUBRIQUES_FINANCE_RESERVEES,
  ...RUBRIQUES_ADMINISTRATION,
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
  function correspond(href: string) {
    if (href === "/") return chemin === "/";
    return chemin === href || chemin.startsWith(`${href}/`);
  }

  function estActive(href: string) {
    if (!correspond(href)) return false;
    // La rubrique la plus précise l'emporte : sur /candidats/pipeline, c'est
    // « Pipeline » qui s'allume, pas aussi « Candidats ».
    return !TOUTES_LES_RUBRIQUES.some(
      (rubrique) => rubrique.href.length > href.length && correspond(rubrique.href),
    );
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

        <p className="label-vectio mt-7 mb-2 px-2">Recrutement</p>
        <ul className="space-y-0.5">
          {RUBRIQUES_RECRUTEMENT.map((rubrique) => (
            <li key={rubrique.href}>
              <LienRubrique rubrique={rubrique} active={estActive(rubrique.href)} />
            </li>
          ))}
        </ul>

        <p className="label-vectio mt-7 mb-2 px-2">Placement</p>
        <ul className="space-y-0.5">
          {RUBRIQUES_MISSIONS.map((rubrique) => (
            <li key={rubrique.href}>
              <LienRubrique rubrique={rubrique} active={estActive(rubrique.href)} />
            </li>
          ))}
        </ul>

        <p className="label-vectio mt-7 mb-2 px-2">Finance</p>
        <ul className="space-y-0.5">
          {RUBRIQUES_FINANCE.map((rubrique) => (
            <li key={rubrique.href}>
              <LienRubrique rubrique={rubrique} active={estActive(rubrique.href)} />
            </li>
          ))}
          {/* Rapprocher et explorer demandent de voir au-delà de son
              périmètre : ces deux-là restent au pilotage financier. */}
          {utilisateur && peutSynchroniserFinance(utilisateur.role)
            ? RUBRIQUES_FINANCE_RESERVEES.map((rubrique) => (
                <li key={rubrique.href}>
                  <LienRubrique rubrique={rubrique} active={estActive(rubrique.href)} />
                </li>
              ))
            : null}
        </ul>

        {/* L'administration n'apparaît que pour un ADMIN. Ce n'est pas la
            protection — elle est dans les services (règle 15) — mais une page
            inaccessible n'a pas à encombrer la navigation des autres. */}
        {utilisateur?.role === "ADMIN" || utilisateur?.role === "DIRECTION" ? (
          <>
            <p className="label-vectio mt-7 mb-2 px-2">Administration</p>
            <ul className="space-y-0.5">
              {RUBRIQUES_ADMINISTRATION.map((rubrique) => (
                <li key={rubrique.href}>
                  <LienRubrique rubrique={rubrique} active={estActive(rubrique.href)} />
                </li>
              ))}
            </ul>
          </>
        ) : null}

      </nav>

      {/* --- Son propre compte : les services extérieurs qu'on y branche --- */}
      <div className="border-t border-bordure px-3 py-2">
        <LienRubrique
          rubrique={{ libelle: "Mes connexions", href: "/utilisateur/connexions", icone: PlugZap }}
          active={estActive("/utilisateur/connexions")}
        />
      </div>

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
