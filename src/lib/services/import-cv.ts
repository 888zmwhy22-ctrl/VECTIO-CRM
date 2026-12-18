/**
 * =============================================================================
 *  Service — Importer des CV en masse (18/12/2026)
 * =============================================================================
 *  Le sourcing éclair (règle 71) sur un PAQUET de fichiers : reprendre les
 *  ~300 candidats rencontrés depuis le début de Vectio sans les saisir un par
 *  un. Ce n'est PAS le moteur d'import Excel, et RIEN N'EST RÉÉCRIT ICI :
 *
 *    · la lecture est celle du sourcing (`lireTexteCv`, `lireProfil`,
 *      règle 23) — ni IA ni réseau ;
 *    · le dédoublonnage est celui du lot 4 (`chercherDoublonsCandidat` :
 *      email, téléphone, profil LinkedIn), GLOBAL, périmètre non compris ;
 *    · une fiche NOUVELLE naît par `sourcerCandidat` (issue « FICHE ») : son
 *      CV, son parcours lu, son journal et sa transaction sont les siens ;
 *    · une fiche CONNUE reçoit le CV par le rangement ordinaire
 *      (`rangerFichierCandidat`, `ecrireDocument`), seulement si elle n'en a
 *      pas, et ses champs VIDES sont complétés (règle 5) — dans UNE
 *      transaction, le fichier retiré si elle échoue (règle 37).
 *
 *  UN CV = UN APPEL : l'écran envoie des lots de quelques fichiers (une action
 *  serveur plafonne à 16 Mo) et cumule les bilans. Un échec ne coûte que son
 *  CV : il est NOMMÉ, le lot continue. Relancer un lot ne recrée rien de ce
 *  qui a une clé (email, téléphone, profil) ; un CV SANS AUCUNE clé, lui, se
 *  recréerait — le bilan le dit, fiche par fiche.
 *
 *  Permission `RECRUTEMENT_IMPORTER` (`exigerPermission` : jamais en « voir
 *  comme »), en plus des droits ordinaires de chaque brique. L'opposition au
 *  démarchage n'est qu'un AVERTISSEMENT pour un candidat (règle 23).
 *
 *  Écran et service sont À PART (`src/app/import/cv/`, ce fichier) : un petit
 *  lot les retire sans toucher au reste.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { lireTexteCv } from "@/lib/cv/lecture";
import { lireProfil, typePieceDuProfil } from "@/lib/cv/profil";
import { ajouterCompetences } from "@/lib/cv/extraction";
import { clesDeDedoublonnage, messageDoublon, type CorrespondanceCandidat } from "@/lib/dedoublonnage";
import { nomComplet } from "@/lib/utils";
import { echecEtat, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserModification } from "@/lib/services/journal";
import { chercherDoublonsCandidat, echecFicheAnonymisee, lireCandidatVisible } from "@/lib/services/candidats";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { sourcerCandidat } from "@/lib/services/sourcing";
import { oppositionCommercialeDe } from "@/lib/services/oppositions";
import {
  ecrireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  retirerFichierOrphelin,
  verifierFichierDocument,
  type FichierRecu,
} from "@/lib/services/documents";
import { EXPERIENCES_MAX_A_LA_CREATION } from "@/lib/services/experiences";
import type { Candidat } from "@/generated/prisma/client";

/** Au plus tant de CV par appel de l'écran : un lot tient sous le plafond d'une action serveur. */
export const CV_PAR_LOT = 10;
/** Et au plus tant d'octets par lot (le plafond est à 16 Mo, un CV à 10 Mo). */
export const OCTETS_PAR_LOT = 12 * 1024 * 1024;

/** Ce que l'écran choisit UNE fois pour tout le lot. */
export const schemaImportCv = z.object({
  entite: z.string().trim().min(1, "Choisissez la société qui porte ces candidats."),
  source: z.string().trim().min(1, "Indiquez d'où viennent ces candidats."),
  /** Vide : qui importe (règle 72). */
  sourceParId: z.string().trim().optional().default(""),
});

export type IssueCv = "CREEE" | "CV_ATTACHE" | "DEJA_CONNU" | "ECHEC";

