/**
 * =============================================================================
 *  Service — Missions
 * =============================================================================
 *  Un consultant placé chez un client : le bout de la chaîne de valeur du CRM,
 *  et la seule source de la marge.
 *
 *  AUCUNE FONCTION DE CRÉATION ICI, ET C'EST VOLONTAIRE. Une mission naît
 *  TOUJOURS d'un besoin, au R+ (docs/VISION.md, section 3 bis) : la mécanique
 *  arrive à l'étape suivante du lot 5, dans `positionnements.ts`. Une mission
 *  saisie à la main serait une mission sans histoire — sans RT, sans R+, donc
 *  invisible des entonnoirs et des taux de transformation. Ce fichier sait la
 *  LIRE, la CORRIGER, la PROLONGER et l'ARCHIVER ; il ne l'invente pas.
 *
 *  CLOISONNÉE PAR PÉRIMÈTRE (règle 17), comme un besoin : une mission n'est
 *  visible que dans le périmètre de son porteur. Les pages ne lisent donc pas
 *  `db.mission` elles-mêmes — `tests/architecture.test.ts` le vérifie.
 *
 *  LE SALAIRE DU CONSULTANT N'EST PAS ICI : la mission porte un COÛT
 *  JOURNALIER, qui fait la marge et se voit dans le périmètre. La rémunération
 *  de la personne, elle, relève de la fiche consultant et d'un droit à part
 *  (`peutVoirCouts`).
 * =============================================================================
 */

