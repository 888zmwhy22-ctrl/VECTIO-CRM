/**
 * =============================================================================
 *  Service — Processus de recrutement et règles de passage
 * =============================================================================
 *  Sourcing / Préqual → EC1 → EC2 (→ EC3) → Propal → RH+
 *  (docs/VISION.md, section 3 bis).
 *
 *  POURQUOI LES RÈGLES SONT ICI ET PAS DANS L'ÉCRAN : un bouton grisé
 *  n'empêche rien. L'API et l'assistant IA du lot 6 feront avancer des
 *  candidats sans passer par un écran : la règle doit tenir pour eux aussi.
 *
 *  POURQUOI UNE LISTE DE CE QUI MANQUE plutôt qu'un simple refus : « passage
 *  refusé » oblige à chercher ; « il manque le CV et la prétention » se règle
 *  en deux minutes. Le message énumère TOUT ce qui manque, pas seulement le
 *  premier manque trouvé.
 *
 *  Trois principes :
 *    - on avance d'UNE étape à la fois : chaque passage vérifie ses conditions ;
 *    - revenir en arrière reste possible (une erreur se corrige), et c'est
 *      journalisé comme le reste ;
 *    - un entretien « no go » écarte le candidat, à l'étape de l'entretien :
 *      on sait où le processus s'est arrêté, et pourquoi.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import {
  ETAPES_RECRUTEMENT,
  ETAPES_RECRUTEMENT_EN_USAGE,
  NIVEAUX_ENTRETIEN,
  etapeEntretien,
  libelle,
  remunerationDe,
  type EtapeRecrutement,
} from "@/lib/referentiels";
import { formaterDate } from "@/lib/utils";
import { schemaEntretien, schemaPassageEtape } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { changerArchivage, echecFicheArchivee } from "@/lib/services/archivage";
import { echecFicheAnonymisee } from "@/lib/services/candidats";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import type { z } from "zod";
import type { Candidat, Entretien, Prisma } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Ce que l'on sait d'un candidat pour juger d'un passage
// -----------------------------------------------------------------------------

/** Tout ce dont les règles ont besoin, lu une fois. */
export type EtatRecrutement = {
  candidat: Candidat;
  leviers: string[];
  /** Types des pièces jointes présentes : ni archivées, ni effacées. */
  documents: Set<string>;
  /** Avis du DERNIER entretien de chaque niveau (un EC refait remplace le précédent). */
  avisParNiveau: Map<number, string>;
};

export async function lireEtatRecrutement(candidatId: string): Promise<EtatRecrutement | null> {
  const candidat = await db.candidat.findUnique({
    where: { id: candidatId },
    include: {
      leviers: { select: { levier: true } },
      documents: { where: { ...ACTIF, fichierEffaceLe: null }, select: { type: true } },
      entretiens: {
        where: ACTIF,
        orderBy: { dateEntretien: "asc" },
        select: { niveau: true, avis: true },
      },
    },
  });
  if (!candidat) return null;

  const { leviers, documents, entretiens, ...fiche } = candidat;
  const avisParNiveau = new Map<number, string>();
  // Parcours chronologique : le dernier entretien d'un niveau l'emporte.
  for (const entretien of entretiens) avisParNiveau.set(entretien.niveau, entretien.avis);

  return {
    candidat: fiche,
    leviers: leviers.map((ligne) => ligne.levier),
    documents: new Set(documents.map((document) => document.type)),
    avisParNiveau,
  };
}

/** Une fiche est « validée » quand son CV est joint (section 3 bis). */
export function ficheValidee(etat: Pick<EtatRecrutement, "documents">): boolean {
  return etat.documents.has("CV");
}

function rang(etape: string): number {
  return ETAPES_RECRUTEMENT_EN_USAGE.findIndex((entree) => entree.valeur === etape);
}

/** Le rang d'une étape dans le processus en usage ; −1 si elle n'y est pas. */
export const rangEtapeRecrutement = (etape: string): number => rang(etape);

/** Étape qui suit, dans le processus en usage ; `null` après RH+. */
export function etapeSuivante(etape: string): EtapeRecrutement | null {
  const suivante = ETAPES_RECRUTEMENT_EN_USAGE[rang(etape) + 1];
  return suivante ? suivante.valeur : null;
}

// -----------------------------------------------------------------------------
//  Les règles de passage
// -----------------------------------------------------------------------------

