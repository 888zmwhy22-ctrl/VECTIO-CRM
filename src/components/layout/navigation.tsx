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
 *  Une rubrique peut être affichée mais désactivée (`aVenir`) : voir la cible
 *  dès le premier jour rassure les utilisateurs et évite la question « est-ce
 *  que ça fera aussi… ? ». Aucune ne l'est aujourd'hui — « CRA (Payfit) » et
 *  « Facturation (Qonto) » annonçaient ce que « Synchronisations » fait
 *  désormais vraiment, et une promesse tenue n'a plus à être affichée comme
 *  promesse. Le mécanisme reste là pour le prochain lot.
 * =============================================================================
 */

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Users,
  ListChecks,
  PartyPopper,
  Upload,
  LayoutDashboard,
  Phone,
  PhoneCall,
  Activity,
  CheckSquare,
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
  SlidersHorizontal,
  Flag,
  Target,
  Contact,
  Columns3,
  GitPullRequestArrow,
  Briefcase,
  Gauge,
  KeyRound,
  Network,
  Eye,
  CloudUpload,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BasculeEntite } from "@/components/layout/bascule-entite";
import type { Entite } from "@/lib/entite";
import type { Permission } from "@/lib/permissions";
import type { UtilisateurCourant } from "@/lib/utilisateur-courant";

type Rubrique = {
  libelle: string;
  href: string;
  icone: LucideIcon;
  /** Rubrique prévue mais non développée : affichée en grisé, non cliquable. */
  aVenir?: boolean;
  /**
   * Permission sans laquelle la rubrique n'apparaît pas.
   *
   * CE N'EST PAS LA PROTECTION — elle est dans les services (règle 15) — mais
   * depuis le lot 8 les habilitations se composent librement, et une
   * administration affichée en bloc promettait quatre écrans à qui n'en ouvre
   * qu'un : un Founder voit l'historique complet sans gérer les utilisateurs.
   */
  permission?: Permission;
};

const RUBRIQUES_PROSPECTION: Rubrique[] = [
  // Lot 10b : « Ma journée » a SA propre adresse. `/` est l'accueil, qui
  // redirige selon le réglage de chacun : y pointer faisait mener ce bouton
  // au tableau de bord pour un Founder.
  { libelle: "Ma journée", href: "/ma-journee", icone: LayoutDashboard },
  // Lot 10c : les deux seules entrées que ce lot ajoute (règle 34). Le mode
  // appel ouvre MES contacts à appeler — « moi » est résolu par la page.
  { libelle: "Mode appel", href: "/prospection/appel?porteur=moi", icone: PhoneCall },
  { libelle: "Base de prospection", href: "/prospection", icone: Phone },
  { libelle: "À faire", href: "/taches", icone: CheckSquare },
  // Ce qu'Outlook sait déjà, consigné sans ressaisie (principe 2).
  { libelle: "Mes échanges", href: "/echanges", icone: MailPlus },
  // Une transcription Teams devient un compte rendu — que l'on valide.
  { libelle: "Réunions", href: "/reunions", icone: Sparkles },
  { libelle: "Comptes", href: "/comptes", icone: Building2 },
  { libelle: "Contacts", href: "/contacts", icone: Users },
  { libelle: "Besoins", href: "/besoins", icone: Target },
  { libelle: "Listes", href: "/listes", icone: ListChecks },
  // L'annonce passe en quelques secondes : celui qui était en réunion la
  // retrouve ici (lot 9b).
  { libelle: "Ouvertures", href: "/comptes/ouvertures", icone: PartyPopper },
  // Lot 9d : les comptes d'une autre société, demandés et accordés (règle 32).
  // Le compteur dit combien de demandes attendent la personne qui regarde.
  { libelle: "Demandes d'accès", href: "/acces", icone: KeyRound },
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
  // Lot 10b : moi et mes n-1 en cascade — jauges d'objectifs et grille
  // d'activité. Ouvert à tous : un BM sans équipe y voit ses propres chiffres.
  { libelle: "Tableau de bord", href: "/pilotage/tableau-de-bord", icone: Activity },
  { libelle: "Pilotage", href: "/pilotage", icone: Gauge },
  // Lot 10a : ouvert à tous — chacun y lit ses objectifs et qui les a fixés ;
  // seuls ceux qui encadrent y écrivent (le service décide, règle 15).
  { libelle: "Objectifs", href: "/pilotage/objectifs", icone: Flag },
  { libelle: "Missions", href: "/missions", icone: Briefcase },
  { libelle: "Consultants", href: "/consultants", icone: UserSearch },
];