export type LigneImportCv = {
  fichier: string;
  issue: IssueCv;
  /** La fiche créée ou retrouvée, si l'on peut l'ouvrir. */
  candidatId: string | null;
  nom: string | null;
  /** Ce qui s'est passé, en une phrase. */
  message: string;
  /** Aucun email lu dans le CV. */
  sansEmail: boolean;
  /** Ni email, ni téléphone, ni profil : un second passage RECRÉERAIT la fiche. */
  recreable: boolean;
  /** Opposée au démarchage commercial : un avertissement, jamais un refus. */
  opposition: boolean;
  /** Les champs vides d'une fiche connue que le CV a remplis. */
  champsCompletes: string[];
};

/** Les champs qu'un CV peut compléter sur une fiche connue — vides seulement (règle 5). */
const CHAMPS_COMPLETABLES = ["titre", "localisation", "anneesExperience", "telephone", "linkedinUrl"] as const;

const LIBELLES_CHAMPS: Record<(typeof CHAMPS_COMPLETABLES)[number] | "competences", string> = {
  titre: "poste",
  localisation: "localisation",
  anneesExperience: "années d'expérience",
  telephone: "téléphone",
  linkedinUrl: "profil LinkedIn",
  competences: "compétences",
};

const estVide = (valeur: unknown) => valeur === null || valeur === undefined || (typeof valeur === "string" && valeur.trim() === "");

function ligne(fichier: string, issue: IssueCv, message: string, autres: Partial<LigneImportCv> = {}): LigneImportCv {
  return {
    fichier,
    issue,
    candidatId: null,
    nom: null,
    message,
    sansEmail: false,
    recreable: false,
    opposition: false,
    champsCompletes: [],
    ...autres,
  };
}

/**
 * Importe UN CV : le lit, le dédoublonne, crée la fiche ou complète celle qui
 * existe. Rend TOUJOURS une ligne de bilan — un CV illisible ou refusé est un
 * échec NOMMÉ, jamais une exception qui arrêterait le lot. Seuls les refus
 * qui valent pour tout le lot (permission, choix invalides) rendent un échec.
 */