/**
 * Ce qui manque pour ENTRER dans l'étape `cible`, en clair. Liste vide : le
 * passage est permis. Fonction pure : elle se teste sans base, et l'écran
 * s'en sert pour annoncer ce qui manque AVANT qu'on clique.
 */
/**
 * Ce que les règles lisent d'une fiche — et rien d'autre. Le sourcing éclair
 * (lot 10e) les applique ainsi à un candidat qui n'existe PAS ENCORE : on
 * vérifie l'entrée en EC1 avant d'écrire quoi que ce soit.
 */
export type CandidatPourRegles = Pick<
  Candidat,
  | "disponibleLe"
  | "autorisationTravail"
  | "titreSejourJusquau"
  | "typeContrat"
  | "pretentionSalaire"
  | "pretentionTjm"
  | "localisation"
  | "propositionContrat"
  | "propositionMontant"
>;

export function manquesPourEtape(
  etat: Omit<EtatRecrutement, "candidat"> & { candidat: CandidatPourRegles },
  cible: EtapeRecrutement,
  maintenant: Date = new Date(),
): string[] {
  const { candidat, leviers, documents, avisParNiveau } = etat;
  const manques: string[] = [];

  if (rang(cible) === -1) {
    return [`l'étape ${cible} n'est pas utilisée : le processus compte ${NIVEAUX_ENTRETIEN} niveaux d'entretien`];
  }

  /** L'entretien de niveau n doit exister et conclure à un « go ». */
  const exigerGo = (niveau: number) => {
    const avis = avisParNiveau.get(niveau);
    if (!avis) manques.push(`l'EC${niveau} (entretien à enregistrer, avec un avis « go »)`);
    else if (avis !== "GO") manques.push(`un avis « go » à l'EC${niveau} (avis enregistré : no go)`);
  };

  switch (cible) {
    case "SOURCING":
      break;

    case "EC1": {
      if (!documents.has("CV")) manques.push("le CV en pièce jointe");
      if (!candidat.disponibleLe) manques.push("la date de disponibilité");

      if (!candidat.autorisationTravail) {
        manques.push("l'autorisation de travail en France");
      } else if (candidat.autorisationTravail === "A_VERIFIER") {
        manques.push("l'autorisation de travail, encore « à vérifier »");
      } else if (candidat.autorisationTravail === "TITRE_SEJOUR") {
        if (!candidat.titreSejourJusquau) {
          manques.push("la date de fin de validité du titre de séjour");
        } else if (candidat.titreSejourJusquau < maintenant) {
          manques.push(`un titre de séjour valide (celui enregistré a expiré le ${formaterDate(candidat.titreSejourJusquau)})`);
        }
      }

      // La prétention qui compte dépend de la façon dont le contrat se paie
      // (`remunerationDe`) : le portage se paie au TJM, comme un freelance.
      const remuneration = remunerationDe(candidat.typeContrat);
      if (!remuneration) {
        manques.push("le statut recherché (salarié, freelance ou portage)");
      } else if (remuneration === "SALAIRE" && !candidat.pretentionSalaire) {
        manques.push("la prétention salariale");
      } else if (remuneration === "TJM" && !candidat.pretentionTjm) {
        manques.push("la prétention en TJM");
      } else if (
        remuneration === "LES_DEUX" &&
        !candidat.pretentionSalaire &&
        !candidat.pretentionTjm
      ) {
        manques.push("une prétention (salaire ou TJM)");
      }

      if (leviers.length === 0) manques.push("au moins un levier");
      if (!candidat.localisation) manques.push("la localisation");
      break;
    }

    case "EC2":
      exigerGo(1);
      break;

    case "EC3":
      exigerGo(2);
      break;

    case "PROPAL":
      exigerGo(NIVEAUX_ENTRETIEN);
      if (!candidat.propositionContrat) manques.push("le statut proposé (salarié ou freelance)");
      if (!candidat.propositionMontant) manques.push("le montant proposé");
      break;

    case "RH_PLUS":
      if (!documents.has("CONTRAT")) manques.push("le contrat signé en pièce jointe");
      if (candidat.autorisationTravail === "TITRE_SEJOUR" && !documents.has("TITRE_SEJOUR")) {
        manques.push("la copie du titre de séjour en pièce jointe");
      }
      break;
  }

  return manques;
}