/**
 * Le pilotage financier (lot 7). Réservé à qui peut déclencher une lecture des
 * outils financiers — une permission des habilitations de pilotage : ce n'est
 * pas l'écran d'un ingénieur d'affaires, et rapprocher demande de voir TOUTES
 * les factures. Comme pour l'administration, ce filtrage n'est pas la
 * protection — elle est dans les services (règle 15) — mais une page
 * inaccessible n'a pas à encombrer la navigation des autres.
 */
const RUBRIQUES_FINANCE: Rubrique[] = [
  { libelle: "Tableau de bord", href: "/pilotage/finance", icone: Banknote },
];

/**
 * Les deux écrans réservés à qui peut lire les outils financiers — une
 * permission des habilitations de pilotage.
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
  {
    libelle: "Utilisateurs",
    href: "/administration/utilisateurs",
    icone: ShieldCheck,
    permission: "GERER_UTILISATEURS",
  },
  // Les droits sont devenus une donnée (lot 8) : cet écran remplace une
  // livraison, et c'est le plus lourd de conséquences du CRM.
  {
    libelle: "Habilitations",
    href: "/administration/habilitations",
    icone: KeyRound,
    permission: "GERER_HABILITATIONS",
  },
  // Agences et rattachements : c'est ce qui décide de qui voit quelles
  // affaires (règle 17).
  {
    libelle: "Organigramme",
    href: "/administration/organigramme",
    icone: Network,
    permission: "GERER_ORGANIGRAMME",
  },
  // Rien n'y est automatique : c'est là qu'un humain décide, à la main, du
  // sort des candidats dont la conservation arrive à échéance.
  {
    libelle: "Conservation RGPD",
    href: "/administration/rgpd",
    icone: ShieldAlert,
    permission: "GERER_RGPD",
  },
  // Emprunter les yeux de quelqu'un pour comprendre ce qu'il voit — et la
  // trace de l'avoir fait, qui est la contrepartie de ce pouvoir.
  {
    libelle: "Voir comme",
    href: "/administration/voir-comme",
    icone: Eye,
    permission: "VOIR_COMME",
  },
  // Le geste du jour J (lot 3b) : un écran qui ne sert qu'une fois, réservé
  // à qui porte la permission — COSMIC FOUNDER seul, à la livraison.
  {
    libelle: "Documents vers SharePoint",
    href: "/administration/documents-sharepoint",
    icone: CloudUpload,
    permission: "ENVOYER_DOCUMENTS_SHAREPOINT",
  },
  // Lot 10a : les seuils de la jauge de charge et le jour du point hebdo.
  {
    libelle: "Charge et point hebdo",
    href: "/administration/pilotage",
    icone: SlidersHorizontal,
    permission: "REGLER_PILOTAGE",
  },
  // La preuve de ce qui est sorti du CRM vers un service d'IA.
  { libelle: "Appels à l'IA", href: "/administration/ia", icone: Sparkles },
  // L'API est réservée à l'administration de l'outil : c'est là qu'on va
  // chercher ce qu'un script ou un assistant IA peut appeler, et avec quels
  // droits. Les opérations, elles, obéissent au rôle de qui présente le jeton.
  { libelle: "API", href: "/documentation-api", icone: Plug },
];

/**
 * Les rubriques d'administration visibles pour ces permissions-ci.
 *
 * DEUX RÈGLES, et la seconde est la plus utile : une rubrique qui déclare une
 * permission ne s'affiche qu'avec elle ; une rubrique qui n'en déclare aucune
 * (la documentation de l'API, les appels à l'IA) s'affiche dès qu'une autre
 * l'est — sinon la section entière apparaîtrait pour une page de
 * documentation, ou disparaîtrait pour qui administre vraiment.
 */
