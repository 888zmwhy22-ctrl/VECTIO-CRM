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
 *  (`peutVoirSalaire`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import {
  calculerMarge,
  finQuiFaitFoi,
  libelleStatutMission,
  STATUTS_MISSION_ACTIFS,
} from "@/lib/missions";
import { filtrePerimetre, type Perimetre } from "@/lib/perimetre";
import { STATUTS_BESOIN_ACTIFS, type VueArchives } from "@/lib/referentiels";
import { contientTexte } from "@/lib/utils";
import {
  schemaAnnulationMission,
  schemaDemarrageMission,
  schemaFinMission,
  schemaMission,
  schemaRenouvellement,
} from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  echecFicheArchivee,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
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
    ...filtrePerimetre(perimetre),
  };

  if (filtres.recherche) {
    clause.OR = [
      { candidat: { is: { nom: contientTexte(filtres.recherche) } } },
      { candidat: { is: { prenom: contientTexte(filtres.recherche) } } },
      { compte: { is: { nom: contientTexte(filtres.recherche) } } },
      { besoin: { is: { titre: contientTexte(filtres.recherche) } } },
    ];
  }
  if (filtres.statut) clause.statut = filtres.statut;
  if (filtres.activesSeulement) clause.statut = { in: [...STATUTS_MISSION_ACTIFS] };
  if (filtres.proprietaireId) clause.proprietaireId = filtres.proprietaireId;
  if (filtres.agenceId) clause.agenceId = filtres.agenceId;
  if (filtres.candidatId) clause.candidatId = filtres.candidatId;

  return clause;
}

/** Ce qu'une liste de missions affiche, consultant et client compris. */
const CHAMPS_LISTE = {
  candidat: { select: { id: true, prenom: true, nom: true, titre: true } },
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
  return missions.map((mission) => ({
    ...mission,
    marge: calculerMarge(mission),
    finQuiFaitFoi: finQuiFaitFoi(mission),
  }));
}

export type MissionListee = Awaited<ReturnType<typeof listerMissions>>[number];

/** Résumé d'une mission, pour un titre de page ou un fil d'Ariane. */
export async function lireMission(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; statut: string; archiveLe: Date | null; intitule: string }>> {
  const mission = await db.mission.findUnique({
    where: { id },
    select: {
      id: true,
      statut: true,
      archiveLe: true,
      proprietaireId: true,
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
    },
  });
  if (!mission) return echec("Cette mission n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return refus;

  return reussite({
    id: mission.id,
    statut: mission.statut,
    archiveLe: mission.archiveLe,
    intitule: `${mission.candidat.prenom} ${mission.candidat.nom} chez ${mission.compte.nom}`,
  });
}

/** La fiche complète d'une mission : conditions, avenants, ordre de mission. */
export async function lireFicheMission(id: string, contexte: Contexte) {
  const mission = await db.mission.findUnique({
    where: { id },
    include: {
      ...CHAMPS_LISTE,
      archivePar: { select: { prenom: true, nom: true } },
      contact: { select: { id: true, prenom: true, nom: true, intitulePoste: true } },
      positionnement: { select: { id: true, etape: true, rPlusLe: true } },
      renouvellements: {
        where: ACTIF,
        orderBy: { prendEffetLe: "asc" },
        include: { archivePar: { select: { prenom: true, nom: true } } },
      },
      documents: {
        where: { ...ACTIF, fichierEffaceLe: null },
        orderBy: { creeLe: "desc" },
        select: { id: true, type: true, nomFichier: true, creeLe: true },
      },
    },
  });
  if (!mission) return echec("Cette mission n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return refus;

  return reussite({
    ...mission,
    marge: calculerMarge(mission),
    finQuiFaitFoi: finQuiFaitFoi(mission),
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
 * Corrige une mission : client, contact, agence, porteur, tarifs, dates.
 *
 * Le consultant, le besoin d'origine et le positionnement n'y sont PAS : ce
 * sont eux qui font la mission. Se tromper de consultant, ce n'est pas une
 * faute de frappe, c'est une autre mission — on annule celle-ci et on repart
 * du besoin.
 */
export async function modifierMission(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Mission>> {
  const analyse = schemaMission.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuelle = await db.mission.findUnique({ where: { id } });
  if (!actuelle) return echec("Cette mission n'existe plus.");
  if (actuelle.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", actuelle);
  if (refusDroit) return refusDroit;

  const refusArchives = await verifierReferencesActives(
    { compteId: analyse.data.compteId, contactId: analyse.data.contactId },
    { compteId: actuelle.compteId, contactId: actuelle.contactId },
  );
  if (refusArchives) return refusArchives;

  const refusDates = verifierCoherenceDesDates({
    demarragePrevuLe: analyse.data.demarragePrevuLe,
    finPrevueLe: analyse.data.finPrevueLe,
  });
  if (refusDates) return refusDates;

  const mission = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.mission.update({
      where: { id },
      data: {
        ...analyse.data,
        // Sans entité précisée, la mission garde la sienne : un changement
        // d'entité porteuse change qui facture, il doit rester explicite.
        entite: analyse.data.entite ?? actuelle.entite,
      },
    });
    await journaliserModification(transaction, "MISSION", id, actuelle, modifiee, contexte);
    return modifiee;
  });

  return reussite(mission);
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
 *   - le besoin passe « Gagné » ;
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
  const analyse = schemaDemarrageMission.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id } });
  if (!mission) return echec("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  if (mission.statut !== "A_DEMARRER") {
    return echec(
      `Seule une mission « À démarrer » peut faire l'objet d'un D+ ; celle-ci est « ${libelleStatutMission(mission.statut)} ».`,
    );
  }

  const manques = await manquesPourLeDPlus(mission);
  if (manques.length > 0) {
    // Comme pour les passages d'étape du recrutement : on énumère TOUT ce qui
    // manque, pas seulement le premier manque trouvé. « Passage refusé »
    // oblige à chercher ; « il manque l'ordre de mission et le contrat » se
    // règle en deux minutes.
    return echec(`Pour le D+, il manque : ${manques.join(" ; ")}.`);
  }

  const demarree = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.mission.update({
      where: { id },
      data: { statut: "EN_COURS", demarrageReelLe: analyse.data.demarrageReelLe },
    });
    await journaliserModification(transaction, "MISSION", id, mission, modifiee, contexte);

    await gagnerLeBesoin(transaction, mission.besoinId, contexte);
    await faireDuCandidatUnConsultant(
      transaction,
      mission.candidatId,
      analyse.data.demarrageReelLe,
      contexte,
    );
    await faireDuCompteUnClient(transaction, mission.compteId, contexte);

    return modifiee;
  });

  return reussite(demarree);
}