/**
 * LE PASSAGE D'UNE ÉTAPE À LA SUIVANTE, sans rien écrire : ce qu'il faut
 * écrire sur la fiche, ou ce qui manque. Écrit UNE fois pour
 * `changerEtapeCandidat` et pour le démarrage (lot 11b), qui enchaîne Propal
 * puis RH+ dans sa propre transaction.
 *
 * Ce qui N'EST PAS ici, et reste à chaque appelant : qui a le droit (le
 * périmètre du candidat pour l'un, la mission pour l'autre), l'avance d'une
 * étape à la fois, et l'opposition au démarchage — qui arrête un processus de
 * recrutement, mais pas le démarrage d'un candidat qui a signé.
 *
 * `etat.documents` peut compter des pièces DÉPOSÉES DANS LE MÊME GESTE : le
 * démarrage vérifie le contrat qu'on est en train de joindre.
 */
export function preparerPassageEtape(
  etat: EtatRecrutement,
  cible: EtapeRecrutement,
  demande: { propositionContrat?: string | null; propositionMontant?: number | null },
  maintenant: Date,
): { donnees: Partial<Candidat>; manques: string[] } {
  const actuel = etat.candidat;
  let donnees: Partial<Candidat> = { etape: cible };

  // La Propal fixe ce qui est proposé : les valeurs de la demande comptent
  // pour la vérification, et sont enregistrées avec le passage.
  if (cible === "PROPAL") {
    donnees = {
      ...donnees,
      propositionContrat: demande.propositionContrat ?? actuel.propositionContrat,
      propositionMontant: demande.propositionMontant ?? actuel.propositionMontant,
      propositionLe: actuel.propositionLe ?? maintenant,
    };
  }
  if (cible === "RH_PLUS") donnees = { ...donnees, rhPlusLe: actuel.rhPlusLe ?? maintenant };

  const manques = manquesPourEtape({ ...etat, candidat: { ...actuel, ...donnees } }, cible, maintenant);
  return { donnees, manques };
}

/** Message d'un passage refusé, qui dit tout ce qui manque. */
function messagePassageRefuse(cible: EtapeRecrutement, manques: string[]): string {
  return `Pour passer en ${libelle(ETAPES_RECRUTEMENT, cible)}, il manque : ${manques.join(" ; ")}.`;
}

/**
 * Ce qui manque pour l'étape suivante, sans rien écrire. Sert à l'écran pour
 * annoncer, sur la fiche, ce qu'il reste à compléter.
 */
export async function verifierPassage(
  candidatId: string,
): Promise<ResultatService<{ etapeSuivante: EtapeRecrutement | null; manques: string[] }>> {
  const etat = await lireEtatRecrutement(candidatId);
  if (!etat) return echecIntrouvable("Ce candidat n'existe plus.");

  const suivante = etapeSuivante(etat.candidat.etape);
  return reussite({
    etapeSuivante: suivante,
    manques: suivante ? manquesPourEtape(etat, suivante) : [],
  });
}

// -----------------------------------------------------------------------------
//  Changer d'étape
// -----------------------------------------------------------------------------

export async function changerEtapeCandidat(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaPassageEtape.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const etat = await lireEtatRecrutement(id);
  if (!etat) return echecIntrouvable("Ce candidat n'existe plus.");
  const actuel = etat.candidat;
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  const cible = analyse.data.etape;
  const ecart = rang(cible) - rang(actuel.etape);

  if (rang(cible) === -1) {
    return echec(messagePassageRefuse(cible, manquesPourEtape(etat, cible)));
  }
  if (ecart === 0) return reussite(actuel);

  if (ecart > 1) {
    const suivante = etapeSuivante(actuel.etape);
    return echec(
      `On avance d'une étape à la fois : le candidat est en ${libelle(ETAPES_RECRUTEMENT, actuel.etape)}, l'étape suivante est ${libelle(ETAPES_RECRUTEMENT, suivante ?? cible)}.`,
    );
  }

  const maintenant = new Date();
  let donnees: Partial<Candidat> = { etape: cible };

  if (ecart === 1) {
    if (actuel.statut !== "EN_PROCESS") {
      return echec(
        "Ce candidat n'est plus en process (écarté, désisté ou en veille) : remettez-le « En process » avant de le faire avancer.",
      );
    }
    if (actuel.optOut) {
      return echec("Ce candidat s'est opposé au démarchage : son processus ne peut pas avancer.");
    }

    const passage = preparerPassageEtape(etat, cible, analyse.data, maintenant);
    if (passage.manques.length > 0) return echec(messagePassageRefuse(cible, passage.manques));
    donnees = passage.donnees;
  }

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(candidat);
}

