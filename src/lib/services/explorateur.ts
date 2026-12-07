/**
 * =============================================================================
 *  Service — L'explorateur d'indicateurs
 * =============================================================================
 *  Un écran, et la question qu'on veut pouvoir poser sans ouvrir de tableur :
 *  « montre-moi le CA réalisé et la marge, par agence, sur l'année, comparés à
 *  l'an dernier ».
 *
 *  IL NE CALCULE RIEN LUI-MÊME. Pour chaque valeur de la dimension demandée,
 *  il rappelle `lireChiffresFinanciers` avec un filtre de plus (règle 21).
 *  C'est plus lent qu'une grosse requête groupée, et c'est un choix assumé :
 *  une agrégation réécrite ici finirait par donner un total différent de celui
 *  du tableau de bord, et personne ne saurait lequel croire. Le projet fait
 *  déjà ce choix dans `lireDetailParAgence`.
 *
 *  LES VALEURS DE LA DIMENSION SONT DÉCOUVERTES DANS LES DONNÉES de la
 *  période, pas énumérées depuis la base entière. Découper par client ne
 *  parcourt donc pas les douze cents comptes du CRM, mais les quelques
 *  dizaines facturées sur la période. C'est ce qui rend l'approche
 *  « une lecture par ligne » tenable.
 *
 *  ET QUAND IL Y EN A TROP, IL REFUSE plutôt que de tronquer. Une liste
 *  coupée en silence est le pire des deux mondes : les totaux ne retombent
 *  plus, et rien ne le dit.
 *
 *  LE PÉRIMÈTRE EST CELUI DE QUI REGARDE, et les filtres le croisent sans
 *  jamais l'élargir — c'est `lireChiffresFinanciers` qui s'en charge, et
 *  l'explorateur ne fait que lui passer des restrictions supplémentaires.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { ENTITES, filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import { filtreMissions } from "@/lib/perimetre";
import {
  estDimensionTemporelle,
  fenetreDeComparaison,
  indicateurExplorable,
  indicateursAutorises,
  suffixeIndicateur,
  trancherPeriode,
  valeurNaturelle,
  variation,
  type Comparaison,
  type Dimension,
  type IndicateurExplorable,
  type Variation,
} from "@/lib/finance/explorateur";
import { moisEntre, ventilerCra } from "@/lib/finance";
import { finQuiFaitFoi } from "@/lib/missions";
import {
  schemaDetailIndicateur,
  schemaExploration,
  schemaVueFinanciere,
} from "@/lib/validations";
import { nomComplet } from "@/lib/utils";
import { libellePermission } from "@/lib/permissions";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission, peutVoirCouts, refusSansFinance } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";
import { refusExport } from "@/lib/services/exports";
import { tracerExportExplorateur } from "@/lib/services/journal";
import { lireChiffresFinanciers, type FiltresFinanciers } from "@/lib/services/pilotage";
import { sansCraEnDouble } from "@/lib/finance/cra-en-double";

/**
 * Au-delà, on refuse. Soixante lignes, c'est déjà plus qu'un écran n'en
 * montre, et chacune coûte une lecture complète : à cent, l'écran mettrait
 * plusieurs secondes pour un tableau que personne ne lit en entier. Le
 * message dit quoi faire — resserrer la période, ou filtrer.
 */
const LIGNES_MAX = 60;

export type ValeurDimension = {
  /** Clé stable : un identifiant, un code d'entité, une clé de tranche. */
  cle: string;
  libelle: string;
  /** Les restrictions à ajouter pour cette ligne. */
  filtres: Partial<FiltresFinanciers>;
};

export type CelluleExploration = {
  indicateur: string;
  /** La valeur brute, dans l'unité de stockage (centimes, centièmes…). */
  brute: number | null;
  /** La même, ramenée en euros, jours ou points : c'est elle qu'on affiche. */
  valeur: number | null;
  /** Sur la fenêtre de comparaison, quand on en demande une. */
  reference: number | null;
  variation: Variation | null;
};

export type LigneExploration = {
  cle: string;
  libelle: string;
  cellules: CelluleExploration[];
};

export type Exploration = {
  dimension: Dimension;
  dimensionLibelle: string;
  indicateurs: { valeur: string; libelle: string; unite: string; suffixe: string; aide: string }[];
  lignes: LigneExploration[];
  /** La ligne de total, calculée en UN appel sur la période entière. */
  total: LigneExploration;
  periode: { du: Date; au: Date };
  comparaison: Comparaison;
  fenetreComparee: { du: Date; au: Date } | null;
  /**
   * Vrai quand le total ne vaut pas la somme des lignes : un découpage par
   * groupe client laisse de côté les factures sans compte rapproché, par
   * exemple. L'écran le dit plutôt que de laisser quelqu'un faire l'addition
   * et se demander où est passé le reste.
   */
  totalSuperieurAuxLignes: boolean;
};

