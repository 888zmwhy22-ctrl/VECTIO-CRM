/**
 * =============================================================================
 *  Service — Démarrage d'un consultant : R+ → (Propal) → RH+ → D+ (lot 11b)
 * =============================================================================
 *  LE BM QUI PORTE LA MISSION FAIT DÉMARRER SON CONSULTANT, même quand le
 *  candidat est suivi par un autre. Jusqu'ici, il butait sur le passage en
 *  Propal puis en RH+, qui exige le candidat dans son périmètre. Ici, le droit
 *  vient de PORTER LA MISSION de ce candidat : `exigerDroitSurFiche(modifier,
 *  MISSION)`, qui exige aussi la permission de placement. Hors de ce
 *  démarrage, la règle du recrutement reste entière.
 *
 *  CE QUE L'ON N'ASSOUPLIT PAS : l'EC1 « go », freelance compris (la Propal
 *  exige le « go » du dernier EC mené, `preparerPassageEtape` ; les EC
 *  suivants sont facultatifs depuis le 26/11/2026), le contrat signé, l'ordre de
 *  mission, la date réelle, un candidat en process. La copie du titre de
 *  séjour n'est exigée que si l'autorisation de travail le demande (règle du
 *  RH+, inchangée). L'opposition au démarchage ne bloque pas : le candidat a
 *  signé, et ce n'est pas un démarchage.
 *
 *  TOUT OU RIEN. On vérifie TOUT sans écrire et on nomme tous les manques
 *  d'un coup ; puis les fichiers sont rangés ; puis UNE transaction écrit
 *  documents, Propal, RH+, D+ et journal. Si elle échoue, les fichiers rangés
 *  sont retirés (`retirerFichierOrphelin`, la seule porte, règle 16) : ni RH+
 *  sans D+, ni fichier sans fiche.
 *
 *  LE PORTEUR DU CANDIDAT NE CHANGE JAMAIS ICI : c'est ce qui garde le
 *  sourcing et le RH+ crédités à qui a sourcé, et le candidat visible de lui.
 *
 *  ACCORD SEULEMENT EN CAS DE CONFLIT (`src/lib/demarrage.ts`). Une demande et
 *  sa décision sont une ligne de `accords_demarrage`, journalisée.
 * =============================================================================
 */

