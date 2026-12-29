/**
 * =============================================================================
 *  Service — Positionnements (besoin ↔ candidat)
 * =============================================================================
 *  La partie « Business » du processus (docs/VISION.md, section 3 bis) :
 *
 *    CV envoyé (lot 10a) — le CV part chez le client : le besoin est
 *          « shooté ». On peut aussi créer directement au RT.
 *    RT  — un candidat est présenté au client sur un besoin.
 *    R+  — le client retient le candidat.
 *    Refus — le client l'écarte, avec un motif.
 *
 *  RÈGLES DE PASSAGE, appliquées ici pour tous les canaux :
 *    - CV envoyé ou RT : besoin actif, et candidat dont la fiche est validée
 *      (CV joint) ;
 *    - R+ : TJM vendu et date de démarrage prévue — ce qu'il faudra au lot 5
 *      pour créer la mission ;
 *    - Refus : un motif.
 *  Un candidat n'est présenté qu'une fois sur un même besoin.
 *
 *  Droits : un positionnement appartient à qui le suit ET au responsable du
 *  besoin — le recruteur présente, le commercial obtient la réponse du client.
 *
 *  LECTURE CLOISONNÉE depuis le lot 5 (règle 17) : un positionnement n'est
 *  visible que dans le périmètre de qui le demande, par l'un OU l'autre de ses
 *  deux porteurs. Les pages ne lisent donc plus `db.positionnement`
 *  elles-mêmes — `tests/architecture.test.ts` le vérifie.
 * =============================================================================
 */