/**
 * L'exploration demandée.
 *
 * LE DROIT EXIGÉ EST CELUI DE L'EXPLORATEUR (`FINANCE_EXPLORER`), que portent
 * les habilitations de pilotage. Ce n'est pas un écran d'ingénieur
 * d'affaires : son tableau de bord à lui arrive à l'étape suivante, borné à
 * ses affaires. Ici on croise librement toutes les dimensions, et c'est un
 * usage de pilotage.
 */
export async function explorerIndicateurs(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<Exploration>> {
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_EXPLORER");
  if (refus) return refus;

  const analyse = schemaExploration.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const demande = analyse.data;

  const voitLesCouts = peutVoirCouts(contexte);
  const autorises = indicateursAutorises(voitLesCouts);

  // Un indicateur réservé demandé par l'URL n'est pas une erreur à afficher :
  // c'est un lien partagé par quelqu'un qui, lui, avait le droit. On le
  // retire en silence — l'écran montre ce qu'on peut voir.
  const indicateurs = demande.indicateurs
    .map((valeur) => indicateurExplorable(valeur))
    .filter((entree): entree is IndicateurExplorable =>
      entree !== null && autorises.includes(entree),
    );

  if (indicateurs.length === 0) {
    return echec("Choisissez au moins un indicateur que vous avez le droit de voir.");
  }

  const base: FiltresFinanciers = {
    portee: demande.portee as Portee,
    agenceId: demande.agenceId,
    proprietaireId: demande.proprietaireId,
    du: demande.du,
    au: demande.au,
  };

  const valeurs = await valeursDeLaDimension(demande.dimension, base, contexte);
  if (valeurs.length > LIGNES_MAX) {
    return echec(
      `Ce découpage donne ${valeurs.length} lignes, au-delà des ${LIGNES_MAX} que l'écran sait montrer utilement. Resserrez la période, ou filtrez par agence ou par ingénieur d'affaires.`,
    );
  }

  const fenetreComparee = fenetreDeComparaison(demande.du, demande.au, demande.comparaison);

  const lignes = await Promise.all(
    valeurs.map(async (valeur) => {
      const filtres = { ...base, ...valeur.filtres };
      const chiffres = await lireChiffresFinanciers(filtres, contexte, maintenant);
      const references = fenetreComparee
        ? await lireChiffresFinanciers(
            // Une dimension TEMPORELLE porte ses propres bornes : la fenêtre
            // de comparaison est alors décalée tranche par tranche, et non
            // appliquée en bloc — sinon chaque mois se comparerait à la même
            // référence.
            { ...filtres, ...decalerPourComparaison(filtres, fenetreComparee, demande) },
            contexte,
            maintenant,
          )
        : null;

      return {
        cle: valeur.cle,
        libelle: valeur.libelle,
        cellules: indicateurs.map((indicateur) => {
          const brute = indicateur.lire(chiffres);
          const reference = references ? indicateur.lire(references) : null;
          return {
            indicateur: indicateur.valeur,
            brute,
            valeur: valeurNaturelle(indicateur, brute),
            reference: valeurNaturelle(indicateur, reference),
            variation: variation(
              indicateur,
              valeurNaturelle(indicateur, brute),
              valeurNaturelle(indicateur, reference),
            ),
          };
        }),
      };
    }),
  );

  // Le total en UN appel sur la période entière, et non la somme des lignes :
  // une moyenne ou un taux ne s'additionnent pas, et un DSO encore moins.
  const chiffresTotaux = await lireChiffresFinanciers(base, contexte, maintenant);
  const referencesTotales = fenetreComparee
    ? await lireChiffresFinanciers({ ...base, ...fenetreComparee }, contexte, maintenant)
    : null;

  const total: LigneExploration = {
    cle: "TOTAL",
    libelle: "Total",
    cellules: indicateurs.map((indicateur) => {
      const brute = indicateur.lire(chiffresTotaux);
      const reference = referencesTotales ? indicateur.lire(referencesTotales) : null;
      return {
        indicateur: indicateur.valeur,
        brute,
        valeur: valeurNaturelle(indicateur, brute),
        reference: valeurNaturelle(indicateur, reference),
        variation: variation(
          indicateur,
          valeurNaturelle(indicateur, brute),
          valeurNaturelle(indicateur, reference),
        ),
      };
    }),
  };

  return reussite({
    dimension: demande.dimension,
    dimensionLibelle: libelleDimension(demande.dimension),
    indicateurs: indicateurs.map((indicateur) => ({
      valeur: indicateur.valeur,
      libelle: indicateur.libelle,
      unite: indicateur.unite,
      suffixe: suffixeIndicateur(indicateur),
      aide: indicateur.aide,
    })),
    lignes,
    total,
    periode: { du: demande.du, au: demande.au },
    comparaison: demande.comparaison,
    fenetreComparee,
    totalSuperieurAuxLignes: totalDepasse(total, lignes),
  });
}

function libelleDimension(dimension: Dimension): string {
  const entrees: Record<Dimension, string> = {
    ENTITE: "Entité",
    AGENCE: "Agence",
    BM: "Ingénieur d'affaires",
    CLIENT: "Client",
    GROUPE_CLIENT: "Groupe client",
    SECTEUR: "Secteur",
    CONSULTANT: "Consultant",
    MOIS: "Mois",
    TRIMESTRE: "Trimestre",
    ANNEE: "Année",
  };
  return entrees[dimension];
}

/**
 * Le total dépasse-t-il la somme des lignes ?
 *
 * SUR LE PREMIER INDICATEUR ADDITIONNABLE seulement : comparer un DSO total à
 * une somme de DSO n'aurait aucun sens. La question posée est « ai-je perdu
 * des lignes en découpant ? », et un montant y répond.
 */
function totalDepasse(total: LigneExploration, lignes: LigneExploration[]): boolean {
  const index = total.cellules.findIndex((cellule) => cellule.brute !== null);
  if (index === -1) return false;

  const somme = lignes.reduce(
    (cumul, ligne) => cumul + (ligne.cellules[index]?.brute ?? 0),
    0,
  );
  const valeurTotale = total.cellules[index].brute ?? 0;

  // DANS UN SEUL SENS : le total PLUS GRAND que la somme veut dire qu'une
  // ligne manque au découpage, et c'est ce qu'on signale. L'inverse — une
  // somme plus grande que le total — voudrait dire qu'une facture est comptée
  // deux fois : ce n'est pas une information pour l'utilisateur, c'est un
  // défaut, et il s'est produit pour de vrai (voir le filtre des factures
  // dans `pilotage.ts`). Un message l'aurait masqué.
  //
  // Un écart d'un euro n'intéresse personne ; au-delà, il y a une ligne.
  return valeurTotale - somme > 100;
}

/**
 * La fenêtre de comparaison d'une LIGNE.
 *
 * Pour une dimension non temporelle, c'est la fenêtre globale. Pour une
 * dimension temporelle, chaque tranche se compare à SA propre tranche
 * décalée : septembre contre septembre de l'an dernier, et non contre
 * l'année entière.
 */
function decalerPourComparaison(
  filtres: FiltresFinanciers,
  fenetreGlobale: { du: Date; au: Date },
  demande: { dimension: Dimension; comparaison: Comparaison },
): { du: Date; au: Date } {
  if (!estDimensionTemporelle(demande.dimension)) return fenetreGlobale;

  const propre = fenetreDeComparaison(filtres.du, filtres.au, demande.comparaison);
  return propre ?? fenetreGlobale;
}

// -----------------------------------------------------------------------------
//  Découvrir les valeurs d'une dimension
// -----------------------------------------------------------------------------

/**
 * Les valeurs présentes DANS LES DONNÉES de la période, et les filtres qui
 * les isolent.
 *
 * ON PART DES MISSIONS DU PÉRIMÈTRE, parce que c'est par elles que tout entre
 * : une facture tient son agence, son entité et son porteur de sa mission, et
 * un consultant n'apparaît que s'il en a une. Énumérer la base entière
 * donnerait des lignes à zéro pour des agences fermées et des clients d'il y a
 * trois ans.
 */
async function valeursDeLaDimension(
  dimension: Dimension,
  base: FiltresFinanciers,
  contexte: Contexte,
): Promise<ValeurDimension[]> {
  if (estDimensionTemporelle(dimension)) {
    return trancherPeriode(base.du, base.au, dimension).map((tranche) => ({
      cle: tranche.cle,
      libelle: tranche.libelle,
      filtres: { du: tranche.du, au: tranche.au },
    }));
  }

  if (dimension === "ENTITE") {
    // Les deux entités, toujours : la comparaison MISTRAL / CONSULTING est
    // l'une des raisons d'être du multi-société, et une entité sans activité
    // doit s'afficher à zéro plutôt que de disparaître.
    return ENTITES.map((entite) => ({
      cle: entite.valeur,
      libelle: entite.libelle,
      filtres: { portee: entite.valeur as Portee },
    }));
  }

  const perimetre = await perimetreDesMissions(base, contexte);

  if (dimension === "AGENCE") {
    const agences = await db.agence.findMany({
      where: { id: { in: [...new Set(perimetre.agenceIds)] } },
      orderBy: [{ entite: "asc" }, { nom: "asc" }],
      select: { id: true, nom: true, entite: true },
    });

    return agences.map((agence) => ({
      cle: agence.id,
      libelle: agence.nom,
      filtres: { agenceId: agence.id },
    }));
  }

  if (dimension === "BM") {
    const porteurs = await db.utilisateur.findMany({
      where: { id: { in: [...new Set(perimetre.proprietaireIds)] } },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true },
    });

    return porteurs.map((porteur) => ({
      cle: porteur.id,
      libelle: nomComplet(porteur.prenom, porteur.nom),
      filtres: { proprietaireId: porteur.id },
    }));
  }

  if (dimension === "CONSULTANT") {
    const consultants = await db.candidat.findMany({
      where: { id: { in: [...new Set(perimetre.candidatIds)] }, anonymiseLe: null },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true },
    });

    return consultants.map((consultant) => ({
      cle: consultant.id,
      libelle: nomComplet(consultant.prenom, consultant.nom),
      filtres: { candidatIds: [consultant.id] },
    }));
  }

  // Les trois dimensions qui passent par les comptes.
  const comptes = await db.compte.findMany({
    where: { id: { in: [...new Set(perimetre.compteIds)] } },
    orderBy: { nom: "asc" },
    select: {
      id: true,
      nom: true,
      secteur: true,
      compteParentId: true,
      compteParent: { select: { id: true, nom: true } },
    },
  });

  if (dimension === "CLIENT") {
    return comptes.map((compte) => ({
      cle: compte.id,
      libelle: compte.nom,
      filtres: { compteIds: [compte.id] },
    }));
  }

  if (dimension === "GROUPE_CLIENT") {
    // Un compte sans maison-mère est son propre groupe : sinon toutes les
    // sociétés indépendantes se retrouveraient dans une ligne « sans groupe »
    // qui ne veut rien dire.
    const groupes = new Map<string, { libelle: string; compteIds: string[] }>();

    for (const compte of comptes) {
      const cle = compte.compteParent?.id ?? compte.id;
      const libelle = compte.compteParent?.nom ?? compte.nom;
      const connu = groupes.get(cle);
      if (connu) connu.compteIds.push(compte.id);
      else groupes.set(cle, { libelle, compteIds: [compte.id] });
    }

    return [...groupes.entries()]
      .sort((a, b) => a[1].libelle.localeCompare(b[1].libelle, "fr"))
      .map(([cle, groupe]) => ({
        cle,
        libelle: groupe.libelle,
        filtres: { compteIds: groupe.compteIds },
      }));
  }

  // SECTEUR
  const secteurs = new Map<string, string[]>();
  for (const compte of comptes) {
    // Le secteur est un texte libre : un compte sans secteur forme sa propre
    // ligne « Non renseigné » plutôt que de disparaître du découpage.
    const cle = compte.secteur?.trim() || "Non renseigné";
    secteurs.set(cle, [...(secteurs.get(cle) ?? []), compte.id]);
  }

  return [...secteurs.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "fr"))
    .map(([secteur, compteIds]) => ({
      cle: secteur,
      libelle: secteur,
      filtres: { compteIds },
    }));
}