/**
 * Ce qui manque pour le D+ (section 3 bis) : la date arrive avec la demande,
 * le reste se lit en base.
 *
 * LA RÈGLE DE JONCTION : pas de D+ sans RH+. Un freelance, lui, n'a pas de
 * parcours RH interne : son contrat signé en pièce jointe en tient lieu.
 */
async function manquesPourLeDPlus(mission: Mission): Promise<string[]> {
  const [candidat, ordreDeMission, contrat] = await Promise.all([
    db.candidat.findUnique({
      where: { id: mission.candidatId },
      select: { etape: true, typeContrat: true, anonymiseLe: true },
    }),
    db.document.count({
      where: { missionId: mission.id, type: "ORDRE_MISSION", ...ACTIF, fichierEffaceLe: null },
    }),
    db.document.count({
      where: { candidatId: mission.candidatId, type: "CONTRAT", ...ACTIF, fichierEffaceLe: null },
    }),
  ]);

  const manques: string[] = [];

  if (ordreDeMission === 0) manques.push("l'ordre de mission en pièce jointe");

  if (!candidat) {
    manques.push("un consultant (sa fiche a disparu)");
    return manques;
  }
  if (candidat.anonymiseLe) {
    manques.push("un consultant non anonymisé");
    return manques;
  }

  const estFreelance = candidat.typeContrat === "FREELANCE";
  if (candidat.etape !== "RH_PLUS" && !(estFreelance && contrat > 0)) {
    manques.push(
      estFreelance
        ? "le contrat freelance signé en pièce jointe (ou le passage en RH+)"
        : "le passage du candidat en RH+ (pas de D+ sans RH+)",
    );
  }

  return manques;
}

/**
 * Ce qu'il manque pour le D+, SANS RIEN ÉCRIRE. Sert à l'écran, qui annonce
 * sur la fiche ce qu'il reste à faire — comme `verifierPassage` le fait pour
 * le recrutement. Le bouton reste cliquable : c'est le refus du service qui
 * NOMME ce qui manque, ce qu'un bouton grisé ne fait pas.
 */