import { chiffresDeMissionVisibles, financeDeMissionVisible } from "@/lib/services/visibilite";
import { signalerActivite } from "@/lib/signaux-activite";
import { db } from "@/lib/db";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import {
  calculerMarge,
  estActive,
  finQuiFaitFoi,
  libelleStatutMission,
  PALIERS_ALERTE_FIN,
  reculerDe,
  STATUTS_MISSION_ACTIFS,
} from "@/lib/missions";
import { contactVisible, estConnecte, filtreMissions, SOCIETES_DU_CONTACT, type Perimetre } from "@/lib/perimetre";
import { estContactLibre } from "@/lib/services/contacts";
import { remunerationDe, type VueArchives } from "@/lib/referentiels";
import { moisDe } from "@/lib/finance/valeurs";
import { recalculerStatutBesoin } from "@/lib/services/besoins";
import { contientTexte, rechercheMultiMots } from "@/lib/utils";
import {
  schemaAnnulationMission,
  schemaAccueilClient, schemaTauxOccupation, schemaHnoDuMois,
  schemaFinMission,
  schemaChampMissionSurPlace,
  schemaMission,
  schemaRenouvellement,
} from "@/lib/validations";
import {
  avecManques,
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import { aLaPermission } from "@/lib/services/droits";
import {
  changerArchivage,
  echecFicheArchivee,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
} from "@/lib/services/journal";
import {
  exigerDroitSurFiche,
  exigerLectureDansPerimetre,
  perimetreDe,
} from "@/lib/services/perimetre";
import type { Mission, Prisma, Renouvellement } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Lectures cloisonnées
// -----------------------------------------------------------------------------

export type FiltresMissions = {
  portee: Portee;
  vue?: VueArchives;
  recherche?: string | null;
  statut?: string | null;
  /** Restreint à un porteur précis, À L'INTÉRIEUR du périmètre. */
  proprietaireId?: string | null;
  agenceId?: string | null;
  candidatId?: string | null;
  /** Les missions chez un client précis : la préparation d'un rendez-vous. */
  compteId?: string | null;
  /** `true` ne garde que « À démarrer » et « En cours ». */
  activesSeulement?: boolean;
};

/**
 * Clause Prisma d'une liste de missions. Portée d'entité et périmètre sont
 * deux choses distinctes qui s'appliquent ensemble : l'une dit de quelle
 * MARQUE on parle, l'autre de QUI.
 */
function clauseMissions(filtres: FiltresMissions, perimetre: Perimetre): Prisma.MissionWhereInput {
  const clause: Prisma.MissionWhereInput = {
    ...filtreArchives(filtres.vue ?? "actifs"),
    // Une mission porte sa propre entité : le filtre de portée des besoins
    // s'applique tel quel, puisque la forme de la clause est la même.
    ...filtreBesoinsParPortee(filtres.portee),
    ...filtreMissions(perimetre),
  };

  // Par mots (21/12/2026) : « Prénom Nom » du consultant trouve la mission.
  // Posée À CÔTÉ du `AND` des filtres de périmètre, jamais à sa place.
  const parMots = rechercheMultiMots(filtres.recherche, (mot): Prisma.MissionWhereInput[] => [
    { candidat: { is: { nom: contientTexte(mot) } } },
    { candidat: { is: { prenom: contientTexte(mot) } } },
    { compte: { is: { nom: contientTexte(mot) } } },
    { besoin: { is: { titre: contientTexte(mot) } } },
  ]);
  if ("AND" in parMots) {
    const existant = clause.AND ? (Array.isArray(clause.AND) ? clause.AND : [clause.AND]) : [];
    clause.AND = [...existant, parMots];
  }
  if (filtres.statut) clause.statut = filtres.statut;
  if (filtres.activesSeulement) clause.statut = { in: [...STATUTS_MISSION_ACTIFS] };
  if (filtres.proprietaireId) clause.proprietaireId = filtres.proprietaireId;
  if (filtres.agenceId) clause.agenceId = filtres.agenceId;
  if (filtres.candidatId) clause.candidatId = filtres.candidatId;
  if (filtres.compteId) clause.compteId = filtres.compteId;

  return clause;
}

/** Ce qu'une liste de missions affiche, consultant et client compris. */
const CHAMPS_LISTE = {
  candidat: { select: { id: true, prenom: true, nom: true, titre: true, typeContrat: true, propositionContrat: true } },
  compte: { select: { id: true, nom: true } },
  besoin: { select: { id: true, titre: true } },
  proprietaire: { select: { id: true, prenom: true, nom: true } },
  agence: { select: { id: true, nom: true, entite: true } },
  renouvellements: {
    where: ACTIF,
    orderBy: { finPrevueLe: "desc" },
    select: { id: true, finPrevueLe: true, signeLe: true, tjmVendu: true },
  },
} satisfies Prisma.MissionInclude;

/**
 * Les missions du périmètre, de la fin la plus proche à la plus lointaine :
 * c'est l'ordre utile, puisque c'est la fin qui appelle une action.
 */
export async function listerMissions(filtres: FiltresMissions, contexte: Contexte) {
  const perimetre = await perimetreDe(contexte);

  const missions = await db.mission.findMany({
    where: clauseMissions(filtres, perimetre),
    orderBy: [{ statut: "asc" }, { finPrevueLe: "asc" }, { demarragePrevuLe: "asc" }],
    include: CHAMPS_LISTE,
  });

  // La marge et la date de fin qui fait foi sont calculées une fois ici, pour
  // que l'écran, l'API et l'assistant IA annoncent le même chiffre.
  return missions.map((mission) =>
    masquerChiffres(
      { ...mission, marge: calculerMarge(mission), finQuiFaitFoi: finQuiFaitFoi(mission) },
      perimetre,
      contexte,
    ),
  );
}

/**
 * LES CHIFFRES D'UNE MISSION VUE PAR UN ACCÈS PARTAGÉ SONT MASQUÉS (règle 32),
 * ET CEUX D'UNE MISSION VUE SANS L'UNE DES CASES DE RÉMUNÉRATION (lot 15,
 * `chiffresDeMissionVisibles`).
 *
 * Un accès partagé ouvre la mission d'une autre société — qui, chez quel
 * client, jusqu'à quand —, jamais ce qu'elle rapporte : TJM vendu, coût
 * journalier, marge, et les tarifs de ses avenants. Le masque est posé ICI,
 * dans le service, pour que l'écran, l'API et le serveur MCP montrent la même
 * chose ; `chiffresMasques` dit à l'écran pourquoi la case est vide.
 */
export function masquerChiffres<
  T extends {
    proprietaireId: string | null;
    entite: string;
    tjmVendu: number;
    coutJournalier: number | null;
    marge: unknown;
  },
>(mission: T, perimetre: Perimetre, contexte: Contexte): ChiffresMasquables<T> {
  // Type de retour ÉCRIT, et non déduit : en étalant un type générique,
  // TypeScript fabrique une intersection où `marge` devient impossible, et ne
  // signale plus aucun écran qui la lirait sans vérifier — la première
  // version de ce masque compilait, et la fiche aurait planté.
  if (financeDeMissionVisible(contexte, perimetre, mission)) {
    return { ...mission, chiffresMasques: false, financeMasquee: false };
  }
  // Le TJM vendu sans la finance : le Business Manager de la mission
  // (08/12/2026). Coût et marge restent aux Founders.
  if (chiffresDeMissionVisibles(contexte, perimetre, mission)) {
    return { ...mission, coutJournalier: null, marge: null, chiffresMasques: false, financeMasquee: true };
  }
  return { ...mission, tjmVendu: null, coutJournalier: null, marge: null, chiffresMasques: true, financeMasquee: true };
}

type ChiffresMasquables<T extends { marge: unknown }> = Omit<
  T,
  "tjmVendu" | "coutJournalier" | "marge"
> & {
  tjmVendu: number | null;
  coutJournalier: number | null;
  marge: T["marge"] | null;
  chiffresMasques: boolean;
  /** Coût et marge masqués (Founders seulement), le TJM vendu peut rester. */
  financeMasquee: boolean;
};

export type MissionListee = Awaited<ReturnType<typeof listerMissions>>[number];

/** Résumé d'une mission, pour un titre de page ou un fil d'Ariane. */
export async function lireMission(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; statut: string; archiveLe: Date | null; intitule: string }>> {
  const mission = await db.mission.findUnique({
    where: { id, supprimeLe: null },
    select: {
      id: true,
      statut: true,
      archiveLe: true,
      proprietaireId: true,
      // La société et le compte : c'est par eux que la règle 32 décide.
      entite: true,
      compteId: true,
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
    },
  });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return refus;

  return reussite({
    id: mission.id,
    statut: mission.statut,
    archiveLe: mission.archiveLe,
    intitule: `${mission.candidat.prenom} ${mission.candidat.nom} chez ${mission.compte.nom}`,
  });
}

/** Ce qu'on relit d'un contact client pour le nommer, et pour juger s'il se voit. */
const CHAMPS_INTERLOCUTEUR = {
  id: true,
  prenom: true,
  nom: true,
  intitulePoste: true,
  proprietaireId: true,
  compteId: true,
  ...SOCIETES_DU_CONTACT,
} as const;

/** La fiche complète d'une mission : conditions, avenants, ordre de mission. */
export async function lireFicheMission(id: string, contexte: Contexte) {
  const mission = await db.mission.findUnique({
    where: { id, supprimeLe: null },
    include: {
      ...CHAMPS_LISTE,
      archivePar: { select: { prenom: true, nom: true } },
      contact: { select: CHAMPS_INTERLOCUTEUR },
      // L'interlocuteur client est d'abord le demandeur du BESOIN d'origine.
      besoin: { select: { id: true, titre: true, contact: { select: CHAMPS_INTERLOCUTEUR } } },
      positionnement: { select: { id: true, etape: true, rPlusLe: true } },
      // ARCHIVÉS COMPRIS, puis séparés plus bas : un avenant archivé par erreur
      // doit pouvoir se restaurer depuis la fiche (règle 8), et il n'y a qu'ici
      // qu'on peut le voir. Ce qui ENTRE DANS LES CALCULS reste la liste des
      // actifs, montée juste après.
      renouvellements: {
        orderBy: { prendEffetLe: "asc" },
        include: { archivePar: { select: { prenom: true, nom: true } } },
      },
      documents: {
        where: { ...ACTIF, fichierEffaceLe: null },
        orderBy: { creeLe: "desc" },
        select: { id: true, type: true, nomFichier: true, creeLe: true, modeleVersionId: true },
      },
      hnoMensuels: {
        orderBy: { mois: "desc" },
        select: { id: true, mois: true, factureEnPlusCentimes: true, payeEnPlusCentimes: true, commentaire: true },
      },
    },
  });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return refus;

  const avenantsActifs = mission.renouvellements.filter((avenant) => avenant.archiveLe === null);
  const perimetre = await perimetreDe(contexte);
  const fiche = masquerChiffres(
    {
      ...mission,
      marge: calculerMarge(mission),
      finQuiFaitFoi: finQuiFaitFoi({ ...mission, renouvellements: avenantsActifs }),
    },
    perimetre,
    contexte,
  );
  // Les avenants portent leur propre TJM et leur propre coût : masqués avec
  // la mission — le coût suit la finance (Founders), le TJM les chiffres.
  const avenants = (liste: typeof mission.renouvellements) =>
    liste.map((avenant) => ({
      ...avenant,
      tjmVendu: fiche.chiffresMasques ? null : avenant.tjmVendu,
      coutJournalier: fiche.financeMasquee ? null : avenant.coutJournalier,
    }));

  // L'INTERLOCUTEUR CLIENT (fiche mission réorganisée, 10/12/2026) : le
  // demandeur du besoin d'origine, sinon le contact saisi sur la mission. Il
  // se lit comme sa fiche (règle 17) : hors de vue, l'écran montre le compte
  // sans nommer la personne.
  const ficheVisibleOuLibre = new Set<string>();
  for (const contact of [mission.besoin.contact, mission.contact]) {
    if (contact && (contactVisible(perimetre, contact) || (estConnecte(perimetre) && (await estContactLibre(contact))))) {
      ficheVisibleOuLibre.add(contact.id);
    }
  }
  const contactClient = mission.besoin.contact ?? mission.contact;
  const interlocuteur = contactClient
    ? ficheVisibleOuLibre.has(contactClient.id)
      ? {
          visible: true as const,
          id: contactClient.id,
          prenom: contactClient.prenom,
          nom: contactClient.nom,
          intitulePoste: contactClient.intitulePoste,
        }
      : { visible: false as const }
    : null;

  return reussite({
    ...fiche,
    // Un contact hors de vue n'est nommé NULLE PART dans la réponse, API comprise.
    contact: fiche.contact && ficheVisibleOuLibre.has(fiche.contact.id) ? fiche.contact : null,
    besoin: { id: mission.besoin.id, titre: mission.besoin.titre },
    interlocuteur,
    // Lot A : les HNO sont la finance de la mission — aux Founders seuls
    // depuis le 08/12/2026 (`financeDeMissionVisible`).
    hnoMensuels: fiche.financeMasquee ? [] : mission.hnoMensuels,
    renouvellements: avenants(avenantsActifs),
    renouvellementsArchives: avenants(
      mission.renouvellements.filter((avenant) => avenant.archiveLe !== null),
    ),
  });
}

export type FicheMission = Extract<
  Awaited<ReturnType<typeof lireFicheMission>>,
  { succes: true }
>["donnees"];

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

/**
 * Corrige une mission : client, contact, agence, porteur, tarifs, dates, lieu.
 *
 * Le consultant, le besoin d'origine et le positionnement n'y sont PAS : ce
 * sont eux qui font la mission. Se tromper de consultant, ce n'est pas une
 * faute de frappe, c'est une autre mission — on annule celle-ci et on repart
 * du besoin.
 *
 * CORRECTIONS TERRAIN V1, point 7 :
 *   · UN CHAMP ABSENT DE LA DEMANDE GARDE SA VALEUR. Le formulaire envoie tout,
 *     mais un appel d'API qui ne corrige que la date ne doit pas vider le
 *     porteur ou le contact au passage.
 *   · LE DÉMARRAGE RÉEL se corrige ici, une fois le D+ fait — jamais dans le
 *     futur, jamais après la fin réelle. Les indicateurs le relisent à
 *     l'affichage ; le variable aussi, et un mois déjà validé ne bouge pas :
 *     l'écart part en régularisation le mois suivant (règle 39).
 *   · LE TJM VENDU et LE COÛT JOURNALIER ont chacun leur permission
 *     (`PLACEMENT_SAISIR_TJM_VENDU`, `FINANCE_MODIFIER_COUTS`), en plus du
 *     droit sur la mission : porteur et sa ligne (règle 15).
 */
export async function modifierMission(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Mission>> {
  const analyse = schemaMission.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuelle = await db.mission.findUnique({ where: { id } });
  if (!actuelle) return echecIntrouvable("Cette mission n'existe plus.");
  if (actuelle.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", actuelle);
  if (refusDroit) return refusDroit;

  // Ce que la demande porte vraiment : le reste garde sa valeur.
  const presents = new Set(typeof entree === "object" && entree !== null ? Object.keys(entree) : []);
  const garder = <K extends keyof typeof analyse.data & keyof Mission>(cle: K) =>
    presents.has(cle) ? analyse.data[cle] : actuelle[cle];
  const voulue = {
    compteId: analyse.data.compteId,
    contactId: garder("contactId"),
    agenceId: garder("agenceId"),
    proprietaireId: garder("proprietaireId"),
    entite: analyse.data.entite ?? actuelle.entite,
    tjmVendu: analyse.data.tjmVendu,
    coutJournalier: garder("coutJournalier"),
    demarragePrevuLe: analyse.data.demarragePrevuLe,
    demarrageReelLe: garder("demarrageReelLe"),
    finPrevueLe: garder("finPrevueLe"),
    notes: garder("notes"),
    lieu: garder("lieu"),
    teletravail: garder("teletravail"),
    fraisTransportsEnCommun: garder("fraisTransportsEnCommun") ?? actuelle.fraisTransportsEnCommun,
    fraisForfaitSite: garder("fraisForfaitSite") ?? actuelle.fraisForfaitSite,
    fraisTicketRestaurant: garder("fraisTicketRestaurant") ?? actuelle.fraisTicketRestaurant,
  };

  if (voulue.tjmVendu !== actuelle.tjmVendu && !aLaPermission(contexte, "PLACEMENT_SAISIR_TJM_VENDU")) {
    return echecDroit("Corriger le TJM vendu demande la permission « Saisir le TJM vendu ».");
  }
  if (voulue.coutJournalier !== actuelle.coutJournalier && !aLaPermission(contexte, "FINANCE_MODIFIER_COUTS")) {
    return echecDroit("Corriger le coût journalier demande la permission « saisir les coûts et les TJM d'achat ».");
  }

  const refusDemarrage = verifierDemarrageReel(actuelle, voulue.demarrageReelLe, maintenant);
  if (refusDemarrage) return refusDemarrage;

  const refusArchives = await verifierReferencesActives(
    { compteId: voulue.compteId, contactId: voulue.contactId },
    { compteId: actuelle.compteId, contactId: actuelle.contactId },
  );
  if (refusArchives) return refusArchives;

  const refusDates = verifierCoherenceDesDates({
    demarragePrevuLe: voulue.demarragePrevuLe,
    finPrevueLe: voulue.finPrevueLe,
  });
  if (refusDates) return refusDates;

  const mission = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.mission.update({ where: { id }, data: voulue });
    await journaliserModification(transaction, "MISSION", id, actuelle, modifiee, contexte);

    // La fin a pu bouger : les alertes suivent. L'opération est idempotente,
    // elle ne crée pas de doublons.
    const avenants = await transaction.renouvellement.findMany({
      where: { missionId: id, archiveLe: null },
      select: { finPrevueLe: true, signeLe: true },
    });
    await synchroniserAlertesDeFin(
      transaction,
      modifiee,
      finQuiFaitFoi({ ...modifiee, renouvellements: avenants }),
      contexte,
      maintenant,
    );

    return modifiee;
  });

  signalerActivite();
  return reussite(mission);
}

/**
 * CORRIGER UNE MISSION SUR PLACE (audit « moins de clics », ligne 12,
 * décision de Louis du 10/12/2026) : UN champ non financier — démarrage
 * prévu, démarrage réel, fin prévue, lieu, télétravail. Il repasse par
 * `modifierMission` (droits, cohérence des dates, alertes de fin, journal) :
 * aucun second chemin d'écriture. Seuls les champs obligatoires du schéma
 * l'accompagnent, à leur valeur actuelle ; tout autre champ, ABSENT, garde
 * la sienne. Jamais ici : le TJM, le coût, les HNO (Founders, formulaire),
 * le statut (Démarrer, Clôturer, Annuler, avec leurs motifs), le consultant
 * (une mission naît d'un positionnement, règle 18), le porteur.
 */
export async function modifierChampMission(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Mission>> {
  const analyse = schemaChampMissionSurPlace.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const actuelle = await db.mission.findUnique({
    where: { id },
    select: { compteId: true, tjmVendu: true, demarragePrevuLe: true, statut: true },
  });
  if (!actuelle) return echecIntrouvable("Cette mission n'existe plus.");
  if (actuelle.statut === "TERMINEE" || actuelle.statut === "ANNULEE_AVANT_DEMARRAGE") {
    return echecEtat("Une mission terminée ou annulée ne se corrige plus sur place.");
  }
  const { champ, valeur } = analyse.data;
  return modifierMission(
    id,
    {
      compteId: actuelle.compteId,
      tjmVendu: String(actuelle.tjmVendu),
      demarragePrevuLe: cleJourLocal(actuelle.demarragePrevuLe),
      [champ]: valeur,
    },
    contexte,
    maintenant,
  );
}

/** « AAAA-MM-JJ » d'une date, à l'heure de Paris (pas en UTC). */
function cleJourLocal(date: Date): string {
  const deux = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}`;
}

/**
 * Le démarrage RÉEL ne se corrige que sur une mission déjà démarrée : le D+
 * lui-même passe par « Démarrer », qui vérifie pièces, RH+ et accord. Jamais
 * dans le futur — un D+ est un fait —, jamais après la fin réelle.
 */
function verifierDemarrageReel(actuelle: Mission, demarrageReelLe: Date | null, maintenant: Date) {
  const avant = actuelle.demarrageReelLe?.getTime() ?? null;
  const apres = demarrageReelLe?.getTime() ?? null;
  if (avant === apres) return null;
  if (actuelle.demarrageReelLe === null) {
    return echec("Le D+ d'une mission se fait par « Démarrer » : la date réelle se corrige ensuite.", {
      demarrageReelLe: ["Cette mission n'a pas encore démarré."],
    });
  }
  if (demarrageReelLe === null) {
    return echec("Une mission démarrée garde une date de démarrage réelle : corrigez-la, ne la videz pas.", {
      demarrageReelLe: ["La date de démarrage réelle est obligatoire une fois le D+ fait."],
    });
  }
  if (demarrageReelLe.getTime() > maintenant.getTime()) {
    return echec("Un démarrage réel a eu lieu : sa date ne peut pas être dans le futur.", {
      demarrageReelLe: ["Choisissez la date à laquelle la mission a démarré."],
    });
  }
  if (actuelle.finReelleLe && demarrageReelLe > actuelle.finReelleLe) {
    return echec("Le démarrage réel ne peut pas suivre la fin réelle de la mission.", {
      demarrageReelLe: ["Cette date suit la fin réelle."],
    });
  }
  return null;
}

/**
 * Une mission ne peut pas finir avant de commencer. Vérifié ici plutôt que
 * dans le schéma Zod : la date de fin arrive aussi par un avenant, et la règle
 * doit valoir dans les deux cas.
 */
function verifierCoherenceDesDates(dates: {
  demarragePrevuLe: Date;
  finPrevueLe: Date | null;
}) {
  if (dates.finPrevueLe && dates.finPrevueLe <= dates.demarragePrevuLe) {
    return echec("La fin prévue doit être postérieure au démarrage.", {
      finPrevueLe: ["Cette date précède le démarrage de la mission."],
    });
  }
  return null;
}

// -----------------------------------------------------------------------------
//  Le cycle de vie : naissance, D+, annulation, fin
// -----------------------------------------------------------------------------
//
//  Besoin → RT → R+ → « À démarrer » → D+ → « En cours » → « Terminée »
//                                └→ « Annulée avant démarrage »
//
//  (docs/VISION.md, section 3 bis.)
//

/**
 * Crée la mission d'un R+. APPELÉE UNIQUEMENT PAR `positionnements.ts`, dans
 * SA transaction : la mission et le passage en R+ sont écrits ensemble, ou
 * pas du tout. Une mission créée après coup, dans une seconde transaction,
 * pourrait manquer si la première échouait — on aurait un R+ sans mission,
 * donc un consultant retenu que personne ne suit.
 *
 * Tout est REPRIS, rien n'est ressaisi : client, contact, besoin, entité, TJM
 * et date de démarrage viennent du besoin et du positionnement. L'agence est
 * celle du porteur, parce que c'est elle qui facturera.
 */
export async function creerMissionDuRPlus(
  client: Prisma.TransactionClient,
  positionnement: {
    id: string;
    besoinId: string;
    candidatId: string;
    tjmVendu: number | null;
    demarragePrevuLe: Date | null;
    proprietaireId: string | null;
  },
  contexte: Contexte,
): Promise<Mission | null> {
  // Un R+ repris (retour au RT puis R+ de nouveau) ne crée pas une seconde
  // mission : `Mission.positionnementId` est unique, et on le vérifie avant
  // pour donner un comportement, pas une erreur de contrainte.
  const dejaCreee = await client.mission.findUnique({
    where: { positionnementId: positionnement.id },
    select: { id: true },
  });
  if (dejaCreee) return null;

  const besoin = await client.besoin.findUnique({
    where: { id: positionnement.besoinId },
    select: { compteId: true, contactId: true, entite: true, proprietaireId: true, dureeMois: true },
  });
  if (!besoin) return null;

  // Le porteur de la mission est celui du besoin — le commercial qui a vendu —
  // à défaut celui du positionnement. L'agence suit le porteur.
  const porteurId = besoin.proprietaireId ?? positionnement.proprietaireId ?? contexte.utilisateurId;
  const porteur = porteurId
    ? await client.utilisateur.findUnique({ where: { id: porteurId }, select: { agenceId: true } })
    : null;

  const demarrage = positionnement.demarragePrevuLe!;

  const mission = await client.mission.create({
    data: {
      candidatId: positionnement.candidatId,
      compteId: besoin.compteId,
      contactId: besoin.contactId,
      besoinId: positionnement.besoinId,
      positionnementId: positionnement.id,
      entite: besoin.entite,
      agenceId: porteur?.agenceId ?? null,
      proprietaireId: porteurId,
      tjmVendu: positionnement.tjmVendu!,
      demarragePrevuLe: demarrage,
      // La durée annoncée dans le besoin donne une première fin prévue, que
      // l'on corrigera. Sans elle, aucune alerte de fin ne se déclencherait.
      finPrevueLe: besoin.dureeMois ? ajouterMois(demarrage, besoin.dureeMois) : null,
      statut: "A_DEMARRER",
    },
  });

  await journaliserCreation(client, "MISSION", mission.id, contexte);
  return mission;
}

/** Ajoute des mois à une date, sans dépendance supplémentaire. */
function ajouterMois(date: Date, mois: number): Date {
  const resultat = new Date(date);
  resultat.setMonth(resultat.getMonth() + mois);
  return resultat;
}

/**
 * LE D+ : le consultant démarre. C'est le passage le plus lourd de
 * conséquences du CRM, parce qu'il change QUATRE fiches d'un coup :
 *
 *   - la mission passe « En cours » ;
 *   - le besoin passe en D+ (lot 10a ; « Gagné » auparavant) ;
 *   - le candidat devient CONSULTANT ;
 *   - le compte devient CLIENT.
 *
 * Les trois derniers sont CALCULÉS, JAMAIS SAISIS (glossaire de la vision) :
 * personne ne doit avoir à cocher « c'est un client maintenant ». Tout se fait
 * dans une seule transaction, et chaque fiche est journalisée séparément —
 * sans cela, on lirait trois mois plus tard un compte devenu client sans
 * savoir pourquoi.
 */
export async function demarrerMission(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Mission>> {
  // DEPUIS LE LOT 11b, LE D+ N'A QU'UN CHEMIN : le démarrage, qui vérifie
  // aussi les engagements du candidat ailleurs et l'accord éventuel. Ce nom
  // reste pour l'API et les appelants existants : un D+ « sec », les pièces
  // déjà jointes. Import paresseux : `demarrage.ts` importe ce fichier.
  const { demarrer } = await import("@/lib/services/demarrage");
  return demarrer(id, entree, {}, contexte);
}

/**
 * LE CORPS DU D+, dans la transaction de l'appelant (`demarrage.ts`). Il
 * change QUATRE fiches d'un coup :
 *
 *   - la mission passe « En cours » ;
 *   - le besoin passe en D+ (lot 10a ; « Gagné » auparavant) ;
 *   - le candidat devient CONSULTANT ;
 *   - le compte devient CLIENT.
 *
 * Les trois derniers sont CALCULÉS, JAMAIS SAISIS (glossaire de la vision) :
 * personne ne doit avoir à cocher « c'est un client maintenant ». Chaque
 * fiche est journalisée séparément — sans cela, on lirait trois mois plus
 * tard un compte devenu client sans savoir pourquoi.
 *
 * Rend l'ouverture de compte à annoncer, que l'appelant diffuse APRÈS le
 * commit : une transaction qui échouerait après l'émission aurait annoncé une
 * ouverture qui n'a pas eu lieu, et une annonce ne se rattrape pas.
 */
export async function ecrireDPlus(
  transaction: Prisma.TransactionClient,
  mission: Mission,
  demarrageReelLe: Date,
  contexte: Contexte,
  /** Celle du démarrage qui appelle : les alertes de fin se posent à la même heure. */
  maintenant = new Date(),
  /**
   * Placement éclair (19/12/2026) : une mission reprise avec un D+ PASSÉ
   * date l'ouverture du compte de ce D+, pour ne pas gonfler le mois courant.
   * Absent, l'ouverture est datée de l'instant, comme toujours.
   */
  options: { ouvertLe?: Date } = {},
): Promise<{ mission: Mission; ouvertureAAnnoncer: string | null }> {
  const modifiee = await transaction.mission.update({
    where: { id: mission.id },
    // Le porteur est FIGÉ ici (lot « Variable ») : c'est à lui que reviennent
    // les primes de ce D+, même si la mission change de mains ensuite.
    data: { statut: "EN_COURS", demarrageReelLe, porteurAuDPlusId: mission.proprietaireId },
  });
  await journaliserModification(transaction, "MISSION", mission.id, mission, modifiee, contexte);

  // Le besoin passe en D+ : son statut se recalcule, il ne se saisit pas.
  await recalculerStatutBesoin(transaction, mission.besoinId, contexte);
  await faireDuCandidatUnConsultant(transaction, mission.candidatId, demarrageReelLe, contexte);
  const ouvertureAAnnoncer = await faireDuCompteUnClient(transaction, mission.compteId, mission.id, contexte, options.ouvertLe);

  // Les trois alertes de renouvellement naissent ICI, au D+ : c'est la
  // dernière action humaine après laquelle la fin est connue. Aucune tâche
  // planifiée ne viendra les poser plus tard (règle 16).
  await synchroniserAlertesDeFin(
    transaction,
    modifiee,
    finQuiFaitFoi({ ...modifiee, renouvellements: [] }),
    contexte,
    maintenant,
  );

  return { mission: modifiee, ouvertureAAnnoncer };
}

/**
 * Après le commit du D+ : signale l'activité. L'ouverture de compte n'est
 * plus DIFFUSÉE ici (décision de Louis du 08/12/2026) : elle se célèbre au
 * premier R+ du client (`lireAnnonceRPlus`). Le D+ CONSIGNE toujours
 * l'ouverture (`faireDuCompteUnClient`) : attribution, sortie des listes et
 * prime du variable n'ont pas bougé.
 */
export function annoncerApresDPlus(): void {
  signalerActivite();
}

/**
 * LES PIÈCES DU D+, une par une (lot 10b) : ce que la checklist de « Ma
 * journée » coche, et ce que le démarrage (`demarrage.ts`) transforme en refus. Une
 * seule lecture pour les deux — une checklist qui cocherait « RH+ » quand le
 * service refuse le D+ pour RH+ manquant serait pire que pas de checklist.
 */
export type PiecesDuDPlus = {
  ordreDeMission: boolean;
  /** RH+ du consultant, ou contrat freelance signé. */
  rhPlusOuContrat: boolean;
  estFreelance: boolean;
  /** `null` si la fiche consultant manque ou est anonymisée. */
  consultantUtilisable: boolean;
};

export async function piecesDuDPlus(
  mission: Pick<Mission, "id" | "candidatId">,
): Promise<PiecesDuDPlus> {
  const [candidat, ordreDeMission, contrat] = await Promise.all([
    db.candidat.findUnique({
      where: { id: mission.candidatId },
      select: { etape: true, typeContrat: true, anonymiseLe: true },
    }),
    db.document.count({
      where: { missionId: mission.id, type: "ORDRE_MISSION", ...ACTIF, fichierEffaceLe: null, modeleVersionId: null },
    }),
    db.document.count({
      where: { candidatId: mission.candidatId, type: "CONTRAT", ...ACTIF, fichierEffaceLe: null },
    }),
  ]);
  // Le portage se contractualise comme un freelance : un contrat suffit, sans
  // RH+ (`remunerationDe`, écrit une fois dans les référentiels).
  const estFreelance = remunerationDe(candidat?.typeContrat) === "TJM";
  return {
    ordreDeMission: ordreDeMission > 0,
    rhPlusOuContrat: Boolean(candidat) && (candidat?.etape === "RH_PLUS" || (estFreelance && contrat > 0)),
    estFreelance,
    consultantUtilisable: Boolean(candidat) && !candidat?.anonymiseLe,
  };
}

/**
 * LOT 10b — L'accueil du consultant chez le client est confirmé (ou ne
 * l'est plus). Dernier point de la checklist du D+ ; il ne conditionne pas
 * le D+ lui-même. Son propre chemin, comme le taux d'occupation :
 * `modifierMission` remplace la fiche entière.
 */
export async function confirmerAccueilClient(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Mission>> {
  const analyse = schemaAccueilClient.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { confirme } = analyse.data;

  const mission = await db.mission.findUnique({ where: { id } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  // Rien à changer, rien à journaliser : un double clic ne laisse pas deux
  // lignes dans l'historique.
  if (Boolean(mission.accueilClientConfirmeLe) === confirme) return reussite(mission);

  const modifiee = await db.$transaction(async (transaction) => {
    const ecrite = await transaction.mission.update({
      where: { id },
      data: { accueilClientConfirmeLe: confirme ? new Date() : null },
    });
    await journaliserModification(transaction, "MISSION", id, mission, ecrite, contexte);
    return ecrite;
  });
  return reussite(modifiee);
}

// -----------------------------------------------------------------------------
//  Les alertes de renouvellement
// -----------------------------------------------------------------------------

/**
 * Pose (ou remet à jour) les trois tâches de renouvellement du porteur, à 90,
 * 60 et 30 jours de la fin de la mission.
 *
 * POURQUOI ICI, ET PAS DANS UNE TÂCHE PLANIFIÉE. La règle 16 l'interdit, et
 * c'est une décision du propriétaire : ni minuteur, ni tâche planifiée, ni route appelée
 * par un robot. Ces tâches naissent donc d'une ACTION HUMAINE — le D+, une
 * correction de dates, un avenant signé — et vivent ensuite comme n'importe
 * quelle tâche, dans « À faire ». L'outil calcule et pose ; il ne se réveille
 * jamais tout seul.
 *
 * IDEMPOTENTE : elle est rappelée à chaque fois que la date de fin bouge.
 * `@@unique([missionId, alerteJours])` en fait une garantie de la base, et
 * non une promesse du code — sans quoi déplacer une fin de trois semaines
 * ajouterait trois tâches de plus à chaque correction.
 *
 * LES PALIERS DÉJÀ PASSÉS NE SONT PAS CRÉÉS : une mission qui démarre à deux
 * mois de sa fin n'a pas besoin d'une alerte « à 90 jours » datée d'hier, qui
 * arriverait d'emblée en retard. Ceux qui existent déjà, en revanche, sont
 * simplement redatés : la personne les a peut-être déjà vus.
 */
async function synchroniserAlertesDeFin(
  client: Prisma.TransactionClient,
  mission: {
    id: string;
    statut: string;
    proprietaireId: string | null;
    candidatId: string;
    compteId: string;
    besoinId: string;
  },
  fin: Date | null,
  contexte: Contexte,
  maintenant: Date,
): Promise<void> {
  const existantes = await client.tache.findMany({
    where: { missionId: mission.id, alerteJours: { not: null } },
  });

  // Mission close ou sans fin connue : plus rien à relancer. Les alertes
  // ouvertes sont ARCHIVÉES, jamais supprimées (règle 8).
  if (!fin || !estActive(mission.statut)) {
    for (const tache of existantes) {
      if (tache.archiveLe || tache.statut !== "A_FAIRE") continue;
      const archivee = await client.tache.update({
        where: { id: tache.id },
        data: { archiveLe: maintenant, archiveParId: contexte.utilisateurId },
      });
      await journaliserArchivage(client, "TACHE", archivee.id, "ARCHIVAGE", contexte);
    }
    return;
  }

  const consultant = await client.candidat.findUnique({
    where: { id: mission.candidatId },
    select: { prenom: true, nom: true },
  });
  const compte = await client.compte.findUnique({
    where: { id: mission.compteId },
    select: { nom: true },
  });
  const qui = consultant ? `${consultant.prenom} ${consultant.nom}` : "ce consultant";
  const ou = compte ? compte.nom : "ce client";

  for (const palier of PALIERS_ALERTE_FIN) {
    const echeance = reculerDe(fin, palier);
    const dejaPosee = existantes.find((tache) => tache.alerteJours === palier);

    if (dejaPosee) {
      // Redatée, et seulement si elle est encore ouverte : une alerte déjà
      // traitée n'a pas à ressurgir parce qu'un avenant a bougé la fin.
      if (dejaPosee.statut !== "A_FAIRE" || dejaPosee.archiveLe) continue;
      if (dejaPosee.echeanceLe.getTime() === echeance.getTime()) continue;

      const modifiee = await client.tache.update({
        where: { id: dejaPosee.id },
        data: { echeanceLe: echeance },
      });
      await journaliserModification(client, "TACHE", dejaPosee.id, dejaPosee, modifiee, contexte);
      continue;
    }

    if (echeance < maintenant) continue;

    const creee = await client.tache.create({
      data: {
        titre: `Renouvellement de ${qui} chez ${ou} — à ${palier} jours de la fin`,
        description:
          palier === 90
            ? "Ouvrir la discussion avec le client."
            : palier === 60
              ? "Relancer : la décision se prend maintenant."
              : "Sans renouvellement, chercher la mission suivante.",
        echeanceLe: echeance,
        statut: "A_FAIRE",
        priorite: palier === 30 ? "HAUTE" : "NORMALE",
        missionId: mission.id,
        alerteJours: palier,
        compteId: mission.compteId,
        besoinId: mission.besoinId,
        candidatId: mission.candidatId,
        // Pour LE PORTEUR de la mission : c'est lui qui renégocie.
        assigneAId: mission.proprietaireId,
      },
    });
    await journaliserCreation(client, "TACHE", creee.id, contexte);
  }
}

/**
 * Le candidat devient consultant à son PREMIER D+, et le reste. La date de
 * ce premier démarrage ne se réécrit jamais : c'est son ancienneté.
 */
async function faireDuCandidatUnConsultant(
  client: Prisma.TransactionClient,
  candidatId: string,
  demarreLe: Date,
  contexte: Contexte,
): Promise<void> {
  const candidat = await client.candidat.findUnique({ where: { id: candidatId } });
  if (!candidat) return;
  if (candidat.statut === "CONSULTANT" && candidat.consultantDepuisLe) return;

  const modifie = await client.candidat.update({
    where: { id: candidatId },
    data: {
      statut: "CONSULTANT",
      consultantDepuisLe: candidat.consultantDepuisLe ?? demarreLe,
    },
  });
  await journaliserModification(client, "CANDIDAT", candidatId, candidat, modifie, contexte);
}

/**
 * LE PREMIER D+ OUVRE LE COMPTE, et c'est le passage le plus chargé de
 * conséquences du lot 9b. Quatre choses d'un coup, dans la transaction du D+ :
 *
 *   1. le compte devient CLIENT (glossaire : calculé, jamais saisi) ;
 *   2. il est ATTRIBUÉ à qui a fait ce D+ — un compte client attribué est un
 *      compte ouvert à travailler, et celui qui l'a ouvert est celui qui le
 *      connaît ;
 *   3. lui et tous ses contacts QUITTENT les listes de prospection : on ne
 *      démarche pas à froid un client. Ils ne peuvent plus y être ajoutés,
 *      ni à la main ni par import — `refusDeProspection` le dit à un seul
 *      endroit (`src/lib/prospection.ts`) ;
 *   4. l'OUVERTURE est consignée, et c'est elle qui sera annoncée.
 *
 * L'IDEMPOTENCE VIENT DE LA BASE, pas du `return` ci-dessous : `compteId` est
 * UNIQUE dans `ouvertures_de_compte`. Le garde ne protège que du travail
 * inutile ; la contrainte, elle, protège de la double annonce même si un jour
 * un autre chemin appelait cette fonction (règle 25).
 *
 * L'ATTRIBUTION NE PASSE PAS PAR `attribuerComptes` : celle-ci exige
 * `REPARTIR_SES_COMPTES` et un périmètre, ce qui est juste quand on RÉPARTIT
 * un marché, et faux ici — c'est une conséquence du D+, pas une décision de
 * répartition. Un ingénieur d'affaires qui gagne un client sans porter la
 * permission de répartir doit quand même le recevoir. Le journal, lui, dit la
 * même chose dans les deux cas.
 */
async function faireDuCompteUnClient(
  client: Prisma.TransactionClient,
  compteId: string,
  missionId: string,
  contexte: Contexte,
  ouvertLe?: Date,
): Promise<string | null> {
  const compte = await client.compte.findUnique({ where: { id: compteId } });
  if (!compte) return null;

  const dejaOuvert = await client.ouvertureDeCompte.findUnique({
    where: { compteId },
    select: { id: true },
  });
  if (dejaOuvert) return null;

  // Le propriétaire ne change QUE s'il y a quelqu'un à qui l'attribuer : un
  // D+ enregistré par l'API sans identité ne doit pas orphelin-iser le compte.
  const modifie = await client.compte.update({
    where: { id: compteId },
    data: {
      statut: "CLIENT",
      ...(contexte.utilisateurId ? { proprietaireId: contexte.utilisateurId } : {}),
    },
  });
  await journaliserModification(client, "COMPTE", compteId, compte, modifie, contexte);

  await sortirDesListesDeProspection(client, compteId, contexte);

  const ouverture = await client.ouvertureDeCompte.create({
    data: { compteId, missionId, ouvertParId: contexte.utilisateurId, ...(ouvertLe ? { ouvertLe } : {}) },
    select: { id: true },
  });
  return ouverture.id;
}

/**
 * Le compte et tous ses contacts quittent toutes les listes de prospection.
 *
 * TOUS SES CONTACTS, PÉRIMÈTRE NON COMPRIS, et c'est volontaire : la règle
 * n'est pas commerciale mais factuelle — cette entreprise est cliente, on ne
 * la démarche plus à froid. Filtrer par périmètre laisserait dans une liste
 * les interlocuteurs suivis par une autre équipe, qui recevraient la campagne
 * suivante. C'est le même raisonnement que l'opposition au démarchage
 * (règle 17) : une protection ne se cloisonne pas.
 *
 * LE RATTACHEMENT SE SUPPRIME, à la différence des données métier (règle 8) :
 * `contacts_listes` est une table de LIAISON, pas une fiche. C'est déjà ce que
 * fait `basculerContactDansListe` quand on décoche une case, et `supprimerListe`
 * quand on jette une liste entière.
 */
async function sortirDesListesDeProspection(
  client: Prisma.TransactionClient,
  compteId: string,
  contexte: Contexte,
): Promise<void> {
  const contacts = await client.contact.findMany({
    where: { compteId },
    select: { id: true },
  });
  if (contacts.length === 0) return;

  await client.contactDansListe.deleteMany({
    where: { contactId: { in: contacts.map((contact) => contact.id) } },
  });

  // Rien à journaliser : l'appartenance à une liste n'est pas un champ suivi
  // (ce n'est pas une donnée de la fiche contact), et le compte devenu client
  // l'est, lui, dans la même transaction — c'est lui qui explique la sortie.
  void contexte;
}

/**
 * Le consultant ne démarrera pas : désistement, projet gelé, budget coupé.
 *
 * LE BESOIN EST ROUVERT, et c'est le point important : sans cela, un besoin
 * sur lequel un R+ a été annulé disparaîtrait du pipeline alors que le client
 * cherche toujours quelqu'un. Le positionnement, lui, reste en R+ : il a eu
 * lieu, et les entonnoirs comptent le R+ à sa date.
 */
/**
 * LE GESTE NE CORRESPOND PLUS AU STATUT (lot « Blocages d'administration ») :
 * on voulait annuler une mission qui a démarré entre-temps, ou terminer une
 * mission qui n'a jamais démarré. Le refus mène au BON geste — l'écran de la
 * mission ouvre alors le formulaire qui convient. Une mission close n'a plus
 * de geste : c'est un refus, sans action.
 */
async function refusDuCycle(
  mission: Mission,
  voulu: "annuler" | "terminer",
  contexte: Contexte,
): Promise<EchecService> {
  if (voulu === "annuler" && mission.statut === "EN_COURS") {
    return avecManques(
      echec("Cette mission a démarré : on ne l'annule plus, on la termine (avec un motif de fin)."),
      await resoudreManques([manque("MISSION_A_TERMINER", "la mission a démarré : elle se termine, avec un motif de fin", { ficheId: mission.id })], contexte),
    );
  }
  if (voulu === "terminer" && mission.statut === "A_DEMARRER") {
    return avecManques(
      echec("Cette mission n'a jamais démarré : annulez-la plutôt (avec un motif d'annulation)."),
      await resoudreManques([manque("MISSION_A_ANNULER", "la mission n'a jamais démarré : elle s'annule, avec un motif", { ficheId: mission.id })], contexte),
    );
  }
  const message = `Cette mission est déjà « ${libelleStatutMission(mission.statut)} ».`;
  return avecManques(echec(message), await resoudreManques([manque("MISSION_CLOSE", message, { ficheId: mission.id })], contexte));
}

export async function annulerMission(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Mission>> {
  const analyse = schemaAnnulationMission.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  if (mission.statut !== "A_DEMARRER") return refusDuCycle(mission, "annuler", contexte);

  const annulee = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.mission.update({
      where: { id },
      data: {
        statut: "ANNULEE_AVANT_DEMARRAGE",
        // Lot I6 : le délai de conservation d'un contact client repart d'ici.
        annuleeLe: maintenant,
        motifAnnulation: analyse.data.motifAnnulation,
        commentaireFin: analyse.data.commentaireFin,
      },
    });
    await journaliserModification(transaction, "MISSION", id, mission, modifiee, contexte);

    // LE BESOIN EST ROUVERT : sans ce R+, il redescend à l'étape que ses
    // autres positionnements lui donnent — « Shooté » au moins, puisque des
    // CV sont partis. L'effacer fausserait l'entonnoir comme le délai de
    // staffing.
    await recalculerStatutBesoin(transaction, mission.besoinId, contexte);
    // Plus rien à renouveler : les alertes ouvertes sont archivées.
    await synchroniserAlertesDeFin(transaction, modifiee, null, contexte, new Date());
    return modifiee;
  });

  signalerActivite();
  return reussite(annulee);
}

/**
 * Le taux d'occupation d'une mission à temps partiel (correction du lot 10a).
 *
 * UN CHEMIN À PART, et non un champ de plus dans `modifierMission` : ce
 * dernier remplace la fiche entière, et l'écran de la mission n'a pas de
 * formulaire complet. Il ne touche qu'à ce taux : il pèse dans les ETP en
 * mission, donc dans les objectifs de croissance.
 */
export async function changerTauxOccupation(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Mission>> {
  const analyse = schemaTauxOccupation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  const modifiee = await db.$transaction(async (transaction) => {
    const ecrite = await transaction.mission.update({
      where: { id },
      data: { tauxOccupation: analyse.data.tauxOccupation },
    });
    await journaliserModification(transaction, "MISSION", id, mission, ecrite, contexte);
    return ecrite;
  });
  signalerActivite();
  return reussite(modifiee);
}

/** « 2026-03 : facturé 400 € · payé 250 € · « astreinte du 14 » » : la trace lisible, pour le journal. */
function resumeHno(ligne: { mois: string; factureEnPlusCentimes: number; payeEnPlusCentimes: number; commentaire: string | null } | null): string {
  if (!ligne) return "aucune";
  const euros = (centimes: number) => `${(centimes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €`;
  const morceaux = [`facturé ${euros(ligne.factureEnPlusCentimes)}`, `payé ${euros(ligne.payeEnPlusCentimes)}`];
  if (ligne.commentaire) morceaux.push(`« ${ligne.commentaire} »`);
  return `${ligne.mois} : ${morceaux.join(" · ")}`;
}

/**
 * LOT A — LES HNO D'UN MOIS (décision de Louis du 08/12/2026) : ce qui est
 * facturé en plus au client et payé en plus à l'intervenant ce mois-là, sans
 * détail par type. Une ligne par mission et par mois, que l'on CORRIGE ;
 * remettre les deux montants à zéro la neutralise, rien ne se supprime
 * (règle 8). Ces montants s'ajoutent au CA, au coût et à la marge ESTIMÉS.
 *
 * Qui peut : le droit de modifier la mission ET d'en voir la finance
 * (`financeDeMissionVisible` : les Founders, 08/12/2026) — saisir un montant
 * qu'on ne peut pas relire n'aurait pas de sens. Journalisé sur la mission, champ `hnoDuMois`.
 */
export async function enregistrerHnoDuMois(
  missionId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaHnoDuMois.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id: missionId } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;
  if (!financeDeMissionVisible(contexte, await perimetreDe(contexte), mission)) {
    return echecDroit("Les HNO sont la finance de la mission : elles sont réservées aux Founders.");
  }
  const { mois, factureEnPlus, payeEnPlus, commentaire } = analyse.data;
  const debut = mission.demarrageReelLe ?? mission.demarragePrevuLe;
  if (debut && mois < moisDe(debut)) {
    return echec("La mission n'avait pas commencé ce mois-là.", { mois: ["La mission n'avait pas commencé ce mois-là."] });
  }

  const avant = await db.hnoMensuel.findUnique({ where: { missionId_mois: { missionId, mois } } });
  const donnees = { factureEnPlusCentimes: factureEnPlus, payeEnPlusCentimes: payeEnPlus, commentaire };
  const ecrite = await db.$transaction(async (transaction) => {
    const ligne = await transaction.hnoMensuel.upsert({
      where: { missionId_mois: { missionId, mois } },
      create: { missionId, mois, ...donnees, saisiParId: contexte.utilisateurId },
      update: { ...donnees, saisiParId: contexte.utilisateurId },
    });
    await journaliserModification(
      transaction,
      "MISSION",
      missionId,
      { ...mission, hnoDuMois: resumeHno(avant ? avant : null) },
      { ...mission, hnoDuMois: resumeHno(ligne) },
      contexte,
    );
    return ligne;
  });
  signalerActivite();
  return reussite({ id: ecrite.id });
}

/**
 * La mission s'arrête : fin de projet, non-renouvellement, départ du
 * consultant. Le motif est exigé — c'est lui qui alimentera l'analyse des
 * fins de mission, et il ne se retrouve jamais après coup.
 *
 * Le consultant redevient disponible : son INTERCONTRAT commence ici, et se
 * calcule à la lecture (aucune écriture automatique, règle 16).
 */
export async function terminerMission(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Mission>> {
  const analyse = schemaFinMission.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  if (mission.statut !== "EN_COURS") return refusDuCycle(mission, "terminer", contexte);

  if (mission.demarrageReelLe && analyse.data.finReelleLe <= mission.demarrageReelLe) {
    return echec("La fin ne peut pas précéder le démarrage réel.", {
      finReelleLe: ["Cette date précède le démarrage du consultant."],
    });
  }

  const terminee = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.mission.update({
      where: { id },
      data: {
        statut: "TERMINEE",
        finReelleLe: analyse.data.finReelleLe,
        motifFin: analyse.data.motifFin,
        commentaireFin: analyse.data.commentaireFin,
      },
    });
    await journaliserModification(transaction, "MISSION", id, mission, modifiee, contexte);
    // La mission est close : les alertes de renouvellement n'ont plus d'objet.
    await synchroniserAlertesDeFin(transaction, modifiee, null, contexte, new Date());
    return modifiee;
  });

  signalerActivite();
  return reussite(terminee);
}

// -----------------------------------------------------------------------------
//  Renouvellements (les avenants)
// -----------------------------------------------------------------------------

/**
 * Ajoute un avenant. Il ne modifie PAS la mission : il s'empile.
 *
 * POURQUOI NE PAS ÉCRASER `finPrevueLe` : l'historique des prolongations est
 * une information en soi (« prolongée trois fois, six mois à chaque fois » dit
 * la solidité d'un placement), et une date écrasée l'efface. C'est
 * `finQuiFaitFoi()` qui, à la lecture, retient la date la plus lointaine parmi
 * les avenants SIGNÉS.
 */
/**
 * Redate les alertes de fin d'une mission d'après ses avenants ACTIFS.
 *
 * POURQUOI AILLEURS QU'À LA CRÉATION D'UN AVENANT : signer un avenant oublié,
 * corriger sa date ou l'archiver déplace la fin qui fait foi tout autant qu'en
 * ajouter un. Sans ce recalcul, les trois alertes (90 / 60 / 30) réclament une
 * négociation déjà conclue, ou se taisent sur une échéance revenue en arrière.
 * L'opération est idempotente (règle 20) : la rejouer ne crée pas de doublon.
 */
async function redaterLesAlertesDeFin(
  client: Prisma.TransactionClient,
  missionId: string,
  contexte: Contexte,
): Promise<void> {
  const mission = await client.mission.findUnique({ where: { id: missionId } });
  if (!mission) return;

  const avenants = await client.renouvellement.findMany({
    where: { missionId, archiveLe: null },
    select: { finPrevueLe: true, signeLe: true },
  });

  await synchroniserAlertesDeFin(
    client,
    mission,
    finQuiFaitFoi({ ...mission, renouvellements: avenants }),
    contexte,
    new Date(),
  );
}

export async function ajouterRenouvellement(
  missionId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Renouvellement>> {
  const analyse = schemaRenouvellement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id: missionId } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  // On ne prolonge pas une mission qui n'a pas commencé, ni une mission finie :
  // dans le premier cas il faut corriger les dates, dans le second en ouvrir
  // une nouvelle.
  if (mission.statut !== "EN_COURS") {
    return echec(
      "Un renouvellement ne se signe que sur une mission en cours. Pour une mission à démarrer, corrigez ses dates ; pour une mission terminée, repartez d'un besoin.",
    );
  }

  if (analyse.data.prendEffetLe < mission.demarragePrevuLe) {
    return echec("Un avenant ne peut pas prendre effet avant le démarrage de la mission.", {
      prendEffetLe: ["Cette date précède le démarrage de la mission."],
    });
  }

  const financeVisible = financeDeMissionVisible(contexte, await perimetreDe(contexte), mission);
  const renouvellement = await db.$transaction(async (transaction) => {
    const cree = await transaction.renouvellement.create({
      // Le coût d'un avenant est de la finance : aux Founders (08/12/2026).
      data: { ...analyse.data, coutJournalier: financeVisible ? analyse.data.coutJournalier : null, missionId },
    });
    await journaliserCreation(transaction, "RENOUVELLEMENT", cree.id, contexte);

    // Un avenant SIGNÉ repousse l'échéance : les alertes se redatent sur la
    // nouvelle fin. Un avenant non signé ne change rien, et c'est voulu — on
    // ne fait pas taire une alerte sur une promesse.
    await redaterLesAlertesDeFin(transaction, missionId, contexte);

    return cree;
  });

  return reussite(renouvellement);
}

/** Corrige un avenant : date de signature oubliée, tarif renégocié. */
export async function modifierRenouvellement(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Renouvellement>> {
  const analyse = schemaRenouvellement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.renouvellement.findUnique({
    where: { id },
    include: {
      mission: { select: { proprietaireId: true, archiveLe: true, demarragePrevuLe: true, entite: true, compteId: true } },
    },
  });
  if (!actuel) return echecIntrouvable("Ce renouvellement n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce renouvellement est archivé");
  if (actuel.mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  // C'est le porteur de la MISSION qui décide d'un avenant : un renouvellement
  // n'a pas de propriétaire propre.
  const { mission, ...fiche } = actuel;
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", {
    proprietaireId: mission.proprietaireId,
  });
  if (refusDroit) return refusDroit;

  // Même garde qu'à la création : corriger un avenant ne doit pas permettre ce
  // que saisir un avenant interdit.
  if (analyse.data.prendEffetLe < mission.demarragePrevuLe) {
    return echec("Un avenant ne peut pas prendre effet avant le démarrage de la mission.", {
      prendEffetLe: ["Cette date précède le démarrage de la mission."],
    });
  }

  const renouvellement = await db.$transaction(async (transaction) => {
    const modifie = await transaction.renouvellement.update({
      where: { id },
      // ON N'EFFACE PAS CE QU'ON NE VOIT PAS (règle 55) : sans la finance de
      // la mission (Founders, 08/12/2026), le coût de l'avenant garde sa
      // valeur — le formulaire ne le montre pas, il arriverait vide.
      data: financeDeMissionVisible(contexte, await perimetreDe(contexte), mission)
        ? analyse.data
        : { ...analyse.data, coutJournalier: fiche.coutJournalier },
    });
    await journaliserModification(transaction, "RENOUVELLEMENT", id, fiche, modifie, contexte);

    // Le cas qui justifie cette fonction : l'avenant signé après coup. Sans ce
    // recalcul, la fiche afficherait la nouvelle échéance pendant que les
    // tâches continueraient d'annoncer l'ancienne.
    await redaterLesAlertesDeFin(transaction, fiche.missionId, contexte);

    return modifie;
  });

  return reussite(renouvellement);
}

// -----------------------------------------------------------------------------
//  Archivage
// -----------------------------------------------------------------------------

function accesMission(id: string) {
  return {
    lire: () => db.mission.findUnique({ where: { id } }),
    ecrire: (
      client: Prisma.TransactionClient,
      data: { archiveLe: Date | null; archiveParId: string | null },
    ) => client.mission.update({ where: { id }, data }),
  };
}

export async function archiverMission(id: string, contexte: Contexte) {
  return changerArchivage("archiver", "MISSION", accesMission(id), contexte, "Cette mission n'existe plus.");
}

export async function restaurerMission(id: string, contexte: Contexte) {
  return changerArchivage("restaurer", "MISSION", accesMission(id), contexte, "Cette mission n'existe plus.");
}

/** Un avenant suit les droits de sa mission : on relit celle-ci pour le porteur. */
function accesRenouvellement(id: string, contexte: Contexte) {
  return {
    lire: async () => {
      const renouvellement = await db.renouvellement.findUnique({
        where: { id },
        include: { mission: { select: { proprietaireId: true } } },
      });
      if (!renouvellement) return null;
      const { mission, ...fiche } = renouvellement;
      return { ...fiche, proprietaireId: mission.proprietaireId };
    },
    ecrire: async (
      client: Prisma.TransactionClient,
      data: { archiveLe: Date | null; archiveParId: string | null },
    ) => {
      const ecrit = await client.renouvellement.update({
        where: { id },
        data,
        include: { mission: { select: { proprietaireId: true } } },
      });
      const { mission, ...fiche } = ecrit;
      return { ...fiche, proprietaireId: mission.proprietaireId };
    },
    // Archiver un avenant signé ramène la fin de mission en arrière, et le
    // restaurer la repousse : dans les deux sens, les alertes suivent.
    apres: (client: Prisma.TransactionClient, fiche: { missionId: string }) =>
      redaterLesAlertesDeFin(client, fiche.missionId, contexte),
  };
}

export async function archiverRenouvellement(id: string, contexte: Contexte) {
  return changerArchivage(
    "archiver",
    "RENOUVELLEMENT",
    accesRenouvellement(id, contexte),
    contexte,
    "Ce renouvellement n'existe plus.",
  );
}

export async function restaurerRenouvellement(id: string, contexte: Contexte) {
  return changerArchivage(
    "restaurer",
    "RENOUVELLEMENT",
    accesRenouvellement(id, contexte),
    contexte,
    "Ce renouvellement n'existe plus.",
  );
}