/**
 * Ce que les missions du périmètre et de la période font apparaître : quelles
 * agences, quels porteurs, quels clients, quels consultants.
 *
 * LES FACTURES NON RAPPROCHÉES N'Y SONT PAS, et c'est cohérent : elles
 * n'appartiennent à aucune agence ni à aucun porteur. Leur montant reste
 * visible dans l'indicateur « CA non affecté » et dans l'écart entre le total
 * et la somme des lignes, que l'écran signale.
 */
async function perimetreDesMissions(base: FiltresFinanciers, contexte: Contexte) {
  // On passe par le service des chiffres pour hériter EXACTEMENT du même
  // périmètre, puis on relit les missions avec le même filtre. Recalculer le
  // périmètre ici serait un second endroit à maintenir.
  const missions = await db.mission.findMany({
    where: await filtreMissionsActivesSurLaPeriode(base, contexte),
    select: { agenceId: true, proprietaireId: true, compteId: true, candidatId: true },
  });

  return {
    agenceIds: missions
      .map((mission) => mission.agenceId)
      .filter((id): id is string => id !== null),
    proprietaireIds: missions
      .map((mission) => mission.proprietaireId)
      .filter((id): id is string => id !== null),
    compteIds: missions.map((mission) => mission.compteId),
    candidatIds: missions.map((mission) => mission.candidatId),
  };
}