import { CHAMPS_DISPONIBILITE, disponibiliteDe } from "@/lib/disponibilite";
import {
  chiffresDeMissionVisibles,
  remunerationRecrutementVisible,
  visibiliteFinanciereDe,
} from "@/lib/services/visibilite";
import { signalerActivite } from "@/lib/signaux-activite";
import { db } from "@/lib/db";
import { STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { diffuserAnnonce } from "@/lib/annonces";
import { exigerAccesAuCompte } from "@/lib/services/societes";
import { ACTIF } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import {
  filtreBesoins,
  filtrePerimetrePositionnement,
  societeVisible,
  type Perimetre,
} from "@/lib/perimetre";
import { STATUTS_BESOIN_ACTIFS, SENIORITES, lireReferentiel } from "@/lib/referentiels";
import { contientTexte, formaterDate, formaterNombre, normaliser } from "@/lib/utils";
import {
  schemaEtapePositionnement,
  schemaModificationPositionnement,
  schemaPositionnement,
} from "@/lib/validations";
import {
  avecManques,
  echec,
  echecIntrouvable,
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
import { exigerDroit } from "@/lib/services/droits";
import { manque, messageManques } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import { SELECTION_TARIF_BESOIN, tarifDuBesoin } from "@/lib/business";
import { creerMissionDuRPlus } from "@/lib/services/missions";
import { listerConsultants } from "@/lib/services/consultants";
import { fonctionActive } from "@/lib/interrupteurs";
import { addDays } from "date-fns";
import { motsTrouves, type TextesLus } from "@/lib/recherche-profils";
import { recalculerStatutBesoin } from "@/lib/services/besoins";
import {
  exigerDroitSurFiche,
  exigerLectureDansPerimetre,
  perimetreDe,
} from "@/lib/services/perimetre";
import {
  journaliserCreation,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";
import type { Positionnement, Prisma } from "@/generated/prisma/client";

/** Positionnement relu avec le responsable de son besoin, pour les droits. */
async function lirePositionnement(id: string) {
  const positionnement = await db.positionnement.findUnique({
    where: { id },
    include: { besoin: { select: { proprietaireId: true } } },
  });
  if (!positionnement) return null;

  const { besoin, ...fiche } = positionnement;
  return { ...fiche, responsableBesoinId: besoin.proprietaireId };
}

/**
 * LES VALEURS PAR DÉFAUT DU R+ (lot S3) : le tarif du besoin
 * (`tarifDuBesoin`, règle 21) et la disponibilité du candidat — aujourd'hui
 * s'il est déjà disponible.
 */
async function defautsDuRPlus(
  positionnement: { besoinId: string; candidatId: string },
  maintenant: Date,
): Promise<{ tjmVendu: number | null; demarragePrevuLe: Date }> {
  const [besoin, candidat] = await Promise.all([
    db.besoin.findUnique({ where: { id: positionnement.besoinId }, select: SELECTION_TARIF_BESOIN }),
    db.candidat.findUnique({ where: { id: positionnement.candidatId }, select: CHAMPS_DISPONIBILITE }),
  ]);
  const aujourdhui = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  // La date précise, sinon la date indicative d'un délai (29/12/2026).
  const disponible = candidat ? disponibiliteDe(candidat).date : null;
  return {
    tjmVendu: besoin
      ? tarifDuBesoin({ ...besoin, tjmVendus: besoin.positionnements.map((ligne) => ligne.tjmVendu) })
      : null,
    demarragePrevuLe: disponible && disponible > aujourdhui ? disponible : aujourdhui,
  };
}

// -----------------------------------------------------------------------------
//  Lectures cloisonnées
// -----------------------------------------------------------------------------

export type FiltresPositionnements = {
  portee: Portee;
  /** Étape affichée ; par défaut le RT, celui qui attend une réponse. */
  etape?: string | null;
  /**
   * `false` restreint aux positionnements de la personne elle-même ; `true`
   * montre tout son périmètre. Dans les deux cas, le périmètre borne la vue :
   * « toute l'équipe » n'a jamais voulu dire « tout le groupe ».
   */
  toutLePerimetre?: boolean;
};

/**
 * Les positionnements visibles, par étape.
 *
 * DEUX PORTEURS, DONC DEUX CHEMINS D'ACCÈS : celui qui suit le positionnement,
 * et le responsable du besoin. `filtrePerimetrePositionnement` couvre les
 * deux ; sans cela, un commercial ne verrait pas les candidats qu'un recruteur
 * a présentés sur SON besoin.
 */
export async function listerPositionnements(
  filtres: FiltresPositionnements,
  contexte: Contexte,
) {
  const perimetre = await perimetreDe(contexte);

  const conditions: Prisma.PositionnementWhereInput[] = [
    ACTIF,
    { etape: filtres.etape || "RT" },
    { besoin: { is: { ...ACTIF, ...filtreBesoinsParPortee(filtres.portee) } } },
    filtrePerimetrePositionnement(perimetre),
  ];

  // « Les miens » : ce que je suis, et ce qui est posé sur mes besoins.
  if (!filtres.toutLePerimetre && contexte.utilisateurId) {
    conditions.push({
      OR: [
        { proprietaireId: contexte.utilisateurId },
        { besoin: { is: { proprietaireId: contexte.utilisateurId } } },
      ],
    });
  }

  const lignes = await db.positionnement.findMany({
    where: { AND: conditions },
    orderBy: { modifieLe: "desc" },
    include: {
      candidat: { select: { id: true, prenom: true, nom: true, titre: true } },
      besoin: {
        select: {
          id: true,
          titre: true,
          proprietaireId: true,
          entite: true,
          compte: { select: { nom: true } },
        },
      },
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });
  return lignes.map((ligne) => masquerTjm(ligne, perimetre, contexte));
}

/**
 * LE TJM NÉGOCIÉ AU R+ RESTE À LA SOCIÉTÉ DU BESOIN (règle 32). Un
 * positionnement vu par un accès partagé — sur le besoin d'une autre société
 * — garde son étape et son candidat, pas son prix. Sauf pour qui l'a posé :
 * c'est son candidat, il connaît le chiffre.
 */
function masquerTjm<
  T extends { proprietaireId: string | null; tjmVendu: number | null; besoin: { proprietaireId: string | null; entite: string } },
>(positionnement: T, perimetre: Perimetre, contexte: Contexte): T {
  // Lot 15 : le TJM vendu demande aussi l'une des cases de rémunération —
  // même pour qui a posé le R+ (voir n'est pas saisir).
  if (chiffresDeMissionVisibles(contexte, perimetre, positionnement.besoin)) return positionnement;
  return { ...positionnement, tjmVendu: null };
}

export type PositionnementListe = Awaited<ReturnType<typeof listerPositionnements>>[number];

/**
 * Les positionnements en cours chez un client, toutes étapes confondues.
 *
 * SÉPARÉ DE `listerPositionnements`, qui regarde UNE étape à la fois — c'est
 * ce dont l'écran du pipeline a besoin. Avant un rendez-vous, c'est l'inverse :
 * on veut savoir tout ce qui est en jeu chez ce client, quelle que soit la
 * marche. Même cloisonnement dans les deux cas (règle 17), posé dans le
 * service : au lot 6, l'API et l'assistant IA passent par ici aussi.
 */
export async function listerPositionnementsDuCompte(compteId: string, contexte: Contexte) {
  const perimetre = await perimetreDe(contexte);

  const lignes = await db.positionnement.findMany({
    where: {
      AND: [
        ACTIF,
        { besoin: { is: { compteId, ...ACTIF } } },
        filtrePerimetrePositionnement(perimetre),
      ],
    },
    orderBy: { modifieLe: "desc" },
    include: {
      candidat: { select: { id: true, prenom: true, nom: true, titre: true } },
      besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true } },
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });
  return lignes.map((ligne) => masquerTjm(ligne, perimetre, contexte));
}

/**
 * « PRÉSENTER À UN CLIENT » (22/12/2026) : les besoins sur lesquels la fiche
 * candidat propose de présenter ce candidat — les besoins ACTIFS du
 * périmètre, comme l'orientation du dossier de compétences, moins ceux où il
 * est déjà positionné. Une LECTURE pour l'écran, rien de plus : envoyer le CV
 * passe par `positionnerCandidat`, qui revérifie tout (règle 15).
 */
const BESOINS_A_PRESENTER_MAX = 200;
export async function listerBesoinsOuPresenter(
  candidatId: string,
  contexte: Contexte,
): Promise<{ id: string; titre: string; compte: string }[]> {
  const perimetre = await perimetreDe(contexte);
  const besoins = await db.besoin.findMany({
    where: {
      ...ACTIF,
      statut: { in: STATUTS_BESOIN_ACTIFS },
      ...filtreBesoins(perimetre),
      positionnements: { none: { candidatId, ...ACTIF } },
    },
    orderBy: [{ priorite: "desc" }, { creeLe: "desc" }, { id: "asc" }],
    take: BESOINS_A_PRESENTER_MAX,
    select: { id: true, titre: true, compte: { select: { nom: true } } },
  });
  return besoins.map((besoin) => ({ id: besoin.id, titre: besoin.titre, compte: besoin.compte.nom }));
}

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

/** Le RT : présenter un candidat sur un besoin. */
export async function positionnerCandidat(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Positionnement>> {
  const analyse = schemaPositionnement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "POSITIONNEMENT");
  if (refusDroit) return refusDroit;

  const { besoinId, candidatId } = analyse.data;

  const refusArchives = await verifierReferencesActives({ besoinId, candidatId });
  if (refusArchives) return refusArchives;

  const [besoin, candidat, cv, existant] = await Promise.all([
    db.besoin.findUnique({
      where: { id: besoinId },
      select: { statut: true, proprietaireId: true, entite: true, compteId: true },
    }),
    db.candidat.findUnique({
      where: { id: candidatId },
      select: { anonymiseLe: true, optOut: true },
    }),
    db.document.count({
      where: { candidatId, type: "CV", ...ACTIF, fichierEffaceLe: null },
    }),
    db.positionnement.findUnique({
      where: { besoinId_candidatId: { besoinId, candidatId } },
      select: { id: true, archiveLe: true },
    }),
  ]);

  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");
  if (!STATUTS_BESOIN_ACTIFS.includes(besoin.statut)) {
    return avecManques(
      echec("Ce besoin n'est plus actif (pourvu, perdu ou abandonné) : on n'y présente plus personne."),
      await resoudreManques([manque("BESOIN_INACTIF", "un besoin encore actif")], contexte),
    );
  }

  // RÈGLE 32 : on présente un candidat sur un besoin de l'une de SES sociétés
  // — la pyramide, elle, n'a jamais compté ici : un recruteur présente sur les
  // besoins de toute l'équipe commerciale —, ou sur le besoin d'une autre
  // société quand son compte nous est partagé en écriture. C'est la vente
  // croisée.
  const perimetre = await perimetreDe(contexte);
  if (!societeVisible(perimetre, besoin.entite) && besoin.proprietaireId !== contexte.utilisateurId) {
    const refusCompte = await exigerAccesAuCompte(besoin.compteId, contexte, { ecriture: true, perimetre });
    if (refusCompte) return refusCompte;
  }
  if (candidat.anonymiseLe) {
    return avecManques(
      echec("Ce candidat a été anonymisé : il ne peut plus être présenté."),
      await resoudreManques([manque("CANDIDAT_ANONYMISE", "un candidat non anonymisé", { ficheId: candidatId })], contexte),
    );
  }
  if (candidat.optOut) {
    return avecManques(
      echec("Ce candidat s'est opposé au démarchage : il ne peut pas être présenté."),
      await resoudreManques(
        [manque("CANDIDAT_OPPOSE_DEMARCHAGE", "un candidat qui ne s'oppose pas au démarchage", { ficheId: candidatId })],
        contexte,
      ),
    );
  }
  if (cv === 0) {
    // Lot « Débloquer en un clic » : le CV se dépose dans la fenêtre même,
    // puis l'envoi se refait d'un clic. La règle ne change pas : pas de CV,
    // pas de présentation.
    const manques = [manque("CANDIDAT_CV", "le CV du candidat", { ficheId: candidatId })];
    return avecManques(
      echec(
        analyse.data.etape === "SHOOTE"
          ? `${messageManques("Pour envoyer le CV", manques)} Joignez-le à sa fiche, puis envoyez.`
          : `${messageManques("Pour le RT", manques)} Une fiche sans CV n'est pas validée, et on ne présente pas un candidat sans son CV.`,
      ),
      await resoudreManques(manques, contexte),
    );
  }
  if (existant) {
    if (!existant.archiveLe) return echec("Ce candidat est déjà présenté sur ce besoin.");
    return avecManques(
      echec(
        "Ce candidat a déjà été présenté sur ce besoin, puis le positionnement a été archivé : restaurez-le plutôt que d'en créer un second.",
      ),
      await resoudreManques(
        [manque("POSITIONNEMENT_ARCHIVE", "la restauration du positionnement archivé", { ficheId: existant.id })],
        contexte,
      ),
    );
  }

  const creeLe = new Date();
  const positionnement = await db.$transaction(async (transaction) => {
    const cree = await transaction.positionnement.create({
      data: {
        ...analyse.data,
        // Le CV part à la création (c'est le « shooté » des indicateurs) ;
        // le RT a sa date à lui, posée ici s'il est fait d'emblée.
        rtLe: analyse.data.etape === "RT" ? creeLe : null,
        // Qui a fait l'étape affichée, et quand : la fiche besoin le dit
        // sur chaque ligne (lot I).
        etapeLe: creeLe,
        etapeParId: contexte.utilisateurId,
        proprietaireId: analyse.data.proprietaireId ?? contexte.utilisateurId,
      },
    });
    await journaliserCreation(transaction, "POSITIONNEMENT", cree.id, contexte);
    await recalculerStatutBesoin(transaction, besoinId, contexte);
    return cree;
  });

  signalerActivite();
  return reussite(positionnement);
}

/**
 * Le positionnement avance : du CV envoyé au RT, puis la réponse du client —
 * R+ ou refus —, ou retour au RT pour corriger une erreur. On ne revient pas
 * au « CV envoyé » : le RT a eu lieu.
 */
export async function changerEtapePositionnement(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Positionnement>> {
  const analyse = schemaEtapePositionnement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await lirePositionnement(id);
  if (!actuel) return echecIntrouvable("Ce positionnement n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce positionnement est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "POSITIONNEMENT", actuel);
  if (refusDroit) return refusDroit;

  const { etape, motifRefus, commentaireRefus } = analyse.data;
  const maintenant = new Date();
  // Les conditions du R+ peuvent arriver avec la demande ou être déjà saisies.
  let tjmVendu = analyse.data.tjmVendu ?? actuel.tjmVendu;
  let demarragePrevuLe = analyse.data.demarragePrevuLe ?? actuel.demarragePrevuLe;
  // Lot S3 (business first) : faute de saisie, le R+ reprend le tarif du
  // besoin et la disponibilité du candidat — l'écran les pré-remplit, ceci
  // tient pour l'API. Sans tarif sur le besoin, le TJM reste exigé : une
  // mission naît avec son TJM vendu.
  if (etape === "R_PLUS" && (!tjmVendu || !demarragePrevuLe)) {
    const defauts = await defautsDuRPlus(actuel, maintenant);
    tjmVendu = tjmVendu || defauts.tjmVendu;
    demarragePrevuLe = demarragePrevuLe ?? defauts.demarragePrevuLe;
  }

  // RETOUR ARRIÈRE RT → SHOOTÉ (décision de Louis du 17/12/2026), pour
  // corriger une erreur : permis depuis le RT seulement — un R+ revient
  // d'abord en RT (sa mission annulée), un refus se corrige par une étape.
  // La date du RT reste : elle dit ce qui a eu lieu, comme celle du R+.
  if (etape === "SHOOTE" && actuel.etape !== "SHOOTE" && actuel.etape !== "RT") {
    return echec("On ne revient au simple envoi de CV que depuis le RT : ramenez d'abord ce candidat en RT.");
  }

  if (etape === "R_PLUS") {
    const manques = [
      ...(tjmVendu ? [] : [manque("POSITIONNEMENT_TJM_VENDU", "le TJM vendu")]),
      ...(demarragePrevuLe ? [] : [manque("POSITIONNEMENT_DEMARRAGE_PREVU", "la date de démarrage prévue")]),
    ];
    if (manques.length > 0) {
      return avecManques(echec(messageManques("Pour le R+", manques)), await resoudreManques(manques, contexte));
    }
  }

  // QUITTER un R+ dont la mission existe déjà laisserait une mission sans
  // R+ : un consultant « à démarrer » sur un besoin que plus rien ne retient.
  // On demande donc d'annuler la mission d'abord, ce qui pose un motif et
  // rouvre le besoin — exactement ce qu'il faut faire.
  if (actuel.etape === "R_PLUS" && etape !== "R_PLUS") {
    const mission = await db.mission.findUnique({
      where: { positionnementId: id },
      select: { id: true, statut: true },
    });
    if (mission && mission.statut !== "ANNULEE_AVANT_DEMARRAGE") {
      return avecManques(
        echec("Une mission est née de ce R+. Annulez-la d'abord (avec son motif) : cela rouvrira le besoin."),
        await resoudreManques(
          [
            mission.statut === "A_DEMARRER"
              ? manque("POSITIONNEMENT_MISSION_A_ANNULER", "l'annulation de la mission née de ce R+", { ficheId: mission.id })
              : manque("POSITIONNEMENT_MISSION_DEMARREE", "une mission qui n'a pas démarré", { ficheId: mission.id }),
          ],
          contexte,
        ),
      );
    }
  }

  const refuse = etape === "REFUSE";

  const positionnement = await db.$transaction(async (transaction) => {
    const modifie = await transaction.positionnement.update({
      where: { id },
      data: {
        etape,
        // L'étape change : on note quand et par qui (lot I). Un simple
        // complément (TJM, date) sur la même étape ne la redate pas.
        ...(etape !== actuel.etape ? { etapeLe: maintenant, etapeParId: contexte.utilisateurId } : {}),
        tjmVendu,
        demarragePrevuLe,
        // Revenir sur un refus efface son motif : il ne décrit plus la situation.
        motifRefus: refuse ? motifRefus : null,
        commentaireRefus: refuse ? commentaireRefus : null,
        // Les dates de R+ et de refus restent, même après un retour en arrière :
        // elles disent ce qui a eu lieu, et les indicateurs s'en servent.
        rPlusLe: actuel.rPlusLe ?? (etape === "R_PLUS" ? maintenant : null),
        refuseLe: actuel.refuseLe ?? (refuse ? maintenant : null),
        // Le RT date de son premier passage. Un R+ obtenu sur un CV envoyé
        // sans RT formel a eu son RT au même moment : il le compte aussi.
        rtLe: actuel.rtLe ?? (etape === "RT" || etape === "R_PLUS" ? maintenant : null),
      },
    });
    await journaliserModification(transaction, "POSITIONNEMENT", id, actuel, modifie, contexte);

    // LA MISSION NAÎT ICI, dans la MÊME transaction que le R+ : les deux
    // réussissent ou échouent ensemble. Un R+ enregistré sans sa mission
    // laisserait un consultant retenu que personne ne suit (section 3 bis).
    // Rien n'est ressaisi : tout vient du besoin et du positionnement.
    if (etape === "R_PLUS") {
      await creerMissionDuRPlus(transaction, { ...modifie, id }, contexte);
    }
    await recalculerStatutBesoin(transaction, actuel.besoinId, contexte);

    return modifie;
  });

  signalerActivite();
  // Lot K : un R+ NOUVEAU s'annonce à toute l'équipe, APRÈS le commit (règle
  // 30) — le bus ne porte que l'identifiant, le flux relit la base. Un simple
  // complément sur un R+ déjà obtenu (TJM, date) ne se rejoue pas.
  if (etape === "R_PLUS" && actuel.etape !== "R_PLUS") {
    diffuserAnnonce({ positionnementId: id });
  }
  return reussite(positionnement);
}

export async function modifierPositionnement(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Positionnement>> {
  const analyse = schemaModificationPositionnement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await lirePositionnement(id);
  if (!actuel) return echecIntrouvable("Ce positionnement n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce positionnement est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "POSITIONNEMENT", actuel);
  if (refusDroit) return refusDroit;

  const positionnement = await db.$transaction(async (transaction) => {
    const modifie = await transaction.positionnement.update({
      where: { id },
      data: analyse.data,
    });
    await journaliserModification(transaction, "POSITIONNEMENT", id, actuel, modifie, contexte);
    return modifie;
  });

  signalerActivite();
  return reussite(positionnement);
}

function accesArchivage(id: string, contexte: Contexte) {
  return {
    lire: () => lirePositionnement(id),
    ecrire: async (
      client: ClientTransaction,
      data: { archiveLe: Date | null; archiveParId: string | null },
    ) => {
      const ecrit = await client.positionnement.update({
        where: { id },
        data,
        include: { besoin: { select: { proprietaireId: true } } },
      });
      // Archiver le seul CV parti d'un besoin le ramène à « ouvert » ; le
      // restaurer le refait avancer.
      await recalculerStatutBesoin(client, ecrit.besoinId, contexte);
      const { besoin, ...fiche } = ecrit;
      return { ...fiche, responsableBesoinId: besoin.proprietaireId };
    },
  };
}

export async function archiverPositionnement(id: string, contexte: Contexte) {
  return changerArchivage(
    "archiver",
    "POSITIONNEMENT",
    accesArchivage(id, contexte),
    contexte,
    "Ce positionnement n'existe plus.",
  );
}

export async function restaurerPositionnement(id: string, contexte: Contexte) {
  return changerArchivage(
    "restaurer",
    "POSITIONNEMENT",
    accesArchivage(id, contexte),
    contexte,
    "Ce positionnement n'existe plus.",
  );
}

// -----------------------------------------------------------------------------
//  Suggestion de candidats pour un besoin
// -----------------------------------------------------------------------------

/**
 * Mots trop courants pour signifier une compétence. Sans eux, « Expérience
 * en Spark et Python » ne rapprocherait que sur « Spark » et « Python ».
 */
const MOTS_VIDES = new Set(
  [
    "et", "ou", "de", "du", "des", "la", "le", "les", "en", "avec", "sur", "pour",
    "a", "au", "aux", "un", "une", "bonne", "bon", "connaissance", "connaissances",
    "maitrise", "experience", "ans", "an", "minimum", "souhaite", "souhaitee",
    "obligatoire", "apprecie", "appreciee", "etc",
  ].map(normaliser),
);

/**
 * Découpe un texte de compétences en mots-clés. Les éléments séparés par une
 * virgule restent entiers (« Azure Data Factory » est UNE compétence) ; une
 * phrase longue est découpée en mots.
 */
export function motsCles(texte: string | null | undefined): string[] {
  if (!texte) return [];
  const mots = new Set<string>();

  for (const morceau of texte.split(/[,;/|\n•·+]+/)) {
    const propre = normaliser(morceau.replace(/[()]/g, " "));
    if (!propre) continue;

    const decoupe = propre.split(" ").length > 3 ? propre.split(" ") : [propre];
    for (const mot of decoupe) {
      if (mot.length >= 2 && !MOTS_VIDES.has(mot)) mots.add(mot);
    }
  }

  return [...mots];
}

export type Suggestion = {
  candidat: {
    id: string;
    prenom: string;
    nom: string;
    titre: string | null;
    seniorite: string | null;
    /** La date précise, sinon la date INDICATIVE d'un délai (29/12/2026). */
    disponibleLe: Date | null;
    /** Vrai quand `disponibleLe` est dérivée d'un délai : à dire « ≈ ». */
    disponibiliteApproximative: boolean;
    pretentionTjm: number | null;
  };
  /** Sans CV, le RT sera refusé : l'écran le signale avant. */
  aUnCv: boolean;
  score: number;
  /** Ce qui justifie la suggestion, en clair : « 4 compétences sur 5 ». */
  raisons: string[];
  /**
   * Lot 19 : un consultant SALARIÉ sans mission (intercontrat). `true` sans
   * date quand le début ne se calcule pas ; la date sinon.
   */
  intercontrat: { depuis: Date | null } | null;
};

/**
 * Lot « Recherche de profils par l'IA » : ce qui se lit au-delà de la fiche,
 * et pour QUI — TOUTE LA BASE (décision de Louis du 08/12/2026, la seconde) :
 * candidats en process ET en veille, consultants en intercontrat.
 */
export const STATUTS_TEXTES_LUS = ["EN_PROCESS", "EN_VEILLE"] as const;

/** Les commentaires lus d'un profil, au plus : les plus récents. */
const COMMENTAIRES_LUS_MAX = 20;

/**
 * La sélection Prisma des textes lus d'un candidat : son dernier CV lu, ses
 * notes, ses comptes rendus d'entretien et ses échanges. Écrite une fois —
 * le calcul et l'envoi à Claude la relisent.
 */
export const SELECTION_TEXTES_LUS = {
  notes: true,
  documents: {
    where: { type: "CV", ...ACTIF, fichierEffaceLe: null, texteCv: { not: null } },
    orderBy: { creeLe: "desc" },
    take: 1,
    select: { texteCv: true },
  },
  entretiens: {
    where: { ...ACTIF },
    orderBy: { dateEntretien: "desc" },
    take: COMMENTAIRES_LUS_MAX,
    select: { compteRendu: true, dateEntretien: true },
  },
  activites: {
    where: { ...ACTIF },
    orderBy: { dateActivite: "desc" },
    take: COMMENTAIRES_LUS_MAX,
    select: { sujet: true, compteRendu: true, dateActivite: true },
  },
} satisfies Prisma.CandidatSelect;

type FicheAvecTextes = Prisma.CandidatGetPayload<{ select: typeof SELECTION_TEXTES_LUS }>;

/** Les textes lus d'une fiche : les notes d'abord, puis le plus récent. */
export function textesLusDe(fiche: FicheAvecTextes): TextesLus {
  const dates = [
    ...fiche.entretiens.map((e) => ({ texte: e.compteRendu, le: e.dateEntretien })),
    ...fiche.activites.map((a) => ({
      texte: [a.sujet, a.compteRendu].filter((t) => t?.trim()).join(" : "),
      le: a.dateActivite,
    })),
  ].sort((a, b) => b.le.getTime() - a.le.getTime());
  return {
    cv: fiche.documents[0]?.texteCv || null,
    commentaires: [fiche.notes ?? "", ...dates.map((d) => d.texte)].map((t) => t.trim()).filter(Boolean),
  };
}

/** Une clause « un de ces mots dans le CV lu ou un commentaire ». */
function clauseTextesLus(mots: readonly string[]): Prisma.CandidatWhereInput {
  return {
    OR: mots.flatMap((mot): Prisma.CandidatWhereInput[] => [
      { notes: contientTexte(mot) },
      { documents: { some: { type: "CV", ...ACTIF, fichierEffaceLe: null, texteCv: contientTexte(mot) } } },
      { entretiens: { some: { ...ACTIF, compteRendu: contientTexte(mot) } } },
      { activites: { some: { ...ACTIF, OR: [{ sujet: contientTexte(mot) }, { compteRendu: contientTexte(mot) }] } } },
    ]),
  };
}

/** Lot 19 : le décompte complet, et les meilleurs profils. */
export type Correspondances = {
  /** Tous les profils qui correspondent — c'est le nombre annoncé. */
  total: number;
  /** Les `PROFILS_MAX` premiers, dans l'ordre de classement. */
  profils: Suggestion[];
  /**
   * Lot I : des profils ÉLIGIBLES (vivier ou intercontrat, non positionnés)
   * que les règles n'ont pas retenus — demandés par `options.horsRegles` :
   * ceux qu'une recherche de Claude a classés (`ids`), et, pour que Claude
   * lise toujours vingt CV, les plus récents de la base (`complement`).
   */
  horsRegles: Suggestion[];
};

/** Nombre de suggestions de l'ancienne carte (et de l'API) : au-delà, la liste ne fait plus gagner de temps. */
const SUGGESTIONS_MAX = 8;
/**
 * Les profils montrés sur un besoin, et la présélection que Claude
 * reclasse : quarante depuis le lot « Recherche de profils par l'IA »
 * (vingt au lot 19), les consultants en intercontrat d'abord.
 */
export const PROFILS_MAX = 40;
/**
 * Ceux dont Claude lit le CV complet, parmi les `PROFILS_MAX` (décision de
 * Louis du 08/12/2026) : les vingt premiers du calcul, intercontrats en tête.
 */
export const PROFILS_POUR_CLAUDE = 20;
/**
 * Plafond de la présélection en base, avant le classement en mémoire. Assez
 * haut pour couvrir toute la base de démonstration et la base réelle : c'est
 * le texte complet qui trie, pas l'ordre des identifiants.
 */
const PRESELECTION_MAX = 2_000;
/** Score minimal : une compétence du besoin au moins. */
const SCORE_MINIMAL = 10;
/**
 * L'INTERCONTRAT EST UNE PRIORITÉ ABSOLUE (décision de Louis du 08/12/2026,
 * qui remplace celle du lot 19 — « devant à score proche ») : un consultant
 * en intercontrat qui correspond passe devant TOUS les autres, quel que soit
 * leur score, et l'écran le montre dans une section à part. Entre eux, le
 * score les départage ; le bonus reste dans le score.
 */
const BONUS_INTERCONTRAT = 4;

/**
 * Les consultants SALARIÉS en intercontrat aujourd'hui, avec le début de
 * l'intercontrat. Lu par `listerConsultants`, seul calcul de l'occupation
 * (règle 19) : pas de mission en cours ni à démarrer, et payé au salaire —
 * un freelance sans mission n'est pas en intercontrat.
 */
async function consultantsEnIntercontrat(contexte: Contexte, maintenant: Date): Promise<Map<string, Date | null>> {
  // Un consultant en intercontrat est au vivier commun : la règle du vivier
  // (17/12/2026) ne lui retire personne, elle ne fait que le lire pareil.
  const consultants = await listerConsultants({}, contexte, maintenant);
  return new Map(
    consultants
      // Ni occupé aujourd'hui, ni pris plus tard : libre, vraiment.
      .filter((c) => c.situation === "INTERCONTRAT" && !c.auTjm && !c.occupe && !c.prisLe)
      .map((c) => [c.id, c.intercontrat?.debut ?? null] as const),
  );
}

/**
 * Candidats existants qui correspondent au besoin, classés — et, depuis le
 * lot 19 (interrupteur `CORRESPONDANCE_BESOIN`), les consultants en
 * intercontrat.
 *
 * En deux temps : la base présélectionne ceux dont les compétences ou le poste
 * contiennent au moins un mot-clé du besoin ; le classement fin (combien de
 * mots, disponibilité, séniorité, tarif) se fait ensuite en mémoire, sur ce
 * sous-ensemble. Pas de moteur de recherche à installer, et la logique se lit.
 *
 * UN SEUL CALCUL : la carte du besoin, Ma journée et l'API le relisent.
 */
export async function lireCorrespondances(
  besoinId: string,
  contexte: Contexte,
  maintenant = new Date(),
  options: { intercontrats?: Map<string, Date | null>; horsRegles?: { ids?: readonly string[]; complement?: number } } = {},
): Promise<ResultatService<Correspondances>> {
  const besoin = await db.besoin.findUnique({
    where: { id: besoinId },
    select: {
      titre: true,
      competences: true,
      seniorite: true,
      dateDebut: true,
      tjmMin: true,
      tjmMax: true,
      // Le besoin est cloisonné : suggérer des candidats pour l'affaire d'une
      // autre équipe en dirait déjà long sur elle.
      proprietaireId: true,
    },
  });
  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");

  const refusLecture = await exigerLectureDansPerimetre(contexte, "BESOIN", besoin);
  if (refusLecture) return refusLecture;

  // Sans compétences renseignées, l'intitulé du besoin sert de repli : mieux
  // vaut des suggestions approximatives qu'aucune.
  const mots = motsCles(besoin.competences).length > 0 ? motsCles(besoin.competences) : motsCles(besoin.titre);
  const demandeHorsRegles = Boolean(options.horsRegles?.ids?.length || options.horsRegles?.complement);
  if (mots.length === 0 && !demandeHorsRegles) return reussite({ total: 0, profils: [], horsRegles: [] });

  // Lot 19 : les consultants en intercontrat entrent dans la présélection.
  // Un consultant EN MISSION n'y entre jamais : il n'est pas au vivier
  // (règle 17), et le proposer serait le placer deux fois (règle 19).
  const avecIntercontrat = fonctionActive("CORRESPONDANCE_BESOIN");
  const intercontrats = avecIntercontrat
    ? (options.intercontrats ?? (await consultantsEnIntercontrat(contexte, maintenant)))
    : new Map<string, Date | null>();

  // QUI PEUT ÊTRE PROPOSÉ, écrit une fois : les règles et le hors-règles
  // de Claude (lot I) partent du même ensemble.
  const eligible = {
    ...ACTIF,
    anonymiseLe: null,
    optOut: false,
    // En process ou en veille : un candidat écarté ou désisté n'est pas
    // suggéré, un consultant ne l'est qu'en intercontrat.
    OR: [
      { statut: { in: ["EN_PROCESS", "EN_VEILLE"] } },
      // Le calcul d'occupation fait foi, pas le statut saisi : une
      // consultante revenue « en veille » après sa mission reste salariée
      // sans mission (vu sur le jeu de démonstration).
      ...(intercontrats.size > 0 ? [{ id: { in: [...intercontrats.keys()] } }] : []),
    ],
    positionnements: { none: { besoinId } },
    // UN CANDIDAT DÉJÀ PRIS N'EST PAS PROPOSÉ (correctif du 19/12/2026) : en
    // process, mais avec une mission à démarrer ou en cours (un R+ gagné
    // ailleurs, ou un placement éclair). Il est occupé, et sa fiche n'est plus
    // ouverte qu'à ceux qui le suivent (règle 17) : la carte proposait un
    // profil qui s'ouvrait en « introuvable ».
    missions: { none: { ...ACTIF, statut: { in: [...STATUTS_MISSION_ACTIFS] } } },
  } satisfies Prisma.CandidatWhereInput;
  const selection = {
    id: true,
    prenom: true,
    nom: true,
    titre: true,
    competences: true,
    seniorite: true,
    ...CHAMPS_DISPONIBILITE,
    pretentionTjm: true,
    statut: true,
    proprietaireId: true,
    ...SELECTION_TEXTES_LUS,
    _count: { select: { documents: { where: { type: "CV" as const, ...ACTIF, fichierEffaceLe: null } } } },
  } satisfies Prisma.CandidatSelect;

  const candidats = mots.length === 0 ? [] : await db.candidat.findMany({
    where: {
      ...eligible,
      AND: [
        {
          OR: [
            ...mots.flatMap((mot) => [{ competences: contientTexte(mot) }, { titre: contientTexte(mot) }]),
            // Le CV et les commentaires : toute la base — en process, en
            // veille, intercontrat.
            {
              AND: [
                {
                  OR: [
                    { statut: { in: [...STATUTS_TEXTES_LUS] } },
                    ...(intercontrats.size > 0 ? [{ id: { in: [...intercontrats.keys()] } }] : []),
                  ],
                },
                clauseTextesLus(mots),
              ],
            },
          ],
        },
      ],
    },
    take: PRESELECTION_MAX,
    orderBy: { id: "asc" },
    select: selection,
  });

  // Disponible « à temps » : avant le démarrage du besoin, ou sous 30 jours
  // si le besoin n'a pas de date.
  const limiteDispo = besoin.dateDebut ?? addDays(maintenant, 30);

  // Lot 15 : la prétention ne se montre qu'à qui voit les rémunérations en
  // recrutement ; les autres lisent seulement qu'elle est compatible.
  const visibilite = await visibiliteFinanciereDe(contexte);
  const noter = (candidat: (typeof candidats)[number]): Suggestion => {
      const pretentionVisible = remunerationRecrutementVisible(contexte, visibilite, candidat, candidat);
      const enIntercontrat = intercontrats.has(candidat.id);
      const dispo = disponibiliteDe(candidat);
      const lit = enIntercontrat || (STATUTS_TEXTES_LUS as readonly string[]).includes(candidat.statut);
      const { surLaFiche, dansLesTextes } = motsTrouves(
        mots,
        `${candidat.competences ?? ""} ${candidat.titre ?? ""}`,
        lit ? textesLusDe(candidat) : null,
      );
      const trouves = surLaFiche + dansLesTextes;

      const raisons = [
        `${trouves} compétence${trouves > 1 ? "s" : ""} sur ${mots.length}` +
          (dansLesTextes > 0
            ? ` (dont ${dansLesTextes} ${dansLesTextes > 1 ? "lues" : "lue"} dans le CV ou les commentaires)`
            : ""),
      ];
      let score = trouves * 10;

      if (enIntercontrat) {
        // Sans mission, il est libre aujourd'hui : c'est sa disponibilité.
        score += 5 + BONUS_INTERCONTRAT;
        raisons.push("disponible");
      } else if (dispo.date && dispo.date <= limiteDispo) {
        score += 5;
        raisons.push(
          dispo.date <= maintenant
            ? "disponible"
            : `disponible ${dispo.approximative ? "vers le" : "le"} ${formaterDate(dispo.date)}`,
        );
      }
      if (besoin.seniorite && candidat.seniorite === besoin.seniorite) {
        score += 4;
        raisons.push(lireReferentiel(SENIORITES, candidat.seniorite).libelle);
      }
      if (candidat.pretentionTjm && besoin.tjmMax && candidat.pretentionTjm <= besoin.tjmMax) {
        score += 3;
        raisons.push(
          pretentionVisible ? `TJM ${formaterNombre(candidat.pretentionTjm)} € dans la fourchette` : "TJM compatible",
        );
      }
      // Pas de RT sans CV : le dire tout de suite évite un clic pour rien.
      const aUnCv = candidat._count.documents > 0;
      if (!aUnCv) raisons.push("CV à joindre avant le RT");

      return {
        candidat: {
          id: candidat.id,
          prenom: candidat.prenom,
          nom: candidat.nom,
          titre: candidat.titre,
          seniorite: candidat.seniorite,
          disponibleLe: dispo.date,
          disponibiliteApproximative: dispo.approximative,
          pretentionTjm: pretentionVisible ? candidat.pretentionTjm : null,
        },
        aUnCv,
        score,
        raisons,
        intercontrat: enIntercontrat ? { depuis: intercontrats.get(candidat.id) ?? null } : null,
      };
  };
  const classes = candidats
    .map(noter)
    .filter((suggestion) => suggestion.score >= SCORE_MINIMAL)
    .sort(
      (a, b) =>
        // L'intercontrat d'abord, quel que soit le score (décision du 08/12/2026).
        Number(!!b.intercontrat) - Number(!!a.intercontrat) ||
        b.score - a.score ||
        a.candidat.nom.localeCompare(b.candidat.nom, "fr") ||
        a.candidat.id.localeCompare(b.candidat.id),
    );

  const profils = classes.slice(0, PROFILS_MAX);

  // Lot I : le hors-règles, sur le MÊME ensemble éligible — un candidat
  // positionné, opposé, anonymisé ou parti en mission depuis n'y revient pas.
  let horsRegles: Suggestion[] = [];
  if (demandeHorsRegles) {
    const dejaLa = new Set(profils.map((p) => p.candidat.id));
    const ids = (options.horsRegles?.ids ?? []).filter((id) => !dejaLa.has(id));
    const demandes = ids.length
      ? await db.candidat.findMany({ where: { ...eligible, id: { in: ids } }, select: selection, orderBy: { id: "asc" } })
      : [];
    const manquent = Math.max(0, (options.horsRegles?.complement ?? 0) - profils.length - demandes.length);
    const recents = manquent
      ? await db.candidat.findMany({
          where: { ...eligible, id: { notIn: [...dejaLa, ...ids] } },
          select: selection,
          orderBy: [{ modifieLe: "desc" }, { id: "asc" }],
          take: manquent,
        })
      : [];
    const parId = new Map(demandes.map((c) => [c.id, c]));
    horsRegles = [...ids.flatMap((id) => (parId.has(id) ? [noter(parId.get(id)!)] : [])), ...recents.map(noter)];
  }

  return reussite({ total: classes.length, profils, horsRegles });
}

/**
 * Les premières suggestions d'un besoin — l'ancienne carte et l'API. Une
 * tranche de `lireCorrespondances`, jamais un second calcul.
 */
export async function suggererCandidats(
  besoinId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<Suggestion[]>> {
  const resultat = await lireCorrespondances(besoinId, contexte, maintenant);
  if (!resultat.succes) return resultat;
  return reussite(resultat.donnees.profils.slice(0, SUGGESTIONS_MAX));
}

/**
 * Lot 19 : pour Ma journée, le nombre de profils qui correspondent à chacun
 * de ces besoins. L'intercontrat ne se calcule qu'une fois pour tous ; un
 * besoin qu'on ne voit pas compte zéro (le refus ne remonte pas ici).
 */
export async function compterCorrespondances(
  besoinIds: readonly string[],
  contexte: Contexte,
  maintenant = new Date(),
): Promise<Map<string, number>> {
  const resultat = new Map<string, number>();
  if (besoinIds.length === 0 || !fonctionActive("CORRESPONDANCE_BESOIN")) return resultat;
  const intercontrats = await consultantsEnIntercontrat(contexte, maintenant);
  for (const id of besoinIds) {
    const lu = await lireCorrespondances(id, contexte, maintenant, { intercontrats });
    resultat.set(id, lu.succes ? lu.donnees.total : 0);
  }
  return resultat;
}