function rubriquesAdministration(permissions: ReadonlySet<Permission>): Rubrique[] {
  const administrateurDeQuelqueChose =
    RUBRIQUES_ADMINISTRATION.some(
      (rubrique) => rubrique.permission && permissions.has(rubrique.permission),
    ) || permissions.has("JOURNAL_COMPLET");

  if (!administrateurDeQuelqueChose) return [];

  return RUBRIQUES_ADMINISTRATION.filter(
    (rubrique) => !rubrique.permission || permissions.has(rubrique.permission),
  );
}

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
  utilisateur,
  profil,
  demandesEnAttente = 0,
}: {
  entite: Entite;
  /**
   * Les demandes d'accès qui attendent CETTE personne (lot 9d). Comptées par
   * le gabarit à chaque page — jamais par un minuteur (règle 20) : une
   * demande arrivée pendant qu'on lit apparaît à la page suivante.
   */
  demandesEnAttente?: number;
  /** Sert à n'afficher que les rubriques d'administration qu'on peut ouvrir. */
  utilisateur: UtilisateurCourant | null;
  /**
   * Le bouton « Mon profil », fabriqué par le gabarit. Sous `lg`, la barre
   * haute appartient à la navigation (c'est elle qui ouvre le tiroir) : le
   * bouton s'y range plutôt que de flotter dans une seconde barre fixe qui
   * recouvrirait la première.
   */
  profil?: ReactNode;
}) {
  const chemin = usePathname();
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

  /**
   * Une rubrique est active si l'URL courante lui correspond exactement, ou si
   * elle en est une sous-page (`/comptes/abc` active bien « Comptes »).
   * L'accueil « / » est traité à part, sans quoi il resterait toujours actif.
   */
  function correspond(lien: string) {
    // Une rubrique peut porter des paramètres (« Mode appel » : `?porteur=moi`) :
    // seule l'adresse compte pour savoir où l'on est.
    const href = lien.split("?")[0];
    if (href === "/") return chemin === "/";
    return chemin === href || chemin.startsWith(`${href}/`);
  }

  const administration = utilisateur
    ? rubriquesAdministration(utilisateur.habilitation.permissions)
    : [];

  function estActive(href: string) {
    if (!correspond(href)) return false;
    // La rubrique la plus précise l'emporte : sur /candidats/pipeline, c'est
    // « Pipeline » qui s'allume, pas aussi « Candidats ».
    return !TOUTES_LES_RUBRIQUES.some(
      (rubrique) => rubrique.href.split("?")[0].length > href.split("?")[0].length && correspond(rubrique.href),
    );
  }

  return (
    <>
      {/* --- Barre haute, sous `lg` seulement ---
          Elle est FIXE et le contenu reçoit le dégagement correspondant
          (`layout.tsx`) : en la laissant dans le flux, elle disparaîtrait au
          premier défilement, et avec elle le seul accès au menu. */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-2 border-b border-bordure bg-surface-basse/95 px-3 backdrop-blur-sm lg:hidden">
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
        <BasculeEntite entiteInitiale={entite} />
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
        "fixed inset-y-0 left-0 z-50 flex h-dvh w-60 shrink-0 flex-col border-r border-bordure bg-surface-basse/85 backdrop-blur-sm transition-transform duration-200",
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
      <div className="flex h-16 items-center border-b border-bordure px-4">
        <BasculeEntite entiteInitiale={entite} />
      </div>

      {/* --- Rubriques --- */}
      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <p className="label-vectio mb-2 px-2">Prospection</p>
        <ul className="space-y-0.5">
          {RUBRIQUES_PROSPECTION.map((rubrique) => (
            <li key={rubrique.href}>
              <LienRubrique
                rubrique={rubrique}
                active={estActive(rubrique.href)}
                compteur={rubrique.href === "/acces" ? demandesEnAttente : 0}
              />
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
          {utilisateur?.habilitation.permissions.has("FINANCE_RAPPROCHER")
            ? RUBRIQUES_FINANCE_RESERVEES.map((rubrique) => (
                <li key={rubrique.href}>
                  <LienRubrique rubrique={rubrique} active={estActive(rubrique.href)} />
                </li>
              ))
            : null}
        </ul>

        {/* L'administration s'affiche RUBRIQUE PAR RUBRIQUE, chacune selon sa
            permission. Ce n'est pas la protection — elle est dans les services
            (règle 15) — mais une page inaccessible n'a pas à encombrer la
            navigation des autres, et depuis le lot 8 une habilitation peut
            porter « gérer les habilitations » sans « gérer les utilisateurs ».
            Les rubriques sans permission déclarée (l'API, les appels à l'IA)
            restent visibles dès qu'une autre l'est : elles ne font que lire. */}
        {administration.length > 0 ? (
          <>
            <p className="label-vectio mt-7 mb-2 px-2">Administration</p>
            <ul className="space-y-0.5">
              {administration.map((rubrique) => (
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

      {/* --- Pied : rappel RGPD, volontairement toujours visible --- */}
      <div className="border-t border-bordure px-5 py-4">
        <p className="text-[11px] leading-relaxed text-texte-faible">
          Données personnelles soumises au RGPD.
          <br />
          Aucun contact en opposition n&apos;est démarché.
        </p>
      </div>
    </aside>
    </>
  );
}

function LienRubrique({
  rubrique,
  active,
  compteur = 0,
}: {
  rubrique: Rubrique;
  active: boolean;
  /** Un nombre à signaler à côté du libellé ; rien n'est affiché à zéro. */
  compteur?: number;
}) {
  const Icone = rubrique.icone;

  const contenu = (
    <>
      <Icone className="size-4 shrink-0" strokeWidth={2} />
      <span className="truncate">{rubrique.libelle}</span>
      {compteur > 0 ? (
        <span
          className="ml-auto rounded-full bg-attention/15 px-1.5 text-[10px] font-semibold tabular-nums text-attention"
          aria-label={`${compteur} en attente`}
        >
          {compteur}
        </span>
      ) : null}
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