/**
 * Le filtre Prisma des missions du périmètre, EXACTEMENT celui de
 * `lireChiffresFinanciers` — sans aucune borne de période.
 *
 * C'EST CE QUI FAIT QUE LE DÉTAIL DIT CE QUE LE TOTAL A COMPTÉ, et il a fallu
 * le vérifier à l'écran pour s'en apercevoir : une première version bornait
 * aussi les missions à la période, et le total annonçait 12 710 € dont le
 * détail affichait « aucune facture ». Une facture d'octobre peut très bien
 * régler une mission terminée en juin — c'est même le cas normal d'une
 * dernière facture. Les factures, elles, sont bornées par leur date
 * d'émission, dans la requête qui les lit.
 */
async function filtreMissionsDuPerimetre(base: FiltresFinanciers, contexte: Contexte) {
  return {
    ...ACTIF,
    ...filtreBesoinsParPortee(base.portee),
    ...(base.agenceId ? { agenceId: base.agenceId } : {}),
    // Des CHIFFRES : un accès partagé n'y entre jamais (règle 32).
    ...filtreMissions(await perimetreDe(contexte, { partages: false })),
  };
}

/**
 * Les missions ACTIVES sur la période, pour la seule DÉCOUVERTE des valeurs de
 * dimension.
 *
 * POURQUOI UNE BORNE ICI ET PAS AILLEURS : énumérer toutes les missions de
 * l'histoire donnerait des lignes à zéro pour des clients d'il y a trois ans,
 * et chacune coûte une lecture complète. Ce filtre ne sert donc qu'à décider
 * quelles LIGNES montrer — jamais à décider quels chiffres compter. La nuance
 * est précisément celle qui manquait au détail.
 *
 * LE CHEVAUCHEMENT S'ÉCRIT COMME UN ENSEMBLE À INCLURE, jamais comme une
 * négation : `NOT (fin < du)` vaudrait NULL — donc faux — sur une mission sans
 * date de fin, et les missions les plus solides disparaîtraient du découpage
 * (piège SQL connu du projet).
 */