import { ficheFinanciereDe, remunerationRecrutementVisible, visibiliteFinanciereDe } from "@/lib/services/visibilite";
import { db } from "@/lib/db";
import { enRappel, estUnChampDeLAction, manque, manquesBloquants, manquesEnRappel, messageManques, type Manque, type ManqueAffiche } from "@/lib/manques";
import { rappelsActifs, resoudreManques } from "@/lib/services/manques";
import { ACTIF } from "@/lib/archivage";
import {
  conflitsDeDemarrage,
  demandeVisibleDans,
  ligneDAccord,
  peutDeciderDeLAccord,
  type LigneDAccord,
} from "@/lib/demarrage";
import type { MaillonPyramide } from "@/lib/point-hebdo";
import {
  ETAPES_RECRUTEMENT,
  STATUTS_CANDIDAT,
  etapeEntretien,
  libelle,
  remunerationDe,
  type EtapeRecrutement,
} from "@/lib/referentiels";
import { formaterDate, nomComplet } from "@/lib/utils";
import { schemaDecisionAccord, schemaDemarrage } from "@/lib/validations";
import {
  avecManques,
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { echecFicheArchivee } from "@/lib/services/archivage";
import {
  ecrireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  type FichierRange,
  retirerFichierOrphelin,
  verifierFichierDocument,
  type FichierRecu,
  type FichierVerifie,
} from "@/lib/services/documents";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { annoncerApresDPlus, ecrireDPlus } from "@/lib/services/missions";
import { manquesVigilanceDeLaMission } from "@/lib/services/contrats";
import { verifierSiretPourCompte } from "@/lib/services/comptes";
import { exigerDroitSurFiche, exigerLectureDansPerimetre } from "@/lib/services/perimetre";
import {
  lireEtatRecrutement,
  niveauNoGo,
  parcoursExpress,
  preparerPassageEtape,
  rangEtapeRecrutement,
  type EtatRecrutement,
} from "@/lib/services/recrutement";
import { Prisma, type AccordDemarrage, type Candidat, type Mission } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Les pièces qu'on peut joindre dans le geste
// -----------------------------------------------------------------------------

/** Les fichiers du panneau. Chacun facultatif : ce qui est déjà joint ne se redemande pas. */
export type FichiersDemarrage = {
  contrat?: FichierRecu | null;
  ordreDeMission?: FichierRecu | null;
  titreSejour?: FichierRecu | null;
  /** Facultative (corrections terrain V1) : un rappel si elle manque, jamais un refus. */
  ptc?: FichierRecu | null;
};

const PIECES = {
  contrat: { type: "CONTRAT", libelle: "Contrat signé" },
  ordreDeMission: { type: "ORDRE_MISSION", libelle: "Ordre de mission" },
  titreSejour: { type: "TITRE_SEJOUR", libelle: "Titre de séjour" },
  ptc: { type: "PTC", libelle: "PTC" },
} as const;

/** Les pièces qui appartiennent à la MISSION, pas au dossier de la personne. */
const PIECES_DE_MISSION: ReadonlySet<string> = new Set(["ORDRE_MISSION", "PTC"]);

type CleDePiece = keyof typeof PIECES;

/**
 * Lot 11b : le contrat d'un freelance ou d'un porté EST le contrat de
 * sous-traitance de la mission — il se range sous elle (« M-0031 »), comme
 * dans le dossier SOUS TRAITANTS de Louis. Celui d'un salarié reste à la personne.
 */
function pieceDeLaMission(type: string, sousTraitance: boolean): boolean {
  return PIECES_DE_MISSION.has(type) || (sousTraitance && type === "CONTRAT");
}

/** Le candidat peut démarrer s'il est en process, ou déjà consultant (seconde mission). */
const STATUTS_QUI_DEMARRENT = new Set(["EN_PROCESS", "CONSULTANT"]);

// -----------------------------------------------------------------------------
//  Tout ce qu'il faut savoir, lu une fois
// -----------------------------------------------------------------------------

type Donnees = {
  mission: Mission;
  etat: EtatRecrutement;
  compte: string;
  /** Le SIRET du client (point 10) : exigé au PREMIER D+ de ce compte. */
  client: { id: string; nom: string; siren: string | null; siret: string | null; premierDPlus: boolean };
  ordreDeMissionJoint: boolean;
  ptcJointe: boolean;
  /** Une PTC GÉNÉRÉE par le CRM pour le besoin de cette mission (lot « Documents de mission »). */
  ptcGeneree: boolean;
  conflits: string[];
  /** Lot 11b : les pièces de vigilance d'un sous-traitant qui bloquent ce D+. */
  vigilance: string[];
  accords: (AccordDemarrage & { demandePar: Nom | null; decidePar: Nom | null })[];
  ligne: LigneDAccord;
  parId: Map<string, MaillonPyramide & Nom>;
};

type Nom = { prenom: string; nom: string };

async function lirePyramideDesDecideurs(): Promise<Map<string, MaillonPyramide & Nom>> {
  const tous = await db.utilisateur.findMany({
    where: { anonymiseLe: null },
    select: { id: true, responsableId: true, actif: true, prenom: true, nom: true },
  });
  return new Map(tous.map((fiche) => [fiche.id, fiche]));
}

/**
 * Les engagements du candidat ailleurs se lisent SUR TOUTE LA BASE, périmètre
 * non compris : savoir qu'un consultant est pris n'est pas une information
 * commerciale (règle 19). On en dit le compte et qui suit — rien d'autre.
 */
async function lireConflits(mission: Mission): Promise<string[]> {
  const [positionnements, missions] = await Promise.all([
    db.positionnement.findMany({
      where: { candidatId: mission.candidatId, etape: "RT", besoinId: { not: mission.besoinId } },
      select: {
        besoinId: true,
        etape: true,
        archiveLe: true,
        besoin: {
          select: {
            numero: true,
            statut: true,
            archiveLe: true,
            compte: { select: { nom: true } },
            proprietaire: { select: { prenom: true, nom: true } },
          },
        },
      },
    }),
    db.mission.findMany({
      where: { candidatId: mission.candidatId, id: { not: mission.id } },
      select: {
        id: true,
        statut: true,
        archiveLe: true,
        compte: { select: { nom: true } },
        proprietaire: { select: { prenom: true, nom: true } },
      },
    }),
  ]);
  const suiviPar = (personne: Nom | null) => (personne ? `, suivi par ${nomComplet(personne.prenom, personne.nom)}` : "");

  return conflitsDeDemarrage(
    mission,
    positionnements.map((p) => ({
      besoinId: p.besoinId,
      etape: p.etape,
      archive: p.archiveLe !== null,
      besoinStatut: p.besoin.statut,
      besoinArchive: p.besoin.archiveLe !== null,
      description: `RT chez ${p.besoin.compte.nom} (besoin n° ${p.besoin.numero}${suiviPar(p.besoin.proprietaire)})`,
    })),
    missions.map((m) => ({
      id: m.id,
      statut: m.statut,
      archive: m.archiveLe !== null,
      description: `mission ${m.statut === "EN_COURS" ? "en cours" : "à démarrer"} chez ${m.compte.nom}${suiviPar(m.proprietaire)}`,
    })),
  );
}

async function lireDonnees(mission: Mission, maintenant: Date): Promise<Donnees | null> {
  const etat = await lireEtatRecrutement(mission.candidatId);
  if (!etat) return null;

  const [compte, ordreDeMission, ptc, ptcGeneree, conflits, accords, parId, vigilance] = await Promise.all([
    db.compte.findUnique({
      where: { id: mission.compteId },
      select: { id: true, nom: true, siren: true, siret: true, ouverture: { select: { id: true } } },
    }),
    db.document.count({
      where: { missionId: mission.id, type: "ORDRE_MISSION", ...ACTIF, fichierEffaceLe: null, modeleVersionId: null },
    }),
    db.document.count({
      where: { missionId: mission.id, type: "PTC", ...ACTIF, fichierEffaceLe: null, modeleVersionId: null },
    }),
    db.document.count({
      where: { besoinId: mission.besoinId, type: "PTC", ...ACTIF, fichierEffaceLe: null, modeleVersionId: { not: null } },
    }),
    lireConflits(mission),
    db.accordDemarrage.findMany({
      where: { missionId: mission.id },
      orderBy: { creeLe: "desc" },
      include: {
        demandePar: { select: { prenom: true, nom: true } },
        decidePar: { select: { prenom: true, nom: true } },
      },
    }),
    lirePyramideDesDecideurs(),
    manquesVigilanceDeLaMission(mission.id, maintenant),
  ]);

  return {
    mission,
    etat,
    compte: compte?.nom ?? "ce client",
    client: {
      id: mission.compteId,
      nom: compte?.nom ?? "",
      siren: compte?.siren ?? null,
      siret: compte?.siret ?? null,
      premierDPlus: !compte?.ouverture,
    },
    ordreDeMissionJoint: ordreDeMission > 0,
    ptcJointe: ptc > 0,
    ptcGeneree: ptcGeneree > 0,
    conflits,
    vigilance,
    accords,
    ligne: ligneDAccord(etat.candidat.proprietaireId, parId),
    parId,
  };
}

// -----------------------------------------------------------------------------
//  L'analyse : ce qui sera écrit, ce qui manque
// -----------------------------------------------------------------------------

type Saisie = {
  propositionContrat?: string | null;
  propositionSalaireCentimes?: number | null;
  propositionTjm?: number | null;
  siretCompte?: string | null;
  confirmerMalgreConflit?: boolean;
};

type Analyse = {
  estFreelance: boolean;
  /** Les passages de recrutement à écrire, dans l'ordre, avec leurs données. */
  passages: { cible: EtapeRecrutement; donnees: Partial<Candidat> }[];
  propalNecessaire: boolean;
  titreSejourExige: boolean;
  accordObtenu: boolean;
  /** La personne qui démarre pourrait accorder elle-même. */
  peutSAccorder: boolean;
  /** L'accord sera donné par elle, dans la transaction. */
  sAccorde: boolean;
  /** Ce qui manque, code par code (lot « Débloquer en un clic »). */
  manques: Manque[];
  /** Les mêmes, dites comme le refus les a toujours dites. */
  phrases: string[];
  /** Le statut du contrat saisi au D+, à écrire (Propal déjà faite, statut inconnu). */
  statutContratAEcrire: string | null;
};

function nomDe(parId: Donnees["parId"], id: string | null): string | null {
  const fiche = id ? parId.get(id) : null;
  return fiche ? nomComplet(fiche.prenom, fiche.nom) : null;
}

/** Le SIRET manque et ce D+ fait du compte un client. */
function siretExige(donnees: Pick<Donnees, "client">): boolean {
  return donnees.client.premierDPlus && !donnees.client.siret;
}

/** Le contrat dit comment il se paie : au salaire ou au TJM (« les deux » ne dit rien). */
function statutDuContratConnu(contrat: string | null | undefined): boolean {
  const remuneration = remunerationDe(contrat);
  return remuneration === "SALAIRE" || remuneration === "TJM";
}

function quiAccorde(donnees: Donnees): string {
  return nomDe(donnees.parId, donnees.ligne.attendu) ?? "la direction";
}

/**
 * LE CŒUR DES RÈGLES, sans rien écrire. `typesJoints` : les pièces déposées
 * DANS CE GESTE, qui comptent comme présentes.
 */
function analyser(
  donnees: Donnees,
  saisie: Saisie,
  typesJoints: ReadonlySet<string>,
  contexte: Contexte,
  maintenant: Date,
): Analyse {
  const { etat } = donnees;
  const candidat = etat.candidat;
  const documents = new Set([...etat.documents, ...typesJoints]);
  const etatAvecPieces: EtatRecrutement = { ...etat, documents };
  // DEUX LISTES, pour une même vérité : les PHRASES du refus, inchangées
  // depuis le lot 11b (l'API et les tests les lisent), et les MANQUES codés
  // que l'écran sait lever. Chaque règle écrit dans les deux à la fois.
  const phrases: string[] = [];
  const manques: Manque[] = [];
  const surLeCandidat = { ficheId: candidat.id };
  const passages: Analyse["passages"] = [];
  // BUSINESS FIRST (lot S3, décisions de Louis du 07/12/2026) : SIRET, ordre
  // de mission, EC1 d'un freelance et remise en process ne retiennent plus
  // le D+. Ils restent dits, et reviennent dans « À compléter » jusqu'à ce
  // qu'ils soient faits. Contrat, vigilance, titre de séjour et accord du n+1
  // restent bloquants.
  const rappels = rappelsActifs();
  /** Un manque qui ne retient pas le D+ : il est dit, sans phrase de refus. */
  const rappeler = (entree: Manque) => manques.push(rappels ? enRappel(entree) : entree);
  const dire = (phrase: string) => {
    if (!rappels) phrases.push(phrase);
  };

  // Le portage se contractualise comme un freelance (`remunerationDe`).
  const estFreelance = remunerationDe(candidat.typeContrat) === "TJM";
  const rang = rangEtapeRecrutement(candidat.etape);
  const dejaEnRhPlus = rang >= rangEtapeRecrutement("RH_PLUS");
  const propalNecessaire = !estFreelance && rang < rangEtapeRecrutement("PROPAL");

  if (candidat.anonymiseLe) {
    phrases.push("un consultant non anonymisé");
    manques.push(manque("CANDIDAT_ANONYMISE", "un consultant non anonymisé", surLeCandidat));
  } else if (!STATUTS_QUI_DEMARRENT.has(candidat.statut)) {
    const statut = libelle(STATUTS_CANDIDAT, candidat.statut);
    // Lot S3 : un candidat simplement sorti du process (désisté, en veille)
    // y revient par le D+ lui-même — le D+ en fait un consultant. Un « no go »
    // et une opposition restent des décisions de fiche.
    const simpleSortie = !candidat.optOut && !(niveauNoGo(etat) !== null && candidat.statut === "ECARTE");
    if (!(rappels && simpleSortie)) {
      phrases.push(`un candidat « en process » (il est « ${statut} » : remettez-le en process sur sa fiche)`);
    }
    // L'opposition au démarchage n'arrête pas un démarrage (règle 37) ; mais
    // elle interdit de REMETTRE en process d'un clic (décision de Louis) :
    // c'est alors une décision de fiche, pas un manque à lever ici.
    const noGo = niveauNoGo(etat);
    (simpleSortie ? rappeler : (entree: Manque) => manques.push(entree))(
      candidat.optOut
        ? manque(
            "CANDIDAT_OPPOSE_DEMARCHAGE",
            `un candidat « en process » (il est « ${statut} » et s'oppose au démarchage)`,
            surLeCandidat,
          )
        : noGo !== null && candidat.statut === "ECARTE"
          ? manque("CANDIDAT_AVIS_NO_GO", `un candidat « en process » (écarté par un « no go » à l'EC${noGo})`, {
              ...surLeCandidat,
              niveau: noGo,
            })
          : manque("CANDIDAT_PAS_EN_PROCESS", `un candidat « en process » (il est « ${statut} »)`, surLeCandidat),
    );
  }

  // UN CLIENT A UN SIRET (corrections terrain V1, point 10) : le premier D+
  // fait du compte un client, et c'est ici qu'on le demande, dans le geste.
  if (siretExige(donnees) && !saisie.siretCompte) {
    dire(`le SIRET de ${donnees.client.nom || "ce client"} (l'établissement facturé)`);
    rappeler(manque("DEMARRAGE_SIRET", "le SIRET du client (14 chiffres)", { ficheId: donnees.client.id }));
  }

  // LA VIGILANCE D'UN SOUS-TRAITANT (lot 11b, L8222-1, D8222-5) : au D+, une
  // attestation URSSAF et une preuve d'immatriculation en cours de validité.
  // Datées, elles se déposent sur la mission ; ensuite, le CRM signale.
  for (const phrase of donnees.vigilance) {
    phrases.push(phrase);
    manques.push(manque("DEMARRAGE_VIGILANCE", phrase, { ficheId: donnees.mission.id }));
  }

  // L'ORDRE DE MISSION NE VAUT QUE POUR UN SALARIÉ (lot A, décision de Louis
  // du 08/12/2026) : un freelance ou un porté n'est pas sous l'autorité de
  // l'employeur ; son contrat de prestation en tient lieu.
  if (!estFreelance && !donnees.ordreDeMissionJoint && !typesJoints.has("ORDRE_MISSION")) {
    dire("l'ordre de mission en pièce jointe");
    rappeler(manque("DEMARRAGE_ORDRE_DE_MISSION", "l'ordre de mission en pièce jointe", { ficheId: donnees.mission.id }));
  }

  if (estFreelance) {
    // UN FREELANCE AUSSI A ÉTÉ SÉLECTIONNÉ (décision du 26/11/2026, ISO 9001,
    // traçabilité de la sélection) : au moins un EC1 « go ». Pas pour une
    // seconde mission : un consultant a déjà fait ses preuves.
    if (candidat.statut !== "CONSULTANT" && etat.avisParNiveau.get(1) !== "GO") {
      const entretien = `au moins son ${libelle(ETAPES_RECRUTEMENT, etapeEntretien(1))} avec un « go » (il se mène sur sa fiche)`;
      dire(entretien);
      rappeler(manque("DEMARRAGE_ENTRETIENS", entretien, surLeCandidat));
    }
    if ((!dejaEnRhPlus || rappels) && !documents.has("CONTRAT")) {
      phrases.push("le contrat freelance signé en pièce jointe (exigé pour le D+)");
      manques.push(manque("DEMARRAGE_CONTRAT", "le contrat freelance signé en pièce jointe (exigé pour le D+)"));
    }
  } else if (dejaEnRhPlus) {
    // Le RH+ a pu se faire SANS le contrat (un rappel, lot S3) : le D+, lui,
    // l'exige toujours (décision de Louis du 07/12/2026).
    if (rappels && !documents.has("CONTRAT")) {
      phrases.push("le contrat signé en pièce jointe (exigé pour le D+)");
      manques.push(manque("DEMARRAGE_CONTRAT", "le contrat signé en pièce jointe (exigé pour le D+)"));
    }
  } else {
    // JAMAIS D'ENTRETIEN SAUTÉ (sauf parcours express, lot S4) : la Propal
    // exige le « go » au dernier EC, et
    // un candidat qui n'est pas encore à ce dernier EC se fait avancer sur
    // sa fiche, par qui le suit.
    const chaine: string[] = [];
    let etatCourant = etatAvecPieces;
    /** Un manque de la Propal ou du RH+, traduit pour le panneau du D+. */
    const reporter = (entree: Manque) => {
      switch (entree.code) {
        case "CANDIDAT_ENTRETIEN":
          return manque("DEMARRAGE_ENTRETIENS", "ses entretiens, menés sur sa fiche", surLeCandidat);
        case "CANDIDAT_CONTRAT_SIGNE":
          // Le contrat n'est pas une condition de la Propal : c'est le RH+,
          // enchaîné dans ce geste, qui l'exige. Le dire évite de croire
          // qu'une Propal attend un contrat signé.
          return manque("DEMARRAGE_CONTRAT", `${entree.libelle} (exigé pour le D+)`);
        case "CANDIDAT_COPIE_TITRE_SEJOUR":
          return manque("DEMARRAGE_TITRE_SEJOUR", entree.libelle);
        default:
          return entree;
      }
    };
    if (propalNecessaire) {
      // Les EC au-delà de l'EC1 sont FACULTATIFS (corrections terrain V1) :
      // la Propal exige le « go » du dernier entretien MENÉ, et l'EC1 toujours.
      const premierEc = etapeEntretien(1);
      const propal = preparerPassageEtape(etatCourant, "PROPAL", saisie, maintenant);
      // PARCOURS EXPRESS (lot S4) : avant l'EC1, le D+ saute les entretiens
      // comme le ferait « Passer en RH+ » ; un « no go » reste un refus.
      if (rang < rangEtapeRecrutement(premierEc) && !parcoursExpress()) {
        // Le « go » manquant découle de l'étape : le dire une fois suffit.
        const entretiens = `au moins son ${libelle(ETAPES_RECRUTEMENT, premierEc)} avec un « go » (il est en ${libelle(ETAPES_RECRUTEMENT, candidat.etape)} ; il se mène sur sa fiche)`;
        chaine.push(entretiens);
        manques.push(manque("DEMARRAGE_ENTRETIENS", entretiens, surLeCandidat));
        const autres = propal.manques.filter(
          (entree) => entree.code !== "CANDIDAT_ENTRETIEN" && entree.code !== "CANDIDAT_AVIS_NO_GO",
        );
        chaine.push(...manquesBloquants(autres).map((entree) => entree.libelle));
        manques.push(...autres.map(reporter));
      } else {
        chaine.push(...manquesBloquants(propal.manques).map((entree) => entree.libelle));
        manques.push(...propal.manques.map(reporter));
      }
      passages.push({ cible: "PROPAL", donnees: propal.donnees });
      etatCourant = { ...etatCourant, candidat: { ...etatCourant.candidat, ...propal.donnees } as Candidat };
    }
    const rhPlus = preparerPassageEtape(etatCourant, "RH_PLUS", {}, maintenant);
    // Le contrat, rappel au RH+, redevient bloquant ici (`reporter`).
    const rhPlusAuDPlus = rhPlus.manques.map(reporter);
    chaine.push(...manquesBloquants(rhPlusAuDPlus).map((entree) => entree.libelle));
    manques.push(...rhPlusAuDPlus);
    passages.push({ cible: "RH_PLUS", donnees: rhPlus.donnees });
    if (chaine.length > 0) {
      phrases.push(`le passage du candidat en RH+ (pas de D+ sans RH+), qui demande : ${chaine.join(", ")}`);
    }
  }

  // AUDIT « BUSINESS FIRST » : un candidat déjà en Propal ou au-delà, dont
  // ni le statut proposé ni le statut recherché ne disent comment il se paie,
  // démarrait sans que personne le remarque — et le coût de la mission
  // restait « statut du contrat inconnu », donc sa marge aussi. Le panneau
  // le demande ; c'est un rappel, jamais un blocage.
  if (!propalNecessaire && !statutDuContratConnu(saisie.propositionContrat || candidat.propositionContrat || candidat.typeContrat)) {
    manques.push(
      enRappel(
        manque(
          "DEMARRAGE_STATUT_CONTRAT",
          "le statut du contrat signé (salarié, freelance ou portage) — sans lui, la marge reste inconnue",
          surLeCandidat,
        ),
      ),
    );
  }

  const titreSejourExige = !estFreelance && !dejaEnRhPlus && candidat.autorisationTravail === "TITRE_SEJOUR";

  // L'ACCORD, seulement en cas de conflit. Un accord vaut pour la mission,
  // même si un nouveau conflit apparaît ensuite (décision du 16/11/2026).
  const accordObtenu = donnees.accords.some((accord) => accord.statut === "ACCORDE");
  const peutSAccorder = peutDeciderDeLAccord(contexte.utilisateurId, donnees.ligne);
  const sAccorde = donnees.conflits.length > 0 && !accordObtenu && peutSAccorder && Boolean(saisie.confirmerMalgreConflit);

  if (donnees.conflits.length > 0 && !accordObtenu && !sAccorde) {
    const engagements = donnees.conflits.join(", ");
    const enAttente = donnees.accords.find((accord) => accord.statut === "EN_ATTENTE");
    const dernier = donnees.accords[0];
    if (peutSAccorder) {
      const phrase = `votre confirmation, le candidat étant engagé ailleurs (${engagements})`;
      phrases.push(phrase);
      manques.push(manque("DEMARRAGE_CONFIRMATION", phrase));
    } else {
      const phrase = enAttente
        ? `l'accord de ${quiAccorde(donnees)}, demandé le ${formaterDate(enAttente.creeLe)} (${engagements})`
        : dernier?.statut === "REFUSE"
          ? `l'accord de ${quiAccorde(donnees)}, refusé : « ${dernier.motif ?? ""} » — une nouvelle demande est possible`
          : `l'accord de ${quiAccorde(donnees)}, le candidat étant engagé ailleurs (${engagements}) — demandez-le`;
      phrases.push(phrase);
      manques.push(manque("DEMARRAGE_ACCORD", phrase));
    }
  }

  // Une seule voix par manque : « le contrat signé » vient du RH+ et du
  // freelance, jamais deux fois. Les pièces de vigilance, elles, partagent un
  // code et une fiche mais sont des manques DISTINCTS (URSSAF, immatriculation,
  // liste des salariés étrangers) : leur libellé entre dans la clé, sinon
  // l'écran n'en nommait qu'une (recette du 03/12/2026).
  const vus = new Set<string>();
  const manquesUniques = manques.filter((entree) => {
    const cle = `${entree.code}:${entree.ficheId ?? ""}${entree.code === "DEMARRAGE_VIGILANCE" ? `:${entree.libelle}` : ""}`;
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
  return {
    statutContratAEcrire:
      !propalNecessaire && saisie.propositionContrat && !statutDuContratConnu(candidat.propositionContrat)
        ? saisie.propositionContrat
        : null,
    estFreelance,
    passages,
    propalNecessaire,
    titreSejourExige,
    accordObtenu,
    peutSAccorder,
    sAccorde,
    manques: manquesUniques,
    phrases: [...new Set(phrases)],
  };
}

async function lireMissionPourDemarrage(missionId: string): Promise<ResultatService<Mission>> {
  const mission = await db.mission.findUnique({ where: { id: missionId } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");
  return reussite(mission);
}

// -----------------------------------------------------------------------------
//  Lecture : ce que le panneau affiche
// -----------------------------------------------------------------------------

export type AccordAffiche = {
  id: string;
  statut: string;
  conflits: string;
  motif: string | null;
  demandePar: string | null;
  decidePar: string | null;
  demandeLe: Date;
  decideLe: Date | null;
};

export type EtatDemarrage = {
  missionId: string;
  statutMission: string;
  candidatId: string;
  candidat: string;
  compte: string;
  etape: string;
  estFreelance: boolean;
  propalNecessaire: boolean;
  /** Ce qui est déjà proposé : salaire en centimes bruts annuels, ou TJM en euros. */
  proposition: { contrat: string | null; salaireCentimes: number | null; tjm: number | null };
  titreSejourExige: boolean;
  /** Point 10 : ce D+ fait du compte un client, et il n'a pas de SIRET. */
  siretExige: boolean;
  /** Audit Business first : la Propal est faite, mais rien ne dit comment il se paie. */
  statutContratDemande: boolean;
  /**
   * Lot S3 : ce qui manque sans retenir le D+ (SIRET, ordre de mission, EC1
   * d'un freelance…). L'écran le dit ; Ma journée le rappelle ensuite.
   */
  aCompleterEnsuite: ManqueAffiche[];
  pieces: { contrat: boolean; ordreDeMission: boolean; titreSejour: boolean };
  /** La PTC : jointe, ou (demain) générée par le CRM et proposée. */
  ptc: { jointe: boolean; generee: boolean };
  conflits: string[];
  accord: AccordAffiche | null;
  accordObtenu: boolean;
  peutSAccorder: boolean;
  quiAccorde: string;
  /**
   * Ce qui ne se règle PAS avec les champs du panneau — entretiens, statut —,
   * chacun avec la façon de le lever pour qui regarde.
   */
  manquesHorsPanneau: ManqueAffiche[];
};

function versAccordAffiche(accord: Donnees["accords"][number]): AccordAffiche {
  return {
    id: accord.id,
    statut: accord.statut,
    conflits: accord.conflits,
    motif: accord.motif,
    demandePar: accord.demandePar ? nomComplet(accord.demandePar.prenom, accord.demandePar.nom) : null,
    decidePar: accord.decidePar ? nomComplet(accord.decidePar.prenom, accord.decidePar.nom) : null,
    demandeLe: accord.creeLe,
    decideLe: accord.decideLe,
  };
}

/**
 * L'état du démarrage, pour le panneau. Lecture seule : elle passe aussi en
 * mode « voir comme ».
 *
 * `manquesHorsPanneau` suppose remplis les champs QUE LE PANNEAU OFFRE — les
 * trois pièces, le contrat et le montant proposés : ce qui reste est ce qu'il
 * faut aller régler ailleurs (un entretien, un statut, un accord).
 */
export async function lireDemarrage(
  missionId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<EtatDemarrage>> {
  const lue = await lireMissionPourDemarrage(missionId);
  if (!lue.succes) return lue;
  const mission = lue.donnees;

  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return refus;

  const donnees = await lireDonnees(mission, maintenant);
  if (!donnees) return echecIntrouvable("Le consultant de cette mission n'existe plus.");

  const candidat = donnees.etat.candidat;
  const tout = new Set(Object.values(PIECES).map((piece) => piece.type));
  const hypothese = analyser(
    donnees,
    {
      propositionContrat: candidat.propositionContrat ?? "SALARIE",
      propositionSalaireCentimes: candidat.propositionSalaireCentimes ?? 1,
      propositionTjm: candidat.propositionTjm ?? 1,
    },
    tout,
    contexte,
    maintenant,
  );

  return reussite({
    missionId: mission.id,
    statutMission: mission.statut,
    candidatId: candidat.id,
    candidat: nomComplet(candidat.prenom, candidat.nom),
    compte: donnees.compte,
    etape: candidat.etape,
    estFreelance: hypothese.estFreelance,
    propalNecessaire: hypothese.propalNecessaire,
    // Lot 15 : le montant proposé ne se montre qu'à qui le voit.
    proposition: await (async () => {
      const visibilite = await visibiliteFinanciereDe(contexte);
      const voit = remunerationRecrutementVisible(contexte, visibilite, candidat, await ficheFinanciereDe(candidat));
      return {
        contrat: candidat.propositionContrat,
        salaireCentimes: voit ? candidat.propositionSalaireCentimes : null,
        tjm: voit ? candidat.propositionTjm : null,
      };
    })(),
    titreSejourExige: hypothese.titreSejourExige,
    /** Point 10 : le SIRET du client se saisit dans le panneau. */
    siretExige: siretExige(donnees),
    statutContratDemande:
      !hypothese.propalNecessaire &&
      !statutDuContratConnu(candidat.propositionContrat || candidat.typeContrat),
    pieces: {
      contrat: donnees.etat.documents.has("CONTRAT"),
      ordreDeMission: donnees.ordreDeMissionJoint,
      titreSejour: donnees.etat.documents.has("TITRE_SEJOUR"),
    },
    /**
     * LA PTC, FACULTATIVE (corrections terrain V1) : l'écran rappelle qu'elle
     * manque, le service ne la demande pas. `generee` dit qu'une PTC a été
     * GÉNÉRÉE pour le besoin (lot « Documents de mission ») : l'écran le
     * rappelle, mais seule la version signée, déposée, compte comme jointe.
     */
    ptc: { jointe: donnees.ptcJointe, generee: donnees.ptcGeneree },
    conflits: donnees.conflits,
    accord: donnees.accords[0] ? versAccordAffiche(donnees.accords[0]) : null,
    accordObtenu: hypothese.accordObtenu,
    peutSAccorder: hypothese.peutSAccorder,
    quiAccorde: quiAccorde(donnees),
    // Les pièces, la Propal, la confirmation et l'accord sont DANS le panneau.
    manquesHorsPanneau: await resoudreManques(
      manquesBloquants(hypothese.manques).filter((entree) => !estUnChampDeLAction(entree.code)),
      contexte,
    ),
    aCompleterEnsuite: await resoudreManques(
      [
        ...manquesEnRappel(hypothese.manques),
        // L'hypothèse suppose les pièces jointes : ce qui manque VRAIMENT et
        // ne bloque pas se redit ici, pour que l'écran l'annonce.
        ...(rappelsActifs() && !hypothese.estFreelance && !donnees.ordreDeMissionJoint
          ? [manque("DEMARRAGE_ORDRE_DE_MISSION", "l'ordre de mission en pièce jointe", { ficheId: mission.id, rappel: true })]
          : []),
      ],
      contexte,
    ),
  });
}

// -----------------------------------------------------------------------------
//  Le démarrage
// -----------------------------------------------------------------------------

/**
 * Fait démarrer le consultant d'une mission « À démarrer » : pièces, Propal
 * si besoin, RH+, puis D+, en un geste. Sans pièce jointe, c'est le D+ « sec »
 * d'autrefois (`demarrerMission`), avec les mêmes vérifications.
 */
export async function demarrer(
  missionId: string,
  entree: unknown,
  fichiers: FichiersDemarrage,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<Mission>> {
  const analyse = schemaDemarrage.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const saisie = analyse.data;

  const lue = await lireMissionPourDemarrage(missionId);
  if (!lue.succes) return lue;
  const mission = lue.donnees;

  // Le droit vient de PORTER LA MISSION : modifier MISSION exige la
  // permission de placement et le périmètre de la mission. Le mode « voir
  // comme » est refusé par `exigerEcriture`, que cette porte traverse.
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  if (mission.statut !== "A_DEMARRER") {
    return echecEtat("Seule une mission « À démarrer » peut faire l'objet d'un D+.");
  }

  // Les fichiers d'abord, tous : un refus de format se dit avec le reste.
  const verifies: { cle: CleDePiece; fichier: FichierVerifie }[] = [];
  const refusFichiers: string[] = [];
  for (const cle of Object.keys(PIECES) as CleDePiece[]) {
    const recu = fichiers[cle];
    if (!recu || recu.tailleOctets === 0) continue;
    const verifie = verifierFichierDocument(recu);
    if (verifie.succes) verifies.push({ cle, fichier: verifie.donnees });
    else refusFichiers.push(`${PIECES[cle].libelle} : ${verifie.message}`);
  }
  if (refusFichiers.length > 0) return echec(`Pièce refusée — ${refusFichiers.join(" ; ")}`);

  const donnees = await lireDonnees(mission, maintenant);
  if (!donnees) return echecIntrouvable("Le consultant de cette mission n'existe plus.");

  const typesJoints = new Set(verifies.map((piece) => PIECES[piece.cle].type));
  const resultat = analyser(donnees, saisie, typesJoints, contexte, maintenant);
  const bloquants = manquesBloquants(resultat.manques);
  if (bloquants.length > 0) {
    // Comme pour les passages d'étape : on énumère TOUT ce qui BLOQUE.
    return avecManques(
      echec(messageManques("Pour le D+", resultat.phrases.map((phrase) => ({ libelle: phrase })))),
      await resoudreManques(bloquants, contexte),
    );
  }

  // LE SIRET SAISI DANS LE PANNEAU (point 10) : vérifié AVANT toute écriture
  // — cohérent avec le SIREN, à aucun autre compte —, écrit dans la
  // transaction du D+. Un SIRET déjà posé ne se remplace pas ici.
  let siretAEcrire: { siret: string; siren: string | null } | null = null;
  if (saisie.siretCompte && !donnees.client.siret) {
    const verifie = await verifierSiretPourCompte(donnees.client, saisie.siretCompte, contexte);
    if (!verifie.succes) return verifie;
    siretAEcrire = { siret: saisie.siretCompte, siren: verifie.donnees.siren };
  }

  // Les fichiers sont rangés AVANT la transaction, sous un identifiant généré
  // ici ; si quoi que ce soit échoue ensuite, ils sont retirés.
  const candidat = donnees.etat.candidat;
  const ranges: { cle: CleDePiece; documentId: string; range: FichierRange; fichier: FichierVerifie }[] = [];
  let ouvertureAAnnoncer: string | null = null;
  try {
    for (const piece of verifies) {
      const documentId = nouvelIdentifiantDocument();
      const type = PIECES[piece.cle].type;
      const range = await rangerFichierCandidat(
        candidat,
        documentId,
        piece.fichier,
        { type, missionId: pieceDeLaMission(type, resultat.estFreelance) ? mission.id : null },
        contexte,
        maintenant,
      );
      ranges.push({ ...piece, documentId, range });
    }

    const demarree = await db.$transaction(async (transaction) => {
      // Relue DANS la transaction : un second clic, ou un collègue plus
      // rapide, ne doit pas démarrer deux fois la même mission.
      const actuelle = await transaction.mission.findUniqueOrThrow({ where: { id: mission.id } });
      if (actuelle.statut !== "A_DEMARRER") throw new MissionDejaDemarree();

      if (siretAEcrire) {
        const avant = await transaction.compte.findUniqueOrThrow({ where: { id: donnees.client.id } });
        const apres = await transaction.compte.update({ where: { id: avant.id }, data: siretAEcrire });
        await journaliserModification(transaction, "COMPTE", avant.id, avant, apres, contexte);
      }

      for (const piece of ranges) {
        const type = PIECES[piece.cle].type;
        await ecrireDocument(
          transaction,
          {
            documentId: piece.documentId,
            candidatId: candidat.id,
            // L'ordre de mission appartient à la mission ; le contrat et le
            // titre de séjour, à la personne.
            missionId: pieceDeLaMission(type, resultat.estFreelance) ? mission.id : null,
            type,
            fichier: piece.fichier,
            range: piece.range,
          },
          contexte,
          maintenant,
        );
      }

      if (resultat.sAccorde) {
        const accord = await transaction.accordDemarrage.create({
          data: {
            missionId: mission.id,
            statut: "ACCORDE",
            conflits: donnees.conflits.join(" ; "),
            demandeParId: contexte.utilisateurId,
            decideParId: contexte.utilisateurId,
            decideLe: maintenant,
          },
        });
        await journaliserCreation(transaction, "ACCORD_DEMARRAGE", accord.id, contexte);
      }

      // Le statut du contrat saisi dans le panneau (audit Business first) :
      // seulement quand la Propal est déjà faite et qu'il manque — un statut
      // déjà proposé ne se remplace pas ici.
      if (resultat.statutContratAEcrire) {
        const lu = await transaction.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
        if (!statutDuContratConnu(lu.propositionContrat)) {
          const apres = await transaction.candidat.update({
            where: { id: candidat.id },
            data: { propositionContrat: resultat.statutContratAEcrire },
          });
          await journaliserModification(transaction, "CANDIDAT", candidat.id, lu, apres, contexte);
        }
      }

      // Propal puis RH+ : deux passages, deux lignes au journal — l'historique
      // dit par où le candidat est passé, pas seulement où il est arrivé.
      let avant = await transaction.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
      for (const passage of resultat.passages) {
        const apres = await transaction.candidat.update({ where: { id: candidat.id }, data: passage.donnees });
        await journaliserModification(transaction, "CANDIDAT", candidat.id, avant, apres, contexte);
        avant = apres;
      }

      const ecrit = await ecrireDPlus(transaction, actuelle, saisie.demarrageReelLe, contexte, maintenant);
      ouvertureAAnnoncer = ecrit.ouvertureAAnnoncer;
      return ecrit.mission;
    });

    annoncerApresDPlus(ouvertureAAnnoncer);
    return reussite(demarree);
  } catch (erreur) {
    for (const piece of ranges) await retirerFichierOrphelin(piece.range.cle);
    if (erreur instanceof MissionDejaDemarree) {
      return echecEtat("Cette mission vient d'être démarrée par quelqu'un d'autre.");
    }
    throw erreur;
  }
}

class MissionDejaDemarree extends Error {}

// -----------------------------------------------------------------------------
//  Les accords
// -----------------------------------------------------------------------------

/**
 * Demande l'accord de qui suit le candidat. Le droit est celui du démarrage :
 * porter la mission. Rien n'est demandé sans conflit.
 */
export async function demanderAccordDemarrage(
  missionId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<AccordDemarrage>> {
  const lue = await lireMissionPourDemarrage(missionId);
  if (!lue.succes) return lue;
  const mission = lue.donnees;

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;
  if (mission.statut !== "A_DEMARRER") return echecEtat("Cette mission n'est plus « À démarrer ».");

  const donnees = await lireDonnees(mission, maintenant);
  if (!donnees) return echecIntrouvable("Le consultant de cette mission n'existe plus.");

  if (donnees.conflits.length === 0) {
    return echecEtat("Ce candidat n'est engagé nulle part ailleurs : aucun accord n'est nécessaire.");
  }
  if (donnees.accords.some((accord) => accord.statut === "ACCORDE")) {
    return echecEtat("L'accord est déjà donné pour cette mission.");
  }
  if (peutDeciderDeLAccord(contexte.utilisateurId, donnees.ligne)) {
    return echecEtat("Vous pouvez accorder vous-même : cochez la confirmation dans le panneau Démarrage.");
  }
  const enAttente = donnees.accords.find((accord) => accord.statut === "EN_ATTENTE");
  if (enAttente) return reussite(enAttente);

  try {
    const accord = await db.$transaction(async (transaction) => {
      const cree = await transaction.accordDemarrage.create({
        data: {
          missionId: mission.id,
          conflits: donnees.conflits.join(" ; "),
          demandeParId: contexte.utilisateurId,
        },
      });
      await journaliserCreation(transaction, "ACCORD_DEMARRAGE", cree.id, contexte);
      return cree;
    });
    return reussite(accord);
  } catch (erreur) {
    // Deux clics simultanés : l'index partiel n'en laisse passer qu'un.
    if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === "P2002") {
      const existante = await db.accordDemarrage.findFirst({ where: { missionId: mission.id, statut: "EN_ATTENTE" } });
      if (existante) return reussite(existante);
    }
    throw erreur;
  }
}

/**
 * Accorde ou refuse. Seuls décident le BM qui suit le candidat et sa ligne
 * hiérarchique (le suivant actif s'il est désactivé ; la direction sans
 * personne). Le droit est celui de modifier CE candidat — il est, par
 * construction, dans leur périmètre.
 */
export async function deciderAccordDemarrage(
  accordId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<AccordDemarrage>> {
  const analyse = schemaDecisionAccord.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.accordDemarrage.findUnique({
    where: { id: accordId },
    include: { mission: { select: { candidatId: true } } },
  });
  if (!actuel) return echecIntrouvable("Cette demande d'accord n'existe plus.");
  const { mission, ...ligneAvant } = actuel;

  const candidat = await db.candidat.findUnique({ where: { id: mission.candidatId } });
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
  if (refusDroit) return refusDroit;

  const ligne = ligneDAccord(candidat.proprietaireId, await lirePyramideDesDecideurs());
  if (!peutDeciderDeLAccord(contexte.utilisateurId, ligne)) {
    return echecDroit("Seuls la personne qui suit ce candidat et sa ligne hiérarchique décident de cet accord.");
  }
  if (ligneAvant.statut !== "EN_ATTENTE") return echecEtat("Cette demande a déjà été décidée.");

  const decision = await db.$transaction(async (transaction) => {
    const ecrite = await transaction.accordDemarrage.update({
      where: { id: accordId },
      data: {
        statut: analyse.data.decision,
        motif: analyse.data.decision === "REFUSE" ? analyse.data.motif : null,
        decideParId: contexte.utilisateurId,
        decideLe: new Date(),
      },
    });
    await journaliserModification(transaction, "ACCORD_DEMARRAGE", accordId, ligneAvant, ecrite, contexte);
    return ecrite;
  });
  return reussite(decision);
}

// -----------------------------------------------------------------------------
//  Pour « Ma journée » et la fiche du candidat
// -----------------------------------------------------------------------------

export type DemandeAccordAffichee = {
  id: string;
  missionId: string;
  candidatId: string;
  candidat: string;
  compte: string;
  porteurMission: string | null;
  demandePar: string | null;
  demandeLe: Date;
  conflits: string;
};

async function demandesEnAttente(where: Prisma.AccordDemarrageWhereInput) {
  return db.accordDemarrage.findMany({
    where: { ...where, statut: "EN_ATTENTE" },
    orderBy: { creeLe: "asc" },
    include: {
      demandePar: { select: { prenom: true, nom: true } },
      mission: {
        select: {
          id: true,
          candidatId: true,
          candidat: { select: { prenom: true, nom: true, proprietaireId: true } },
          compte: { select: { nom: true } },
          proprietaire: { select: { prenom: true, nom: true } },
        },
      },
    },
  });
}

function versDemande(ligne: Awaited<ReturnType<typeof demandesEnAttente>>[number]): DemandeAccordAffichee {
  return {
    id: ligne.id,
    missionId: ligne.mission.id,
    candidatId: ligne.mission.candidatId,
    candidat: nomComplet(ligne.mission.candidat.prenom, ligne.mission.candidat.nom),
    compte: ligne.mission.compte.nom,
    porteurMission: ligne.mission.proprietaire
      ? nomComplet(ligne.mission.proprietaire.prenom, ligne.mission.proprietaire.nom)
      : null,
    demandePar: ligne.demandePar ? nomComplet(ligne.demandePar.prenom, ligne.demandePar.nom) : null,
    demandeLe: ligne.creeLe,
    conflits: ligne.conflits,
  };
}

/**
 * Les demandes à afficher dans « Ma journée » : chez l'attendu d'abord, chez
 * son n+1 actif après deux jours ouvrés (`demandeVisibleDans`). Calculé à
 * l'affichage, rien n'est stocké (règle 20). Lecture seule.
 */
export async function lireAccordsADonner(contexte: Contexte, maintenant = new Date()): Promise<DemandeAccordAffichee[]> {
  const moi = contexte.utilisateurId;
  if (!moi) return [];
  const [lignes, parId] = await Promise.all([demandesEnAttente({}), lirePyramideDesDecideurs()]);
  return lignes
    .filter((ligne) =>
      demandeVisibleDans(moi, ligneDAccord(ligne.mission.candidat.proprietaireId, parId), parId, ligne.creeLe, maintenant),
    )
    .map(versDemande);
}

/**
 * Les demandes en attente pour UN candidat, sur sa fiche : toute personne de
 * la ligne peut y décider, à tout moment. Vide pour qui ne décide pas.
 */
export async function lireAccordsDuCandidat(
  candidatId: string,
  contexte: Contexte,
): Promise<{ demandes: DemandeAccordAffichee[]; peutDecider: boolean }> {
  const candidat = await db.candidat.findUnique({ where: { id: candidatId }, select: { proprietaireId: true } });
  if (!candidat || !contexte.utilisateurId) return { demandes: [], peutDecider: false };
  const ligne = ligneDAccord(candidat.proprietaireId, await lirePyramideDesDecideurs());
  if (!peutDeciderDeLAccord(contexte.utilisateurId, ligne)) return { demandes: [], peutDecider: false };
  const lignes = await demandesEnAttente({ mission: { candidatId } });
  return { demandes: lignes.map(versDemande), peutDecider: true };
}

// -----------------------------------------------------------------------------
//  « X démarre chez Y, passé par Z » — calculé, jamais stocké
// -----------------------------------------------------------------------------

/** Fenêtre pendant laquelle le BM du candidat est prévenu d'un démarrage. */
export const JOURS_AVIS_DEMARRAGE = 7;

export type AvisDemarrage = {
  missionId: string;
  candidatId: string;
  candidat: string;
  compte: string;
  passePar: string | null;
  demarreLe: Date;
};

/**
 * Les missions démarrées depuis sept jours dont le candidat est À MOI et la
 * mission à QUELQU'UN D'AUTRE. Lecture seule (règle 20).
 */
export async function lireAvisDemarrage(contexte: Contexte, maintenant = new Date()): Promise<AvisDemarrage[]> {
  const moi = contexte.utilisateurId;
  if (!moi) return [];
  const depuis = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - JOURS_AVIS_DEMARRAGE);
  const missions = await db.mission.findMany({
    where: {
      ...ACTIF,
      demarrageReelLe: { gte: depuis, lte: maintenant },
      candidat: { proprietaireId: moi },
      OR: [{ proprietaireId: null }, { proprietaireId: { not: moi } }],
    },
    orderBy: { demarrageReelLe: "desc" },
    select: {
      id: true,
      candidatId: true,
      demarrageReelLe: true,
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });
  return missions.map((mission) => ({
    missionId: mission.id,
    candidatId: mission.candidatId,
    candidat: nomComplet(mission.candidat.prenom, mission.candidat.nom),
    compte: mission.compte.nom,
    passePar: mission.proprietaire ? nomComplet(mission.proprietaire.prenom, mission.proprietaire.nom) : null,
    demarreLe: mission.demarrageReelLe!,
  }));
}