export async function verifierDPlus(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<string[]>> {
  const mission = await db.mission.findUnique({ where: { id } });
  if (!mission) return echec("Cette mission n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return refus;

  if (mission.statut !== "A_DEMARRER") return reussite([]);
  return reussite(await manquesPourLeDPlus(mission));
}

/** Le besoin est gagné. Son statut est calculé, jamais saisi. */
async function gagnerLeBesoin(
  client: Prisma.TransactionClient,
  besoinId: string,
  contexte: Contexte,
): Promise<void> {
  const besoin = await client.besoin.findUnique({ where: { id: besoinId } });
  if (!besoin || besoin.statut === "GAGNE") return;

  const modifie = await client.besoin.update({
    where: { id: besoinId },
    data: { statut: "GAGNE" },
  });
  // Ce changement n'a été saisi par personne : il doit d'autant plus figurer
  // au journal, sinon nul ne comprendrait d'où il vient.
  await journaliserModification(client, "BESOIN", besoinId, besoin, modifie, contexte);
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

/** Le compte devient client à son premier D+, et le reste (glossaire). */
async function faireDuCompteUnClient(
  client: Prisma.TransactionClient,
  compteId: string,
  contexte: Contexte,
): Promise<void> {
  const compte = await client.compte.findUnique({ where: { id: compteId } });
  if (!compte || compte.statut === "CLIENT") return;

  const modifie = await client.compte.update({ where: { id: compteId }, data: { statut: "CLIENT" } });
  await journaliserModification(client, "COMPTE", compteId, compte, modifie, contexte);
}

/**
 * Le consultant ne démarrera pas : désistement, projet gelé, budget coupé.
 *
 * LE BESOIN EST ROUVERT, et c'est le point important : sans cela, un besoin
 * sur lequel un R+ a été annulé disparaîtrait du pipeline alors que le client
 * cherche toujours quelqu'un. Le positionnement, lui, reste en R+ : il a eu
 * lieu, et les entonnoirs comptent le R+ à sa date.
 */
export async function annulerMission(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Mission>> {
  const analyse = schemaAnnulationMission.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id } });
  if (!mission) return echec("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  if (mission.statut !== "A_DEMARRER") {
    return echec(
      mission.statut === "EN_COURS"
        ? "Cette mission a démarré : on ne l'annule plus, on la termine (avec un motif de fin)."
        : `Cette mission est déjà « ${libelleStatutMission(mission.statut)} ».`,
    );
  }

  const annulee = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.mission.update({
      where: { id },
      data: {
        statut: "ANNULEE_AVANT_DEMARRAGE",
        motifAnnulation: analyse.data.motifAnnulation,
        commentaireFin: analyse.data.commentaireFin,
      },
    });
    await journaliserModification(transaction, "MISSION", id, mission, modifiee, contexte);

    await rouvrirLeBesoin(transaction, mission.besoinId, contexte);
    return modifiee;
  });

  return reussite(annulee);
}

/**
 * Remet un besoin dans le pipeline. Il repart en « Proposition envoyée » et
 * non en « Ouvert » : des profils ONT été présentés, et l'effacer fausserait
 * autant l'entonnoir que le délai moyen de staffing.
 */
async function rouvrirLeBesoin(
  client: Prisma.TransactionClient,
  besoinId: string,
  contexte: Contexte,
): Promise<void> {
  const besoin = await client.besoin.findUnique({ where: { id: besoinId } });
  if (!besoin) return;
  if (STATUTS_BESOIN_ACTIFS.includes(besoin.statut)) return;

  const modifie = await client.besoin.update({
    where: { id: besoinId },
    data: { statut: "PROPOSITION", motifPerte: null },
  });
  await journaliserModification(client, "BESOIN", besoinId, besoin, modifie, contexte);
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
  if (!mission) return echec("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  if (mission.statut !== "EN_COURS") {
    return echec(
      mission.statut === "A_DEMARRER"
        ? "Cette mission n'a jamais démarré : annulez-la plutôt (avec un motif d'annulation)."
        : `Cette mission est déjà « ${libelleStatutMission(mission.statut)} ».`,
    );
  }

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
    return modifiee;
  });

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
export async function ajouterRenouvellement(
  missionId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Renouvellement>> {
  const analyse = schemaRenouvellement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id: missionId } });
  if (!mission) return echec("Cette mission n'existe plus.");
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

  const renouvellement = await db.$transaction(async (transaction) => {
    const cree = await transaction.renouvellement.create({
      data: { ...analyse.data, missionId },
    });
    await journaliserCreation(transaction, "RENOUVELLEMENT", cree.id, contexte);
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
    include: { mission: { select: { proprietaireId: true, archiveLe: true } } },
  });
  if (!actuel) return echec("Ce renouvellement n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce renouvellement est archivé");
  if (actuel.mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  // C'est le porteur de la MISSION qui décide d'un avenant : un renouvellement
  // n'a pas de propriétaire propre.
  const { mission, ...fiche } = actuel;
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", {
    proprietaireId: mission.proprietaireId,
  });
  if (refusDroit) return refusDroit;

  const renouvellement = await db.$transaction(async (transaction) => {
    const modifie = await transaction.renouvellement.update({
      where: { id },
      data: analyse.data,
    });
    await journaliserModification(transaction, "RENOUVELLEMENT", id, fiche, modifie, contexte);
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
function accesRenouvellement(id: string) {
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
  };
}

export async function archiverRenouvellement(id: string, contexte: Contexte) {
  return changerArchivage(
    "archiver",
    "RENOUVELLEMENT",
    accesRenouvellement(id),
    contexte,
    "Ce renouvellement n'existe plus.",
  );
}

export async function restaurerRenouvellement(id: string, contexte: Contexte) {
  return changerArchivage(
    "restaurer",
    "RENOUVELLEMENT",
    accesRenouvellement(id),
    contexte,
    "Ce renouvellement n'existe plus.",
  );
}