async function filtreMissionsActivesSurLaPeriode(base: FiltresFinanciers, contexte: Contexte) {
  return {
    ...(await filtreMissionsDuPerimetre(base, contexte)),
    demarragePrevuLe: { lte: base.au },
    OR: [
      { finReelleLe: { gte: base.du } },
      { finReelleLe: null, finPrevueLe: { gte: base.du } },
      { finReelleLe: null, finPrevueLe: null },
    ],
  };
}

// -----------------------------------------------------------------------------
//  Le détail derrière un chiffre
// -----------------------------------------------------------------------------

/**
 * Les lignes qui composent un indicateur.
 *
 * SANS LUI, L'EXPLORATEUR N'EST PAS VÉRIFIABLE. Un tableau de bord qu'on ne
 * peut pas ouvrir se croit ou ne se croit pas ; celui-ci se vérifie. C'est
 * aussi la façon la plus rapide de comprendre un chiffre surprenant — presque
 * toujours un rapprochement manquant ou une facture restée en brouillon.
 *
 * TROIS FAMILLES, parce que les vingt indicateurs ne comptent que trois sortes
 * de lignes : des factures, des mois de CRA, ou des missions. Les nommer ainsi
 * évite vingt fonctions de détail qui diraient la même chose.
 */
export type FamilleDetail = "FACTURES" | "CRA" | "MISSIONS";

const FAMILLE_PAR_INDICATEUR: Record<string, FamilleDetail> = {
  CA_FACTURE: "FACTURES",
  CA_NON_AFFECTE: "FACTURES",
  ENCOURS: "FACTURES",
  ENCOURS_ECHU: "FACTURES",
  FACTURES_EN_RETARD: "FACTURES",
  DSO: "FACTURES",
  CA_REALISE: "CRA",
  JOURS_PRODUITS: "CRA",
  JOURS_NON_VENTILES: "CRA",
  TJM_MOYEN: "CRA",
  TAUX_OCCUPATION: "CRA",
  MARGE_THEORIQUE: "CRA",
  MARGE_THEORIQUE_POURCENT: "CRA",
  MARGE_REELLE: "CRA",
  MARGE_REELLE_POURCENT: "CRA",
  CA_PREVISIONNEL: "MISSIONS",
  CONSULTANTS: "MISSIONS",
  DUREE_MOYENNE_MISSION: "MISSIONS",
  TAUX_RENOUVELLEMENT: "MISSIONS",
  PIPELINE_PONDERE: "MISSIONS",
};

