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
 *    - on avance d'UNE étape à la fois : chaque passage vérifie ses conditions.
 *      UNE EXCEPTION (corrections terrain V1, 26/11/2026) : les entretiens
 *      au-delà de l'EC1 sont FACULTATIFS — il n'y en a pas toujours. On passe
 *      donc d'un EC directement en Propal, et la Propal exige le « go » du
 *      DERNIER entretien réellement mené (`ecFacultatif`, `dernierNiveauMene`) ;
 *    - revenir en arrière reste possible (une erreur se corrige), et c'est
 *      journalisé comme le reste ;
 *    - un entretien « no go » écarte le candidat, à l'étape de l'entretien :
 *      on sait où le processus s'est arrêté, et pourquoi.
 * =============================================================================
 */

import { disponibiliteRenseignee } from "@/lib/disponibilite";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import {
  ETAPES_RECRUTEMENT,
  ETAPES_RECRUTEMENT_EN_USAGE,
  STATUTS_CANDIDAT,
  NIVEAUX_ENTRETIEN,
  etapeEntretien,
  libelle,
  remunerationDe,
  type EtapeRecrutement,
} from "@/lib/referentiels";
import { schemaEntretien, schemaModificationEntretien, schemaPassageEtape } from "@/lib/validations";
import {
  avecManques,
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { manque, manquesBloquants, messageManques, type CodeManque, type Manque, type ManqueAffiche } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import { changerArchivage, echecFicheArchivee } from "@/lib/services/archivage";
import { echecFicheAnonymisee } from "@/lib/services/candidats";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserCreation, journaliserDecision, journaliserModification } from "@/lib/services/journal";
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
      // Une pièce GÉNÉRÉE ne compte jamais (règle 47) : seul un dépôt, ou la
      // version signée redéposée sur un brouillon (lot 11b), fait foi.
      documents: { where: { ...ACTIF, fichierEffaceLe: null, modeleVersionId: null }, select: { type: true } },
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

/**
 * Le niveau du dernier entretien MENÉ (le plus haut niveau qui a un avis),
 * borné au processus en usage ; `null` si aucun entretien n'a eu lieu.
 */
export function dernierNiveauMene(avisParNiveau: ReadonlyMap<number, string>): number | null {
  let dernier: number | null = null;
  for (const niveau of avisParNiveau.keys()) {
    if (niveau <= NIVEAUX_ENTRETIEN && (dernier === null || niveau > dernier)) dernier = niveau;
  }
  return dernier;
}

/** Une étape d'entretien au-delà de l'EC1 : elle peut être sautée. */
export function ecFacultatif(etape: string): boolean {
  const niveau = /^EC(\d)$/.exec(etape)?.[1];
  return niveau !== undefined && Number(niveau) > 1;
}

/**
 * Le saut permis : d'un entretien directement en Propal, quand toutes les
 * étapes sautées sont des EC facultatifs. En parcours express, vers TOUTE
 * étape en avant — EC2, Propal ou RH+ — depuis toute étape qui la précède
 * (EC2 depuis Sourcing : 19/12/2026, retours de Sophie). Une étape sautée
 * s'enregistre au journal ; un « no go » enregistré reste un refus.
 */