export async function importerUnCv(
  entree: unknown,
  fichier: FichierRecu,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<LigneImportCv>> {
  const refus = exigerPermission(contexte, "RECRUTEMENT_IMPORTER");
  if (refus) return refus;
  const analyse = schemaImportCv.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const choix = analyse.data;

  try {
    return reussite(await traiter(choix, fichier, contexte, maintenant));
  } catch (erreur) {
    console.error("[import-cv] échec inattendu :", fichier.nom, erreur);
    return reussite(ligne(fichier.nom, "ECHEC", "Erreur inattendue pendant l'enregistrement : rien n'a été gardé pour ce CV."));
  }
}

async function traiter(
  choix: z.infer<typeof schemaImportCv>,
  fichier: FichierRecu,
  contexte: Contexte,
  maintenant: Date,
): Promise<LigneImportCv> {
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return ligne(fichier.nom, "ECHEC", verifie.message);

  const lecture = await lireTexteCv(verifie.donnees.contenu, verifie.donnees.extension);
  if (lecture.issue !== "LU") {
    return ligne(fichier.nom, "ECHEC", "Le texte de ce CV n'a pas pu être lu (fichier scanné, protégé ou vide) : à saisir par le sourcing éclair.");
  }
  const profil = lireProfil(lecture.texte, maintenant);
  const champs = profil.champs;
  const sansEmail = !champs.email;
  const recreable = !champs.email && !champs.telephone && !champs.linkedinUrl;
  const opposition = (await oppositionCommercialeDe(champs)) === "OUI";

  // Le dédoublonnage du lot 4, tel quel : une clé qui n'appartient qu'à une
  // personne désigne CETTE personne.
  const doublons = await chercherDoublonsCandidat(
    { email: champs.email, telephone: champs.telephone, linkedinUrl: champs.linkedinUrl },
    contexte,
  );
  if (!doublons.succes) return ligne(fichier.nom, "ECHEC", doublons.message);
  const bloquantes = doublons.donnees.filter((correspondance) => correspondance.bloquant);

  if (bloquantes.length > 0) {
    return completerUneFicheConnue(bloquantes, profil, fichier, verifie.donnees, contexte, maintenant, { sansEmail, opposition });
  }

  if (!champs.prenom || !champs.nom) {
    return ligne(fichier.nom, "ECHEC", "Prénom et nom introuvables dans ce CV : à saisir par le sourcing éclair.", { sansEmail, recreable, opposition });
  }

  // Une fiche NOUVELLE : la porte du sourcing éclair, issue « Créer la fiche ».
  const cree = await sourcerCandidat(
    {
      issue: "FICHE",
      candidat: {
        prenom: champs.prenom,
        nom: champs.nom,
        email: champs.email ?? "",
        telephone: champs.telephone ?? "",
        linkedinUrl: champs.linkedinUrl ?? "",
        titre: champs.titre ?? "",
        localisation: champs.localisation ?? "",
        anneesExperience: champs.anneesExperience ? String(champs.anneesExperience) : "",
        competences: champs.competences.join(", "),
        source: choix.source,
        // Vide : qui importe (règle 72) — absent, `preparerSourceEtSourcePar` le pose.
        ...(choix.sourceParId ? { sourceParId: choix.sourceParId } : {}),
        entite: choix.entite,
        statut: "",
        optOut: "false",
      },
      experiences: profil.experiences.slice(0, EXPERIENCES_MAX_A_LA_CREATION).map((experience) => ({
        entreprise: experience.entreprise,
        role: experience.role ?? "",
        debut: experience.debut ?? "",
        fin: experience.fin ?? "",
      })),
    },
    fichier,
    contexte,
    maintenant,
  );
  if (!cree.succes) return ligne(fichier.nom, "ECHEC", cree.message, { sansEmail, recreable, opposition });

  return ligne(
    fichier.nom,
    "CREEE",
    recreable
      ? "Fiche créée, sans email, téléphone ni profil LinkedIn : un second import de ce CV la RECRÉERAIT."
      : sansEmail
        ? "Fiche créée, sans email : elle sera reconnue au prochain passage par son téléphone ou son profil."
        : "Fiche créée avec son CV.",
    { candidatId: cree.donnees.candidatId, nom: cree.donnees.nom, sansEmail, recreable, opposition },
  );
}

async function completerUneFicheConnue(
  bloquantes: CorrespondanceCandidat[],
  profil: ReturnType<typeof lireProfil>,
  fichier: FichierRecu,
  verifie: Extract<ReturnType<typeof verifierFichierDocument>, { succes: true }>["donnees"],
  contexte: Contexte,
  maintenant: Date,
  drapeaux: { sansEmail: boolean; opposition: boolean },
): Promise<LigneImportCv> {
  const { champs } = profil;
  const premiere = bloquantes[0];
  // Une fiche qu'on ne voit pas : on dit qu'elle existe et qui la suit, rien
  // de plus (règle 17, audit I3). Rien n'est écrit dessus.
  if (!premiere.visible) {
    return ligne(fichier.nom, "DEJA_CONNU", messageDoublon(premiere), drapeaux);
  }
  // Deux fiches différentes portent les clés de ce CV : on ne choisit pas.
  const autres = bloquantes.filter((correspondance) => !correspondance.visible || correspondance.id !== premiere.id);
  if (autres.length > 0) {
    return ligne(fichier.nom, "DEJA_CONNU", "Ce CV correspond à plusieurs fiches (email, téléphone ou profil) : rien n'a été modifié, à trancher à la main.", drapeaux);
  }

  const lu = await lireCandidatVisible(premiere.id, contexte);
  if (!lu.succes) return ligne(fichier.nom, "DEJA_CONNU", lu.message, drapeaux);
  const actuel = lu.donnees;
  const identite = { candidatId: actuel.id, nom: nomComplet(actuel.prenom, actuel.nom), ...drapeaux };
  if (actuel.anonymiseLe) return ligne(fichier.nom, "DEJA_CONNU", echecFicheAnonymisee().message, identite);
  if (actuel.archiveLe) return ligne(fichier.nom, "DEJA_CONNU", echecFicheArchivee("Ce candidat est archivé").message, identite);

  // Seuls les champs VIDES (règle 5). Pour les clés (téléphone, profil),
  // le dédoublonnage vient de dire qu'elles n'appartiennent à personne d'autre.
  const complement: Partial<Candidat> = {};
  for (const champ of CHAMPS_COMPLETABLES) {
    const lu = champs[champ];
    if (!estVide(lu) && estVide(actuel[champ])) (complement as Record<string, unknown>)[champ] = lu;
  }
  if (estVide(actuel.competences) && champs.competences.length > 0) {
    complement.competences = ajouterCompetences(null, champs.competences);
  }
  if ("telephone" in complement || "linkedinUrl" in complement) {
    const cles = clesDeDedoublonnage({ ...actuel, ...complement });
    complement.cleTelephone = cles.cleTelephone;
    complement.cleLinkedin = cles.cleLinkedin;
  }
  const champsCompletes = Object.keys(complement)
    .filter((champ): champ is keyof typeof LIBELLES_CHAMPS => champ in LIBELLES_CHAMPS)
    .map((champ) => LIBELLES_CHAMPS[champ]);

  const aDejaUnCv = (await db.document.count({ where: { candidatId: actuel.id, type: "CV", ...ACTIF, fichierEffaceLe: null } })) > 0;
  if (aDejaUnCv && champsCompletes.length === 0) {
    return ligne(fichier.nom, "DEJA_CONNU", "Déjà dans le CRM, avec un CV : rien n'a été ajouté.", identite);
  }

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return ligne(fichier.nom, "DEJA_CONNU", `Déjà dans le CRM — ${refusDroit.message}`, identite);

  // Un export LinkedIn ne remplace pas un CV : sans CV il en tient lieu.
  const typePiece = typePieceDuProfil(profil.origine, aDejaUnCv);
  const documentId = aDejaUnCv ? null : nouvelIdentifiantDocument();
  const range = documentId ? await rangerFichierCandidat(actuel, documentId, verifie, { type: typePiece }, contexte, maintenant) : null;

  try {
    await db.$transaction(async (transaction) => {
      if (documentId && range) {
        await ecrireDocument(
          transaction,
          { documentId, candidatId: actuel.id, missionId: null, type: typePiece, fichier: verifie, range },
          contexte,
          maintenant,
        );
      }
      if (Object.keys(complement).length > 0) {
        const modifie = await transaction.candidat.update({ where: { id: actuel.id }, data: complement });
        await journaliserModification(transaction, "CANDIDAT", actuel.id, actuel, modifie, contexte);
      }
    });
  } catch (erreur) {
    if (range) await retirerFichierOrphelin(range.cle);
    console.error("[import-cv] fiche connue non complétée :", fichier.nom, erreur);
    return ligne(fichier.nom, "ECHEC", "Déjà dans le CRM, mais l'enregistrement a échoué : rien n'a été gardé pour ce CV.", identite);
  }

  const complete = champsCompletes.length > 0 ? ` Complété : ${champsCompletes.join(", ")}.` : "";
  return range
    ? ligne(fichier.nom, "CV_ATTACHE", `Déjà dans le CRM : CV attaché à la fiche.${complete}`, { ...identite, champsCompletes })
    : ligne(fichier.nom, "DEJA_CONNU", `Déjà dans le CRM, avec un CV : le CV n'a pas été ajouté.${complete}`, { ...identite, champsCompletes });
}

/** Garde-fou de l'écran : un lot qui dépasse le plafond est refusé d'un bloc, avant toute lecture. */
export function refusDuLot(fichiers: readonly FichierRecu[]): string | null {
  if (fichiers.length === 0) return "Aucun CV dans ce lot.";
  if (fichiers.length > CV_PAR_LOT) return `Au plus ${CV_PAR_LOT} CV par lot.`;
  const total = fichiers.reduce((somme, fichier) => somme + fichier.tailleOctets, 0);
  return total > OCTETS_PAR_LOT ? "Ce lot dépasse 12 Mo : l'écran le découpe en lots plus petits." : null;
}

/**
 * Un LOT de quelques CV, tel que l'écran l'envoie : chacun par `importerUnCv`,
 * l'un après l'autre. Un refus qui vaut pour tout le lot (permission, choix,
 * taille) arrête AVANT la première lecture ; un échec de CV, lui, est une
 * ligne du bilan et le lot continue.
 */
export async function importerLotDeCv(
  entree: unknown,
  fichiers: readonly FichierRecu[],
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<LigneImportCv[]>> {
  const refus = exigerPermission(contexte, "RECRUTEMENT_IMPORTER");
  if (refus) return refus;
  const analyse = schemaImportCv.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const tropGros = refusDuLot(fichiers);
  if (tropGros) return echecEtat(tropGros);

  const lignes: LigneImportCv[] = [];
  for (const fichier of fichiers) {
    const resultat = await importerUnCv(analyse.data, fichier, contexte, maintenant);
    if (!resultat.succes) return resultat;
    lignes.push(resultat.donnees);
  }
  return reussite(lignes);
}