// -----------------------------------------------------------------------------
//  Entretiens
// -----------------------------------------------------------------------------

/**
 * Enregistre un EC : qui l'a mené, le compte rendu, l'avis. Un « no go »
 * écarte le candidat. L'entretien compte comme un contact : il repousse
 * l'échéance de conservation RGPD.
 */
export async function enregistrerEntretien(
  candidatId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Entretien>> {
  const analyse = schemaEntretien.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "ENTRETIEN");
  if (refusDroit) return refusDroit;

  const { niveau } = analyse.data;
  if (niveau > NIVEAUX_ENTRETIEN) {
    return echec(`Le processus compte ${NIVEAUX_ENTRETIEN} niveaux d'entretien : l'EC${niveau} n'est pas utilisé.`);
  }

  const candidat = await db.candidat.findUnique({ where: { id: candidatId } });
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");
  if (candidat.anonymiseLe) return echecFicheAnonymisee();
  if (candidat.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  // L'entretien suit le passage dans l'étape, jamais l'inverse : c'est au
  // passage en EC1 que l'on vérifie CV, disponibilité, autorisation de travail…
  if (rang(candidat.etape) < rang(etapeEntretien(niveau))) {
    return echec(
      `Passez d'abord le candidat en EC${niveau} : les conditions d'entrée sont vérifiées à ce moment-là.`,
    );
  }

  const entretien = await db.$transaction((transaction) =>
    ecrireEntretien(transaction, candidat, analyse.data, contexte),
  );

  return reussite(entretien);
}

export type EntretienValide = z.output<typeof schemaEntretien>;

/**
 * L'écriture d'un entretien, dans la transaction de l'appelant : l'entretien,
 * son journal, et ce qu'il change sur la fiche. Écrite UNE fois, pour
 * `enregistrerEntretien` et pour le sourcing éclair (lot 10e), qui crée le
 * candidat et son EC1 d'un seul geste.
 *
 * `candidat` est la fiche TELLE QU'ELLE EST dans la transaction : le journal
 * compare avant/après à partir d'elle.
 */
export async function ecrireEntretien(
  transaction: Prisma.TransactionClient,
  candidat: Candidat,
  donnees: EntretienValide,
  contexte: Contexte,
): Promise<Entretien> {
  const cree = await transaction.entretien.create({
    data: { ...donnees, candidatId: candidat.id },
  });
  await journaliserCreation(transaction, "ENTRETIEN", cree.id, contexte);

  const miseAJour: Partial<Candidat> = {};
  if (!candidat.dernierContactLe || candidat.dernierContactLe < donnees.dateEntretien) {
    miseAJour.dernierContactLe = donnees.dateEntretien;
  }
  // Un no go arrête le processus, à l'étape où il a été rendu.
  if (donnees.avis === "NO_GO" && candidat.statut === "EN_PROCESS") {
    miseAJour.statut = "ECARTE";
  }

  if (Object.keys(miseAJour).length > 0) {
    const modifie = await transaction.candidat.update({ where: { id: candidat.id }, data: miseAJour });
    await journaliserModification(transaction, "CANDIDAT", candidat.id, candidat, modifie, contexte);
  }
  return cree;
}

/** Un entretien saisi par erreur s'archive ; on en enregistre alors un autre. */
export async function archiverEntretien(id: string, contexte: Contexte) {
  return changerArchivage(
    "archiver",
    "ENTRETIEN",
    {
      lire: () => db.entretien.findUnique({ where: { id } }),
      ecrire: (client, data) => client.entretien.update({ where: { id }, data }),
    },
    contexte,
    "Cet entretien n'existe plus.",
  );
}

export async function restaurerEntretien(id: string, contexte: Contexte) {
  return changerArchivage(
    "restaurer",
    "ENTRETIEN",
    {
      lire: () => db.entretien.findUnique({ where: { id } }),
      ecrire: (client, data) => client.entretien.update({ where: { id }, data }),
    },
    contexte,
    "Cet entretien n'existe plus.",
  );
}