export function sautPermis(depuis: string, cible: string, express = true): boolean {
  if (express) return rang(depuis) >= 0 && rang(depuis) < rang(cible);
  // Un saut AVANCE : depuis la Propal ou le RH+, « aller en Propal » n'a pas
  // de sens — c'était le bouton muet de la recette du 04/12/2026.
  if (cible !== "PROPAL" || rang(depuis) < rang("EC1") || rang(depuis) >= rang(cible)) return false;
  return ETAPES_RECRUTEMENT_EN_USAGE.slice(rang(depuis) + 1, rang(cible)).every((etape) =>
    ecFacultatif(etape.valeur),
  );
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
  | "delaiDisponibilite"
  | "autorisationTravail"
  | "titreSejourJusquau"
  | "typeContrat"
  | "pretentionSalaireCentimes"
  | "pretentionTjm"
  | "localisation"
  | "propositionContrat"
  | "propositionSalaireCentimes"
  | "propositionTjm"
> & {
  /** Absent pour le sourcing éclair : la fiche n'existe pas encore. */
  id?: string;
};

export function manquesPourEtape(
  etat: Omit<EtatRecrutement, "candidat"> & { candidat: CandidatPourRegles },
  cible: EtapeRecrutement,
  // Gardée pour les appelants : depuis que le titre de séjour n'a plus de
  // date (19/12/2026), aucune règle ne lit l'heure.
  _maintenant: Date = new Date(),
  options: { rappels?: boolean; express?: boolean } = {},
): Manque[] {
  const { candidat, leviers, documents, avisParNiveau } = etat;
  // PARCOURS EXPRESS (lot S4) : un entretien ABSENT est une étape sautée, pas
  // un manque ; un avis « no go » enregistré, lui, arrête toujours.
  const express = options.express ?? true;
  const manques: Manque[] = [];
  // BUSINESS FIRST (chantier « Simplification », lot S3) : ce qui ne relève
  // ni de la loi ni d'une vraie sécurité devient un RAPPEL — dit, jamais
  // bloquant. Le marquage est fait ICI, étape par étape : le même champ peut
  // être un rappel à l'EC1 et un blocage au RH+ (autorisation de travail).
  const rappels = options.rappels ?? true;
  // Le candidat du sourcing éclair n'existe pas encore : pas de fiche à
  // désigner, ses manques se complètent dans le formulaire même.
  const surLaFiche = candidat.id ? { ficheId: candidat.id } : {};
  const ajouter = (code: CodeManque, libelle: string, precision: { niveau?: number; rappel?: boolean } = {}) => {
    const { rappel, ...reste } = precision;
    manques.push(manque(code, libelle, { ...surLaFiche, ...reste, ...(rappel && rappels ? { rappel: true } : {}) }));
  };
  /** Un manque qui devient un rappel quand la règle « business first » est en vigueur. */
  const rappeler = (code: CodeManque, libelle: string) => ajouter(code, libelle, { rappel: true });
  /**
   * L'AUTORISATION DE TRAVAIL (C. trav. L5221-8) : vérifiée avant l'embauche.
   * Rappel avant (EC1), blocage au RH+ — et donc au D+, qui l'enchaîne.
   */
  const verifierAutorisation = (signaler: (code: CodeManque, libelle: string) => void) => {
    if (!candidat.autorisationTravail) {
      signaler("CANDIDAT_AUTORISATION_TRAVAIL", "l'autorisation de travail en France");
    } else if (candidat.autorisationTravail === "A_VERIFIER") {
      signaler("CANDIDAT_AUTORISATION_TRAVAIL", "l'autorisation de travail, encore « à vérifier »");
    } else if (candidat.autorisationTravail === "NON") {
      signaler("CANDIDAT_AUTORISATION_TRAVAIL", "une autorisation de travail en France (la fiche dit « Non »)");
    }
    // Un titre de séjour ne demande plus rien (19/12/2026, retours de
    // Sophie) : ni date de validité, ni copie, ni alerte d'échéance.
  };

  if (rang(cible) === -1) {
    return [
      manque(
        "CANDIDAT_ETAPE_INCONNUE",
        `l'étape ${cible} n'est pas utilisée : le processus compte ${NIVEAUX_ENTRETIEN} niveaux d'entretien`,
      ),
    ];
  }

  /** L'entretien de niveau n doit exister et conclure à un « go ». */
  const exigerGo = (niveau: number) => {
    const avis = avisParNiveau.get(niveau);
    if (!avis) {
      if (!express) ajouter("CANDIDAT_ENTRETIEN", `l'EC${niveau} (entretien à enregistrer, avec un avis « go »)`, { niveau });
    } else if (avis !== "GO") {
      ajouter("CANDIDAT_AVIS_NO_GO", `un avis « go » à l'EC${niveau} (avis enregistré : no go)`, { niveau });
    }
  };

  switch (cible) {
    case "SOURCING":
      break;

    case "EC1": {
      if (!documents.has("CV")) rappeler("CANDIDAT_CV", "le CV en pièce jointe");
      // 29/12/2026 : un délai (« Sous 3 mois ») suffit, une date précise aussi.
      if (!disponibiliteRenseignee(candidat)) rappeler("CANDIDAT_DISPONIBILITE", "la disponibilité");

      verifierAutorisation(rappeler);

      // La prétention qui compte dépend de la façon dont le contrat se paie
      // (`remunerationDe`) : le portage se paie au TJM, comme un freelance.
      const remuneration = remunerationDe(candidat.typeContrat);
      if (!remuneration) {
        rappeler("CANDIDAT_STATUT_RECHERCHE", "le statut recherché (salarié, freelance ou portage)");
      } else if (remuneration === "SALAIRE" && !candidat.pretentionSalaireCentimes) {
        rappeler("CANDIDAT_PRETENTION_SALAIRE", "la prétention salariale");
      } else if (remuneration === "TJM" && !candidat.pretentionTjm) {
        rappeler("CANDIDAT_PRETENTION_TJM", "la prétention en TJM");
      } else if (
        remuneration === "LES_DEUX" &&
        !candidat.pretentionSalaireCentimes &&
        !candidat.pretentionTjm
      ) {
        rappeler("CANDIDAT_PRETENTION", "une prétention (salaire ou TJM)");
      }

      if (leviers.length === 0) rappeler("CANDIDAT_LEVIERS", "au moins un levier");
      if (!candidat.localisation) rappeler("CANDIDAT_LOCALISATION", "la localisation");
      break;
    }

    case "EC2":
      exigerGo(1);
      break;

    case "EC3":
      exigerGo(2);
      break;

    case "PROPAL":
      // Le « go » du DERNIER entretien mené : l'EC2 et l'EC3 sont facultatifs,
      // mais l'EC1 ne l'est jamais — sans aucun entretien, c'est lui qui manque.
      exigerGo(dernierNiveauMene(avisParNiveau) ?? 1);
      if (!candidat.propositionContrat) {
        rappeler("CANDIDAT_PROPOSITION_CONTRAT", "le statut proposé (salarié ou freelance)");
      }
      // Le montant qui compte suit le statut proposé : un salaire pour un
      // salarié, un TJM pour un freelance ou un porté (`remunerationDe`).
      if (!montantPropose(candidat)) rappeler("CANDIDAT_PROPOSITION_MONTANT", "le montant proposé");
      break;

    case "RH_PLUS":
      // Décision de Louis du 07/12/2026 : le contrat signé est un RAPPEL au
      // RH+ et un BLOCAGE au D+ (le démarrage le redemande, `demarrage.ts`).
      if (!documents.has("CONTRAT")) rappeler("CANDIDAT_CONTRAT_SIGNE", "le contrat signé en pièce jointe");
      // L5221-8 : l'autorisation de travail se vérifie, et la copie du titre
      // se conserve, AVANT l'embauche — toujours bloquant.
      verifierAutorisation(ajouter);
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
  demande: {
    propositionContrat?: string | null;
    propositionSalaireCentimes?: number | null;
    propositionTjm?: number | null;
  },
  maintenant: Date,
): { donnees: Partial<Candidat>; manques: Manque[] } {
  const actuel = etat.candidat;
  let donnees: Partial<Candidat> = { etape: cible };

  // La Propal fixe ce qui est proposé : les valeurs de la demande comptent
  // pour la vérification, et sont enregistrées avec le passage.
  if (cible === "PROPAL") {
    // DÉFAUT (lot S3) : le statut proposé est, faute d'autre choix, le statut
    // que le candidat recherche — sauf « ouvert aux deux », qui ne dit rien.
    const statutRecherche =
      actuel.typeContrat && actuel.typeContrat !== "LES_DEUX" ? actuel.typeContrat : null;
    donnees = {
      ...donnees,
      propositionContrat: demande.propositionContrat || actuel.propositionContrat || statutRecherche,
      propositionSalaireCentimes: demande.propositionSalaireCentimes ?? actuel.propositionSalaireCentimes,
      propositionTjm: demande.propositionTjm ?? actuel.propositionTjm,
      propositionLe: actuel.propositionLe ?? maintenant,
    };
  }
  // LE RH+ FAIT LE CONSULTANT (corrections terrain V1, 26/11/2026) : un
  // salarié signé, un freelance ou un porté sous contrat apparaît dans
  // Consultants dès la signature — « à démarrer », « intercontrat » ou « sans
  // mission » tant qu'il n'a pas de mission. Avant, il fallait attendre son
  // premier D+, et un signé sans mission était invisible. `consultantDepuisLe`
  // est son ancienneté : posée une fois, jamais réécrite.
  if (cible === "RH_PLUS") {
    donnees = {
      ...donnees,
      rhPlusLe: actuel.rhPlusLe ?? maintenant,
      statut: "CONSULTANT",
      consultantDepuisLe: actuel.consultantDepuisLe ?? maintenant,
      // LE SALAIRE SIGNÉ EST CELUI DE LA PROPAL (corrections terrain V1,
      // point 5) : sans cette reprise, la fiche consultant restait vide tant
      // que personne ne le ressaisissait. Un salaire déjà renseigné ne change
      // jamais (règle 5 : on ne remplit que ce qui est vide).
      ...(remunerationDe(actuel.propositionContrat) === "SALAIRE" &&
      actuel.salaireAnnuelCentimes === null &&
      actuel.propositionSalaireCentimes !== null
        ? { salaireAnnuelCentimes: actuel.propositionSalaireCentimes }
        : {}),
    };
  }

  const manques = manquesPourEtape({ ...etat, candidat: { ...actuel, ...donnees } }, cible, maintenant);
  return { donnees, manques };
}

/**
 * UN SAUT VERS LE RH+ PASSE PAR LA PROPAL (lot S4) : la Propal pose ses
 * valeurs (statut proposé par défaut, date), puis le RH+ les siennes. Mêmes
 * vérifications qu'en deux clics, en un seul passage. Tout autre passage est
 * celui de `preparerPassageEtape`.
 */
export function preparerPassageOuSaut(
  etat: EtatRecrutement,
  cible: EtapeRecrutement,
  demande: Parameters<typeof preparerPassageEtape>[2],
  maintenant: Date,
): { donnees: Partial<Candidat>; manques: Manque[] } {
  if (cible !== "RH_PLUS" || rang(etat.candidat.etape) >= rang("PROPAL")) {
    return preparerPassageEtape(etat, cible, demande, maintenant);
  }
  const propal = preparerPassageEtape(etat, "PROPAL", demande, maintenant);
  const rhPlus = preparerPassageEtape(
    { ...etat, candidat: { ...etat.candidat, ...propal.donnees } as Candidat },
    "RH_PLUS",
    {},
    maintenant,
  );
  return { donnees: { ...propal.donnees, ...rhPlus.donnees }, manques: [...propal.manques, ...rhPlus.manques] };
}

/** Les étapes franchies sans y passer, entre `depuis` et `cible` (exclues). */
export function etapesSautees(depuis: string, cible: string): EtapeRecrutement[] {
  if (rang(depuis) < 0 || rang(cible) <= rang(depuis) + 1) return [];
  return ETAPES_RECRUTEMENT_EN_USAGE.slice(rang(depuis) + 1, rang(cible)).map((etape) => etape.valeur);
}

/**
 * Le montant proposé à la Propal, selon le statut proposé : le salaire
 * (centimes bruts annuels) d'un salarié, le TJM d'un freelance ou d'un porté.
 * `null` tant que le statut ou le montant manque.
 */
export function montantPropose(
  candidat: Pick<Candidat, "propositionContrat" | "propositionSalaireCentimes" | "propositionTjm">,
): number | null {
  switch (remunerationDe(candidat.propositionContrat)) {
    case "SALAIRE":
      return candidat.propositionSalaireCentimes;
    case "TJM":
      return candidat.propositionTjm;
    default:
      return candidat.propositionSalaireCentimes ?? candidat.propositionTjm;
  }
}

/** Message d'un passage refusé, qui dit tout ce qui manque. */
function messagePassageRefuse(cible: EtapeRecrutement, manques: readonly Manque[]): string {
  return messageManques(`Pour passer en ${libelle(ETAPES_RECRUTEMENT, cible)}`, manques);
}

/** Le dernier avis « no go » rendu, s'il y en a un : il a écarté le candidat. */
export function niveauNoGo(etat: Pick<EtatRecrutement, "avisParNiveau">): number | null {
  for (const [niveau, avis] of etat.avisParNiveau) if (avis === "NO_GO") return niveau;
  return null;
}

/**
 * CE QUI ARRÊTE LE PROCESSUS AVANT TOUTE RÈGLE DE PASSAGE : l'opposition au
 * démarchage, et un candidat qui n'est plus « en process ». Le second se lève
 * (« Remettre en process ») — SAUF s'il a été écarté par un « no go » : ce
 * n'est alors pas un manque mais la décision de l'entretien, qu'on ne
 * contourne pas. Écrit une fois pour l'écran et pour le refus.
 */
export function blocagesDuProcessus(etat: EtatRecrutement): Manque[] {
  const { candidat } = etat;
  const surLaFiche = { ficheId: candidat.id };
  if (candidat.anonymiseLe) {
    return [manque("CANDIDAT_ANONYMISE", "un candidat non anonymisé", surLaFiche)];
  }
  if (candidat.optOut) {
    return [manque("CANDIDAT_OPPOSE_DEMARCHAGE", "un candidat qui ne s'oppose pas au démarchage", surLaFiche)];
  }
  if (candidat.statut === "EN_PROCESS") return [];
  const statut = libelle(STATUTS_CANDIDAT, candidat.statut);
  const noGo = niveauNoGo(etat);
  if (noGo !== null && candidat.statut === "ECARTE") {
    return [
      manque("CANDIDAT_AVIS_NO_GO", `un candidat « en process » (il a été écarté par un « no go » à l'EC${noGo})`, {
        ...surLaFiche,
        niveau: noGo,
      }),
    ];
  }
  return [manque("CANDIDAT_PAS_EN_PROCESS", `un candidat « en process » (il est « ${statut} »)`, surLaFiche)];
}

/**
 * Ce qui manque pour l'étape suivante, sans rien écrire. Sert à l'écran pour
 * annoncer, sur la fiche, ce qu'il reste à compléter — et, depuis le lot
 * « Débloquer en un clic », comment le compléter SUR PLACE, pour qui regarde.
 */
export async function verifierPassage(
  candidatId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<
  ResultatService<{
    etapeSuivante: EtapeRecrutement | null;
    manques: ManqueAffiche[];
    /** L'EC suivant est facultatif : ce qui manque pour aller DIRECTEMENT en Propal. */
    propalDirecte: { manques: ManqueAffiche[] } | null;
    /** Parcours express (lot S4) : ce qui manque pour aller DIRECTEMENT en RH+. */
    rhPlusDirect: { manques: ManqueAffiche[] } | null;
    /**
     * TOUTES les étapes atteignables en avant, au-delà de la suivante, avec ce
     * qui manque pour chacune (19/12/2026) : la fiche les propose en un clic.
     */
    sauts: { etape: EtapeRecrutement; manques: ManqueAffiche[] }[];
  }>
> {
  const etat = await lireEtatRecrutement(candidatId);
  if (!etat) return echecIntrouvable("Ce candidat n'existe plus.");

  const suivante = etapeSuivante(etat.candidat.etape);
  const blocages = blocagesDuProcessus(etat);
  const manques = suivante ? [...blocages, ...manquesPourEtape(etat, suivante)] : [];
  const raccourci =
    suivante !== null && suivante !== "PROPAL" && sautPermis(etat.candidat.etape, "PROPAL")
      ? [...blocages, ...manquesPourEtape(etat, "PROPAL")]
      : null;
  const versRhPlus =
    suivante !== null && suivante !== "RH_PLUS" && sautPermis(etat.candidat.etape, "RH_PLUS")
      ? [...blocages, ...preparerPassageOuSaut(etat, "RH_PLUS", {}, maintenant).manques]
      : null;
  const sauts = await Promise.all(
    ETAPES_RECRUTEMENT_EN_USAGE.map((entree) => entree.valeur)
      .filter((cible) => suivante !== null && rang(cible) > rang(suivante) && sautPermis(etat.candidat.etape, cible))
      .map(async (cible) => ({
        etape: cible,
        manques: await resoudreManques(
          [...blocages, ...(cible === "RH_PLUS" ? preparerPassageOuSaut(etat, cible, {}, maintenant).manques : manquesPourEtape(etat, cible))],
          contexte,
        ),
      })),
  );
  return reussite({
    etapeSuivante: suivante,
    manques: await resoudreManques(manques, contexte),
    propalDirecte: raccourci ? { manques: await resoudreManques(raccourci, contexte) } : null,
    rhPlusDirect: versRhPlus ? { manques: await resoudreManques(versRhPlus, contexte) } : null,
    sauts,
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
    const manques = manquesPourEtape(etat, cible);
    return avecManques(echec(messagePassageRefuse(cible, manques)), await resoudreManques(manques, contexte));
  }
  if (ecart === 0) return reussite(actuel);

  if (ecart > 1 && !sautPermis(actuel.etape, cible)) {
    const suivante = etapeSuivante(actuel.etape);
    return echec(
      `On avance d'une étape à la fois : le candidat est en ${libelle(ETAPES_RECRUTEMENT, actuel.etape)}, l'étape suivante est ${libelle(ETAPES_RECRUTEMENT, suivante ?? cible)}.`,
    );
  }

  const maintenant = new Date();
  let donnees: Partial<Candidat> = { etape: cible };

  if (ecart >= 1) {
    const blocages = blocagesDuProcessus(etat);
    if (actuel.statut !== "EN_PROCESS") {
      return avecManques(
        echec(
          "Ce candidat n'est plus en process (écarté, désisté ou en veille) : remettez-le « En process » avant de le faire avancer.",
        ),
        await resoudreManques(blocages, contexte),
      );
    }
    if (actuel.optOut) {
      return avecManques(
        echec("Ce candidat s'est opposé au démarchage : son processus ne peut pas avancer."),
        await resoudreManques(blocages, contexte),
      );
    }

    const passage = preparerPassageOuSaut(etat, cible, analyse.data, maintenant);
    // Seul ce qui BLOQUE retient le passage ; les rappels reviendront dans
    // « À compléter » de Ma journée, calculés depuis la fiche (règle 20).
    const bloquants = manquesBloquants(passage.manques);
    if (bloquants.length > 0) {
      return avecManques(echec(messagePassageRefuse(cible, bloquants)), await resoudreManques(bloquants, contexte));
    }
    donnees = passage.donnees;
  }

  // REVENIR AVANT LE RH+ défait le passage en consultant — une erreur se
  // corrige —, SAUF s'il a déjà démarré une mission : il est alors consultant
  // par son D+, et son ancienneté ne se réécrit pas.
  if (ecart < 0 && actuel.statut === "CONSULTANT" && rang(cible) < rang("RH_PLUS")) {
    const demarree = await db.mission.count({ where: { candidatId: id, demarrageReelLe: { not: null } } });
    if (demarree === 0) donnees = { ...donnees, statut: "EN_PROCESS", consultantDepuisLe: null };
  }

  // L'ÉTAPE SAUTÉE S'ENREGISTRE (lot S4) : une ligne au journal qui la
  // nomme — rien d'inventé, aucun entretien fictif. Les taux de « go » et les
  // délais ne lisent que les entretiens réellement menés.
  const sautees = ecart > 1 ? etapesSautees(actuel.etape, cible) : [];
  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    if (sautees.length > 0) {
      await journaliserDecision(
        transaction,
        "CANDIDAT",
        id,
        "etapesSautees",
        `${sautees.map((etape) => libelle(ETAPES_RECRUTEMENT, etape)).join(", ")} : sauté (non renseigné)`,
        contexte,
      );
    }
    return modifie;
  });
  return reussite(candidat);
}

/**
 * MODIFIER LA PROPAL D'UN CANDIDAT QUI Y EST DÉJÀ (recette du 04/12/2026) :
 * statut et montant proposés. Avant, « Faire la Propal » sur un candidat déjà
 * en Propal ne faisait rien. Seulement à l'étape Propal : après le RH+, ce
 * qui compte est la rémunération signée, qui se corrige sur la fiche du
 * consultant. Le montant qui ne correspond plus au statut est vidé — un
 * salaire laissé sur une proposition de freelance se relirait un jour. La
 * date de la Propal ne change pas : c'est le jour où elle a été faite.
 */
export async function modifierPropal(id: string, entree: unknown, contexte: Contexte): Promise<ResultatService<Candidat>> {
  const analyse = schemaPassageEtape.omit({ etape: true }).safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.candidat.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce candidat n'existe plus.");
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  if (actuel.etape !== "PROPAL") {
    return echecEtat(
      rang(actuel.etape) > rang("PROPAL")
        ? "Le RH+ est fait : la rémunération signée se corrige sur la fiche du consultant, plus sur la Propal."
        : "Ce candidat n'est pas encore en Propal : faites d'abord la Propal depuis son processus.",
    );
  }

  const contrat = analyse.data.propositionContrat ?? actuel.propositionContrat;
  const remuneration = remunerationDe(contrat);
  const donnees = {
    propositionContrat: contrat,
    propositionSalaireCentimes: remuneration === "TJM" ? null : (analyse.data.propositionSalaireCentimes ?? actuel.propositionSalaireCentimes),
    propositionTjm: remuneration === "SALAIRE" ? null : (analyse.data.propositionTjm ?? actuel.propositionTjm),
  };
  const manques: Manque[] = [];
  if (!contrat) manques.push(manque("CANDIDAT_PROPOSITION_CONTRAT", "le statut proposé (salarié ou freelance)"));
  if (!montantPropose(donnees)) manques.push(manque("CANDIDAT_PROPOSITION_MONTANT", "le montant proposé"));
  if (manques.length > 0) return echec(messageManques("Pour modifier la Propal", manques));

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(candidat);
}

/**
 * « REMETTRE EN PROCESS » DEPUIS LA FENÊTRE D'UN BLOCAGE (lot « Débloquer en
 * un clic »). Plus étroit que `changerStatutCandidat`, qui reste l'outil de
 * la fiche : ici on ne lève QUE le manque `CANDIDAT_PAS_EN_PROCESS`. Une
 * opposition au démarchage ou un « no go » ne sont pas des manques — on ne
 * les lève pas d'un clic, et le service le refuse quoi que montre l'écran.
 * L'écran demande une confirmation ; le journal garde le changement.
 */
export async function remettreEnProcess(id: string, contexte: Contexte): Promise<ResultatService<Candidat>> {

  const etat = await lireEtatRecrutement(id);
  if (!etat) return echecIntrouvable("Ce candidat n'existe plus.");
  const actuel = etat.candidat;
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  if (actuel.statut === "EN_PROCESS") return reussite(actuel);
  const blocage = blocagesDuProcessus(etat)[0];
  if (blocage?.code !== "CANDIDAT_PAS_EN_PROCESS") {
    return echec(
      blocage?.code === "CANDIDAT_OPPOSE_DEMARCHAGE"
        ? "Ce candidat s'est opposé au démarchage : son processus ne reprend pas."
        : "Ce candidat a été écarté par un « no go » : son processus ne reprend pas d'un clic.",
    );
  }

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({ where: { id }, data: { statut: "EN_PROCESS" } });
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
  maintenant: Date = new Date(),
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

  // On enregistre un entretien QUI A EU LIEU (lot « Débloquer en un clic ») :
  // un avis rendu sur un entretien à venir ouvrirait l'étape suivante sur
  // une promesse. Une marge d'une heure tolère une horloge un peu en avance.
  if (analyse.data.dateEntretien.getTime() > maintenant.getTime() + 60 * 60 * 1000) {
    return echec("Un entretien s'enregistre une fois mené : sa date ne peut pas être dans le futur.", {
      dateEntretien: ["Indiquez la date à laquelle l'entretien a eu lieu."],
    });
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
  await effetsDeLEntretienSurLaFiche(transaction, candidat, donnees, contexte);
  return cree;
}

/**
 * Ce qu'un EC change sur la fiche du candidat, écrit UNE fois pour sa
 * création et sa correction (21/12/2026) : le dernier contact avance, et un
 * « no go » écarte un candidat en process. Un « go » ne rouvre RIEN de
 * lui-même : « Remettre en process » (`remettreEnProcess`) reste le geste,
 * qui revérifie qu'aucun autre « no go » ne tient.
 */
async function effetsDeLEntretienSurLaFiche(
  transaction: Prisma.TransactionClient,
  candidat: Candidat,
  donnees: Pick<EntretienValide, "dateEntretien" | "avis">,
  contexte: Contexte,
): Promise<void> {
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
}

/**
 * CORRIGER UN EC ENREGISTRÉ (21/12/2026) : compte rendu, avis (et son motif),
 * date, intervieweur. Jamais le niveau ni le candidat. Mêmes garde-fous qu'à
 * l'enregistrement (règle 41) : un EC a eu lieu, donc sa date n'est pas dans
 * le futur, et quelqu'un l'a mené. L'EC d'une fiche archivée ou anonymisée,
 * ou archivé lui-même, se lit sans se corriger (règle 8). Le droit est celui
 * de MODIFIER la fiche du candidat, donc rien en « voir comme » (règle 15).
 * L'entretien, son journal (relu complet avant l'écriture, règle 9) et ce
 * que l'avis change sur la fiche sont écrits dans UNE transaction.
 */
export async function modifierEntretien(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Entretien>> {
  const analyse = schemaModificationEntretien.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.entretien.findUnique({ where: { id } });
  if (!actuel || actuel.supprimeLe) return echecIntrouvable("Cet entretien n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Cet entretien est archivé");

  const candidat = await db.candidat.findUnique({ where: { id: actuel.candidatId } });
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");
  if (candidat.anonymiseLe) return echecFicheAnonymisee();
  if (candidat.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
  if (refusDroit) return refusDroit;

  if (analyse.data.dateEntretien.getTime() > maintenant.getTime() + 60 * 60 * 1000) {
    return echec("Un entretien s'enregistre une fois mené : sa date ne peut pas être dans le futur.", {
      dateEntretien: ["Indiquez la date à laquelle l'entretien a eu lieu."],
    });
  }

  const donnees = { ...analyse.data, motifNoGo: analyse.data.avis === "NO_GO" ? analyse.data.motifNoGo : null };
  const inchange =
    actuel.compteRendu === donnees.compteRendu &&
    actuel.avis === donnees.avis &&
    actuel.motifNoGo === donnees.motifNoGo &&
    actuel.intervieweurId === donnees.intervieweurId &&
    actuel.dateEntretien.getTime() === donnees.dateEntretien.getTime();
  if (inchange) return reussite(actuel);

  const entretien = await db.$transaction(async (transaction) => {
    const modifie = await transaction.entretien.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "ENTRETIEN", id, actuel, modifie, contexte);
    await effetsDeLEntretienSurLaFiche(transaction, candidat, donnees, contexte);
    return modifie;
  });
  return reussite(entretien);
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