export type DetailIndicateur = {
  indicateur: string;
  indicateurLibelle: string;
  famille: FamilleDetail;
  factures: {
    id: string;
    numero: string | null;
    compteNom: string | null;
    emiseLe: Date;
    echeanceLe: Date | null;
    statut: string;
    montantHtCentimes: number;
    resteCentimes: number;
    rapprochee: boolean;
  }[];
  cra: {
    mois: string;
    consultantNom: string;
    joursCentiemes: number;
    statut: string;
    missionCompteNom: string | null;
    tjmEuros: number | null;
    motifNonVentile: string | null;
  }[];
  missions: {
    id: string;
    compteNom: string;
    consultantNom: string;
    statut: string;
    tjmVendu: number;
    debut: Date;
    fin: Date | null;
    renouvellementsSignes: number;
  }[];
};

/**
 * Au-delà, on s'arrête : un détail est fait pour être LU. Deux cents factures
 * suffisent à comprendre un chiffre ; deux mille feraient un export, et
 * l'export existe.
 */
const LIGNES_DETAIL_MAX = 200;

export async function lireDetailIndicateur(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<DetailIndicateur>> {
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_EXPLORER");
  if (refus) return refus;

  const analyse = schemaDetailIndicateur.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const demande = analyse.data;

  const indicateur = indicateurExplorable(demande.indicateur);
  if (!indicateur) return echec("Indicateur inconnu.");
  // Un indicateur réservé ne s'ouvre pas sans le droit : le masque de la
  // règle 19 vaut pour le détail autant que pour le total.
  if (indicateur.reserve && !peutVoirCouts(contexte)) {
    return echec(
      `Cet indicateur demande la permission « ${libellePermission("FINANCE_VOIR_COUTS")} ».`,
    );
  }

  const famille = FAMILLE_PAR_INDICATEUR[indicateur.valeur] ?? "FACTURES";
  const base: FiltresFinanciers = {
    portee: demande.portee as Portee,
    agenceId: demande.agenceId,
    proprietaireId: demande.proprietaireId,
    du: demande.du,
    au: demande.au,
    compteIds: demande.compteIds,
    candidatIds: demande.candidatIds,
  };

  const enTete = {
    indicateur: indicateur.valeur,
    indicateurLibelle: indicateur.libelle,
    famille,
    factures: [],
    cra: [],
    missions: [],
  };

  const missionsDuPerimetre = await filtreMissionsDuPerimetre(base, contexte);
  const avecComptes = {
    ...missionsDuPerimetre,
    ...(base.compteIds ? { compteId: { in: [...base.compteIds] } } : {}),
    ...(base.candidatIds ? { candidatId: { in: [...base.candidatIds] } } : {}),
  };

  if (famille === "FACTURES") {
    // « CA non affecté » est le seul à regarder les factures SANS mission :
    // toutes les autres entrent dans le périmètre par une mission.
    const sansMission = indicateur.valeur === "CA_NON_AFFECTE";
    const factures = await db.factureClient.findMany({
      where: {
        absenteDepuisLe: null,
        emiseLe: { gte: base.du, lte: base.au },
        ...(sansMission
          ? {
              missionId: null,
              ...(base.compteIds ? { compteId: { in: [...base.compteIds] } } : {}),
            }
          : { mission: { is: avecComptes } }),
      },
      orderBy: { emiseLe: "desc" },
      take: LIGNES_DETAIL_MAX,
      select: {
        id: true,
        numero: true,
        emiseLe: true,
        echeanceLe: true,
        statut: true,
        montantHtCentimes: true,
        montantTtcCentimes: true,
        montantPayeCentimes: true,
        missionId: true,
        compte: { select: { nom: true } },
      },
    });

    return reussite({
      ...enTete,
      factures: factures.map((facture) => ({
        id: facture.id,
        numero: facture.numero,
        compteNom: facture.compte?.nom ?? null,
        emiseLe: facture.emiseLe,
        echeanceLe: facture.echeanceLe,
        statut: facture.statut,
        montantHtCentimes: facture.montantHtCentimes,
        resteCentimes: facture.montantTtcCentimes - facture.montantPayeCentimes,
        rapprochee: facture.missionId !== null,
      })),
    });
  }

  if (famille === "MISSIONS") {
    const missions = await db.mission.findMany({
      where: avecComptes,
      orderBy: { demarragePrevuLe: "desc" },
      take: LIGNES_DETAIL_MAX,
      select: {
        id: true,
        statut: true,
        tjmVendu: true,
        demarragePrevuLe: true,
        demarrageReelLe: true,
        finPrevueLe: true,
        finReelleLe: true,
        compte: { select: { nom: true } },
        candidat: { select: { prenom: true, nom: true } },
        renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
      },
    });

    return reussite({
      ...enTete,
      missions: missions.map((mission) => ({
        id: mission.id,
        compteNom: mission.compte.nom,
        consultantNom: nomComplet(mission.candidat.prenom, mission.candidat.nom),
        statut: mission.statut,
        tjmVendu: mission.tjmVendu,
        debut: mission.demarrageReelLe ?? mission.demarragePrevuLe,
        fin: mission.finReelleLe ?? finQuiFaitFoi(mission),
        renouvellementsSignes: mission.renouvellements.filter(
          (avenant) => avenant.signeLe !== null,
        ).length,
      })),
    });
  }

  // CRA : on reprend la MÊME ventilation que le service des chiffres, pour que
  // le détail dise exactement ce que le total a compté (règle 21). C'est aussi
  // ce qui permet de voir, ligne par ligne, pourquoi un mois n'est pas
  // ventilé.
  const consultants = await db.candidat.findMany({
    where: { ...ACTIF, anonymiseLe: null, statut: "CONSULTANT", missions: { some: avecComptes } },
    select: {
      id: true,
      prenom: true,
      nom: true,
      missions: {
        where: ACTIF,
        select: {
          id: true,
          compteId: true,
          statut: true,
          tjmVendu: true,
          coutJournalier: true,
          demarragePrevuLe: true,
          demarrageReelLe: true,
          finPrevueLe: true,
          finReelleLe: true,
          compte: { select: { nom: true } },
          renouvellements: {
            where: ACTIF,
            select: { prendEffetLe: true, finPrevueLe: true, tjmVendu: true, signeLe: true },
          },
        },
      },
    },
  });

  const ids = consultants.map((consultant) => consultant.id);
  const lignes =
    ids.length === 0
      ? []
      : await db.craMensuel.findMany({
          where: { candidatId: { in: ids }, mois: { in: moisEntre(base.du, base.au) } },
          orderBy: [{ mois: "desc" }],
          take: LIGNES_DETAIL_MAX * 2,
          select: {
            mois: true,
            candidatId: true,
            quantiteCentiemes: true,
            unite: true,
            statut: true, missionId: true,
            sourceExterne: true,
          },
        }).then(sansCraEnDouble);

  const parConsultant = new Map(consultants.map((consultant) => [consultant.id, consultant]));

  return reussite({
    ...enTete,
    cra: lignes.map((ligne) => {
      const consultant = parConsultant.get(ligne.candidatId ?? "");
      const ventile = ventilerCra(ligne, consultant?.missions ?? []);
      const mission = consultant?.missions.find(
        (candidate) => candidate.id === ventile.mission?.id,
      );

      return {
        mois: ligne.mois,
        consultantNom: consultant
          ? nomComplet(consultant.prenom, consultant.nom)
          : "Consultant inconnu",
        joursCentiemes: ligne.quantiteCentiemes,
        statut: ligne.statut,
        missionCompteNom: mission?.compte.nom ?? null,
        tjmEuros: ventile.tjmEuros,
        motifNonVentile: ventile.motifNonVentile,
      };
    }),
  });
}

// -----------------------------------------------------------------------------
//  Les vues mises de côté
// -----------------------------------------------------------------------------

/**
 * Caractères admis dans une chaîne de requête enregistrée.
 *
 * ON NE STOCKE PAS N'IMPORTE QUOI, parce que ce texte ressort dans un `href`.
 * Même si la page revalide chaque paramètre, une chaîne contenant un
 * protocole, un chemin ou un fragment permettrait de fabriquer un lien qui ne
 * mène pas où le nom le promet — et une vue partagée est faite pour être
 * cliquée de confiance. On n'accepte donc que la forme d'une chaîne de
 * requête, sans « ? », sans « / » et sans « : ».
 */
const REQUETE_ADMISE = /^[A-Za-z0-9_,=&.\-]+$/;

export type VueMiseDeCote = {
  id: string;
  nom: string;
  requete: string;
  auteur: string | null;
  creeLe: Date;
};

/** Les vues du groupe, par ordre alphabétique. */
export async function listerVues(contexte: Contexte): Promise<ResultatService<VueMiseDeCote[]>> {
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_EXPLORER");
  if (refus) return refus;

  const vues = await db.vueFinanciere.findMany({
    orderBy: { nom: "asc" },
    include: { creePar: { select: { prenom: true, nom: true } } },
  });

  return reussite(
    vues.map((vue) => ({
      id: vue.id,
      nom: vue.nom,
      requete: vue.requete,
      auteur: vue.creePar ? nomComplet(vue.creePar.prenom, vue.creePar.nom) : null,
      creeLe: vue.creeLe,
    })),
  );
}

/**
 * Met une vue de côté, ou remplace celle du même nom.
 *
 * REMPLACER PLUTÔT QUE REFUSER : enregistrer « CA par agence » deux fois
 * signifie qu'on vient de l'améliorer, pas qu'on s'est trompé. Refuser
 * obligerait à inventer « CA par agence 2 », et le menu se remplirait de
 * variantes dont personne ne saurait laquelle est la bonne.
 */
export async function enregistrerVue(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; nom: string }>> {
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_EXPLORER");
  if (refus) return refus;

  const analyse = schemaVueFinanciere.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const demande = analyse.data;

  if (!REQUETE_ADMISE.test(demande.requete)) {
    return echec("Cette vue n'est pas enregistrable : son adresse contient des caractères inattendus.", {
      requete: ["Adresse inattendue."],
    });
  }

  // La vue elle-même doit être une exploration valide : enregistrer une vue
  // qui ne s'ouvre pas serait un lien mort dans le menu.
  const parametres = Object.fromEntries(new URLSearchParams(demande.requete).entries());
  if (!schemaExploration.safeParse(parametres).success) {
    return echec("Cette vue ne s'ouvre pas : vérifiez la période et les indicateurs choisis.");
  }

  const vue = await db.vueFinanciere.upsert({
    where: { nom: demande.nom },
    create: { nom: demande.nom, requete: demande.requete, creeParId: contexte.utilisateurId },
    update: { requete: demande.requete, creeParId: contexte.utilisateurId },
  });

  return reussite({ id: vue.id, nom: vue.nom });
}

/**
 * Le détail d'UNE LIGNE du tableau : « ouvre-moi les factures qui font ces
 * 128 400 € chez Méridien Tech ».
 *
 * POURQUOI PASSER PAR LA CLÉ DE LA LIGNE plutôt que de mettre ses filtres dans
 * l'URL : une ligne « groupe client » porte une liste de comptes, une ligne
 * « mois » porte deux dates. Les sérialiser ferait des adresses illisibles et
 * impossibles à recopier dans un message — or la vue partagée par lien est
 * tout l'intérêt de cet écran. On garde donc `ligne=<clé>`, et c'est le
 * service qui retrouve les filtres, au seul endroit qui sache les construire.
 */
export async function lireDetailDeLaLigne(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<DetailIndicateur>> {
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_EXPLORER");
  if (refus) return refus;

  const analyse = schemaExploration.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const demande = analyse.data;

  const ligne = typeof (entree as { ligne?: unknown })?.ligne === "string"
    ? (entree as { ligne: string }).ligne
    : "TOTAL";
  const indicateur = typeof (entree as { detail?: unknown })?.detail === "string"
    ? (entree as { detail: string }).detail
    : "";

  const base: FiltresFinanciers = {
    portee: demande.portee as Portee,
    agenceId: demande.agenceId,
    proprietaireId: demande.proprietaireId,
    du: demande.du,
    au: demande.au,
  };

  // La ligne « Total » n'a pas de filtre propre : c'est la période entière.
  const valeurs = ligne === "TOTAL" ? [] : await valeursDeLaDimension(demande.dimension, base, contexte);
  const trouvee = valeurs.find((valeur) => valeur.cle === ligne);

  // Une clé inconnue — un lien partagé après qu'un client a été renommé, par
  // exemple — retombe sur le total plutôt que de montrer une erreur : le
  // chiffre global reste vrai, et c'est mieux que rien.
  const filtres = { ...base, ...(trouvee?.filtres ?? {}) };

  return lireDetailIndicateur(
    {
      indicateur,
      portee: filtres.portee,
      du: filtres.du.toISOString().slice(0, 10),
      au: filtres.au.toISOString().slice(0, 10),
      agenceId: filtres.agenceId ?? "",
      proprietaireId: filtres.proprietaireId ?? "",
      compteIds: filtres.compteIds ?? null,
      candidatIds: filtres.candidatIds ?? null,
    },
    contexte,
  );
}

/**
 * L'EXPORT EXCEL DE L'EXPLORATION (lot 12) : réservé à `EXPORTER_DONNEES`
 * — voir l'explorateur ne suffit plus pour en sortir un fichier. Le contenu
 * est EXACTEMENT celui de l'écran (`explorerIndicateurs`, mêmes paramètres),
 * et la ligne du journal est écrite AVANT de le rendre (audit I5).
 */
export async function exporterExploration(
  parametres: Record<string, string>,
  contexte: Contexte,
): Promise<ResultatService<Exploration>> {
  const refus = refusExport(contexte);
  if (refus) return refus;
  const resultat = await explorerIndicateurs(parametres, contexte);
  if (!resultat.succes) return resultat;
  await tracerExportExplorateur(parametres, resultat.donnees.lignes.length, contexte);
  return resultat;
}
