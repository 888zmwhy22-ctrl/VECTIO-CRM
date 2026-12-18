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
 *  CV : il est NOMMÉ, le lot continue.
 *
 *  IMPORT ROBUSTE (18/12/2026, ré-import des ~436 CV de Louis) :
 *    · le NOM vient d'abord du NOM DU FICHIER (« NOM Prénom.ext »,
 *      `src/lib/cv/nom-du-fichier.ts`), le texte n'est qu'un secours ;
 *    · un CV illisible (scanné, protégé) crée quand même la fiche, CV attaché ;
 *      un faux « .pdf » qui est un vrai Word repasse le contrôle sous sa bonne
 *      extension ; un email lu invalide est ignoré ;
 *    · ZÉRO DOUBLON : une fiche est aussi retrouvée par le CV qu'elle porte
 *      déjà — même empreinte SHA-256, ou même nom de fichier — en plus des
 *      clés du lot 4. Ré-importer le paquet retrouve chaque fiche ;
 *    · une fiche retrouvée PAR SON FICHIER dont le nom ne partage aucun mot
 *      avec celui du fichier, et que personne n'a renommée à la main, prend
 *      le nom du fichier — la SEULE exception à la règle 5, journalisée.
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
import { lireProfil, typePieceDuProfil, type ProfilLu } from "@/lib/cv/profil";
import { AUCUN_CHAMP_LU, type ChampsLusDansLeCv } from "@/lib/cv/extraction";
import { nomDuFichier, nomsConcordent, variantesDuNomDeFichier, type NomLu } from "@/lib/cv/nom-du-fichier";
import { ajouterCompetences } from "@/lib/cv/extraction";
import { clesDeDedoublonnage, messageDoublon } from "@/lib/dedoublonnage";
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
  empreinteDuContenu,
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

/**
 * CRÉÉE : fiche nouvelle. CV_ATTACHE : fiche connue sans CV, qui le reçoit.
 * COMPLETEE : fiche connue (avec ce CV ou un autre) dont des champs vides, ou
 * le nom faux, ont été repris. DEJA_CONNU : rien à faire, ou rien de permis.
 */
export type IssueCv = "CREEE" | "CV_ATTACHE" | "COMPLETEE" | "DEJA_CONNU" | "ECHEC";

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
  /** « Centres d'intérêt → Jean Dupont » : le nom faux d'un premier import, réparé. */
  nomCorrige: string | null;
  /** Opposée au démarchage commercial : un avertissement, jamais un refus. */
  opposition: boolean;
  /** Les champs vides d'une fiche connue que le CV a remplis. */
  champsCompletes: string[];
};

/** Les champs qu'un CV peut compléter sur une fiche connue — vides seulement (règle 5). */
const CHAMPS_COMPLETABLES = ["titre", "localisation", "anneesExperience", "telephone", "linkedinUrl"] as const;

const LIBELLES_CHAMPS: Record<(typeof CHAMPS_COMPLETABLES)[number] | "competences" | "email", string> = {
  email: "email",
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
    nomCorrige: null,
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

/** Une adresse que la fiche accepterait : sinon ignorée, la fiche se crée quand même. */
const emailValide = (email: string | null): string | null => (email && z.email().safeParse(email).success ? email : null);

/**
 * La signature d'un fichier dit son vrai format : « DUPONT Jean.pdf » qui
 * est en réalité un Word renommé. On ne contourne JAMAIS le contrôle du
 * contenu (règle 37) : on le repasse avec la BONNE extension, et seulement
 * vers un format accepté.
 */
const SIGNATURES: { extension: string; octets: number[] }[] = [
  { extension: ".pdf", octets: [0x25, 0x50, 0x44, 0x46] },
  { extension: ".docx", octets: [0x50, 0x4b] },
  { extension: ".doc", octets: [0xd0, 0xcf, 0x11, 0xe0] },
  { extension: ".jpg", octets: [0xff, 0xd8, 0xff] },
  { extension: ".png", octets: [0x89, 0x50, 0x4e, 0x47] },
];

function avecLaBonneExtension(fichier: FichierRecu): FichierRecu | null {
  const contenu = fichier.contenu instanceof Uint8Array ? fichier.contenu : new Uint8Array(fichier.contenu);
  const vrai = SIGNATURES.find(({ octets }) => octets.every((octet, rang) => contenu[rang] === octet));
  if (!vrai) return null;
  const racine = fichier.nom.replace(/\.[a-z0-9]{1,5}$/i, "");
  const corrige = `${racine}${vrai.extension}`;
  return corrige === fichier.nom ? null : { ...fichier, nom: corrige, contenu };
}

/**
 * Les fiches qui portent DÉJÀ ce CV : même empreinte, ou même nom de fichier
 * (les CV du premier import n'ont pas d'empreinte). C'est ce qui rend l'import
 * IDEMPOTENT : ré-importer le paquet retrouve chaque fiche, y compris celles
 * nées sans email, téléphone ni profil. Toute la base, périmètre non compris
 * (règle 17) : la visibilité se juge ensuite.
 */
async function fichesDuMemeCv(nomsDeFichier: string[], empreinte: string): Promise<string[]> {
  const documents = await db.document.findMany({
    where: {
      candidatId: { not: null },
      supprimeLe: null,
      candidat: { supprimeLe: null },
      OR: [{ empreinteContenu: empreinte }, { nomFichier: { in: nomsDeFichier.flatMap(variantesDuNomDeFichier) } }],
    },
    select: { candidatId: true },
    orderBy: { creeLe: "asc" },
  });
  return [...new Set(documents.map((document) => document.candidatId as string))];
}

async function traiter(
  choix: z.infer<typeof schemaImportCv>,
  fichierRecu: FichierRecu,
  contexte: Contexte,
  maintenant: Date,
): Promise<LigneImportCv> {
  // Un faux « .pdf » qui est un vrai Word : repassé sous sa bonne extension.
  let fichier = fichierRecu;
  let verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) {
    const corrige = avecLaBonneExtension(fichierRecu);
    const reverifie = corrige ? verifierFichierDocument(corrige) : null;
    if (!corrige || !reverifie?.succes) return ligne(fichierRecu.nom, "ECHEC", verifie.message);
    fichier = corrige;
    verifie = reverifie;
  }
  const nomsDeFichier = [...new Set([fichierRecu.nom, fichier.nom])];
  const empreinte = empreinteDuContenu(verifie.donnees.contenu);

  // Un CV scanné ou illisible n'empêche plus rien : la fiche naît du nom du
  // fichier, avec son CV, et les champs du texte restent vides.
  const lecture = await lireTexteCv(verifie.donnees.contenu, verifie.donnees.extension);
  const lisible = lecture.issue === "LU";
  const profil: ProfilLu = lisible ? lireProfil(lecture.texte, maintenant) : { champs: AUCUN_CHAMP_LU, experiences: [], origine: "CV", posteActuel: null };
  const champs = { ...profil.champs, email: emailValide(profil.champs.email) };
  const emailIgnore = Boolean(profil.champs.email) && !champs.email;

  // LE NOM DU FICHIER D'ABORD (convention « NOM Prénom.ext ») ; le texte du
  // CV n'est qu'un secours — c'est lui qui a produit « Centres d'intérêt ».
  const duFichier = nomDuFichier(fichierRecu.nom, champs);
  const identite: NomLu | null = duFichier ?? (champs.prenom && champs.nom ? { prenom: champs.prenom, nom: champs.nom } : null);

  const sansEmail = !champs.email;
  const opposition = (await oppositionCommercialeDe(champs)) === "OUI";
  const drapeaux = { sansEmail, opposition };

  // 1. Le même fichier, déjà attaché à une fiche ?
  const parFichier = await fichesDuMemeCv(nomsDeFichier, empreinte);
  // 2. Les clés du lot 4 (email, téléphone, profil), telles quelles.
  const doublons = await chercherDoublonsCandidat(
    { email: champs.email, telephone: champs.telephone, linkedinUrl: champs.linkedinUrl },
    contexte,
  );
  if (!doublons.succes) return ligne(fichierRecu.nom, "ECHEC", doublons.message);
  const bloquantes = doublons.donnees.filter((correspondance) => correspondance.bloquant);

  if (parFichier.length > 0) {
    const parCle = new Set(bloquantes.flatMap((c) => (c.visible ? [c.id] : [])));
    const masquees = bloquantes.filter((c) => !c.visible).length;
    const autres = [...parCle].filter((id) => !parFichier.includes(id));
    const plusieurs = "Ce CV correspond à plusieurs fiches (même fichier, email, téléphone ou profil) : rien n'a été modifié, à trancher à la main.";
    if (parFichier.length > 1 || autres.length > 0) return ligne(fichierRecu.nom, "DEJA_CONNU", plusieurs, drapeaux);
    // Une clé chez une fiche masquée : si la fiche du fichier est visible,
    // ce sont deux personnes différentes ; sinon c'est peut-être la même, et
    // `completerUneFicheConnue` dira seulement qu'elle existe (règle 17).
    if (masquees > 0 && (await lireCandidatVisible(parFichier[0], contexte)).succes) {
      return ligne(fichierRecu.nom, "DEJA_CONNU", plusieurs, drapeaux);
    }
    return completerUneFicheConnue(parFichier[0], { parFichier: true, duFichier }, profil, champs, fichier, verifie.donnees, contexte, maintenant, drapeaux);
  }

  if (bloquantes.length > 0) {
    const premiere = bloquantes[0];
    // Une fiche qu'on ne voit pas : on dit qu'elle existe et qui la suit, rien
    // de plus (règle 17, audit I3). Rien n'est écrit dessus.
    if (!premiere.visible) return ligne(fichierRecu.nom, "DEJA_CONNU", messageDoublon(premiere), drapeaux);
    if (bloquantes.some((c) => !c.visible || c.id !== premiere.id)) {
      return ligne(fichierRecu.nom, "DEJA_CONNU", "Ce CV correspond à plusieurs fiches (email, téléphone ou profil) : rien n'a été modifié, à trancher à la main.", drapeaux);
    }
    return completerUneFicheConnue(premiere.id, { parFichier: false, duFichier }, profil, champs, fichier, verifie.donnees, contexte, maintenant, drapeaux);
  }

  if (!identite) {
    return ligne(fichierRecu.nom, "ECHEC", "Aucun nom ni dans le nom du fichier ni dans le CV : à saisir par le sourcing éclair (ou renommer le fichier « NOM Prénom »).", drapeaux);
  }

  // Une fiche NOUVELLE : la porte du sourcing éclair, issue « Créer la fiche ».
  const commun = {
    prenom: identite.prenom,
    nom: identite.nom,
    source: choix.source,
    // Vide : qui importe (règle 72) — absent, `preparerSourceEtSourcePar` le pose.
    ...(choix.sourceParId ? { sourceParId: choix.sourceParId } : {}),
    entite: choix.entite,
    statut: "",
    optOut: "false",
  };
  const complet = {
    issue: "FICHE",
    candidat: {
      ...commun,
      email: champs.email ?? "",
      telephone: champs.telephone ?? "",
      linkedinUrl: champs.linkedinUrl ?? "",
      titre: champs.titre ?? "",
      localisation: champs.localisation ?? "",
      anneesExperience: champs.anneesExperience ? String(champs.anneesExperience) : "",
      competences: champs.competences.join(", "),
    },
    experiences: profil.experiences.slice(0, EXPERIENCES_MAX_A_LA_CREATION).map((experience) => ({
      entreprise: experience.entreprise,
      role: experience.role ?? "",
      debut: experience.debut ?? "",
      fin: experience.fin ?? "",
    })),
  };
  let cree = await sourcerCandidat(complet, fichier, contexte, maintenant);
  let champsIgnores = false;
  // Un champ lu que la fiche refuse (un numéro, un lien, un intitulé trop
  // long) ne doit pas coûter le CV : on recrée avec le nom seul et l'email.
  if (!cree.succes && cree.code === "VALIDATION") {
    champsIgnores = true;
    cree = await sourcerCandidat({ issue: "FICHE", candidat: { ...commun, email: champs.email ?? "" }, experiences: [] }, fichier, contexte, maintenant);
  }
  if (!cree.succes) return ligne(fichierRecu.nom, "ECHEC", cree.message, drapeaux);

  const precisions = [
    duFichier ? "nom tiré du nom du fichier" : "nom lu dans le CV",
    lisible ? null : "texte du CV illisible (scanné ou protégé) : compétences et coordonnées à compléter",
    emailIgnore ? `email lu invalide, ignoré (« ${profil.champs.email} »)` : null,
    champsIgnores ? "certains champs lus étaient invalides et ont été ignorés" : null,
    fichier.nom !== fichierRecu.nom ? `fichier reconnu comme « ${fichier.nom.split(".").pop()} »` : null,
  ].filter(Boolean);
  return ligne(fichierRecu.nom, "CREEE", `Fiche créée avec son CV (${precisions.join(" ; ")}).`, {
    candidatId: cree.donnees.candidatId,
    nom: cree.donnees.nom,
    ...drapeaux,
  });
}

/**
 * Le nom d'une fiche a-t-il été changé À LA MAIN depuis sa création ? Une
 * modification de « prénom » ou « nom » au journal le dit : la réparation
 * n'y touche alors jamais.
 */
async function nomModifieALaMain(candidatId: string): Promise<boolean> {
  const traces = await db.journalModification.count({
    where: { objet: "CANDIDAT", objetId: candidatId, action: "MODIFICATION", champ: { in: ["prenom", "nom"] } },
  });
  return traces > 0;
}

async function completerUneFicheConnue(
  candidatId: string,
  reconnue: { parFichier: boolean; duFichier: NomLu | null },
  profil: ProfilLu,
  champs: ChampsLusDansLeCv,
  fichier: FichierRecu,
  verifie: Extract<ReturnType<typeof verifierFichierDocument>, { succes: true }>["donnees"],
  contexte: Contexte,
  maintenant: Date,
  drapeaux: { sansEmail: boolean; opposition: boolean },
): Promise<LigneImportCv> {
  const lu = await lireCandidatVisible(candidatId, contexte);
  if (!lu.succes) {
    // Règle 17 : une fiche qu'on ne voit pas n'est ni nommée ni touchée.
    return ligne(fichier.nom, "DEJA_CONNU", "Ce CV est déjà dans le CRM, sur une fiche que vous ne voyez pas : rien n'a été modifié.", drapeaux);
  }
  const actuel = lu.donnees;
  const identite = { candidatId: actuel.id, nom: nomComplet(actuel.prenom, actuel.nom), ...drapeaux };
  if (actuel.anonymiseLe) return ligne(fichier.nom, "DEJA_CONNU", echecFicheAnonymisee().message, identite);
  if (actuel.archiveLe) return ligne(fichier.nom, "DEJA_CONNU", echecFicheArchivee("Ce candidat est archivé").message, identite);

  // Seuls les champs VIDES (règle 5). Pour les clés (téléphone, profil),
  // le dédoublonnage vient de dire qu'elles n'appartiennent à personne d'autre.
  const complement: Partial<Candidat> = {};
  for (const champ of CHAMPS_COMPLETABLES) {
    const valeur = champs[champ];
    if (!estVide(valeur) && estVide(actuel[champ])) (complement as Record<string, unknown>)[champ] = valeur;
  }
  if (!estVide(champs.email) && estVide(actuel.email)) {
    // L'email aussi, s'il n'appartient à personne d'autre (le lot 4 l'a dit).
    complement.email = champs.email;
  }
  if (estVide(actuel.competences) && champs.competences.length > 0) {
    complement.competences = ajouterCompetences(null, champs.competences);
  }

  // RÉPARER LE PREMIER IMPORT — exception assumée à la règle 5 : une fiche
  // retrouvée PAR SON FICHIER, dont le nom ne partage aucun mot avec celui du
  // fichier (« Centres d'intérêt » pour « DUPONT Jean.pdf ») et que personne
  // n'a renommée à la main, prend le nom du fichier. Un nom qui partage un
  // mot a pu être tapé : on n'y touche pas.
  let nomCorrige: string | null = null;
  const duFichier = reconnue.duFichier;
  if (reconnue.parFichier && duFichier && !nomsConcordent(actuel, duFichier) && !(await nomModifieALaMain(actuel.id))) {
    complement.prenom = duFichier.prenom;
    complement.nom = duFichier.nom;
    nomCorrige = `${nomComplet(actuel.prenom, actuel.nom) || "(sans nom)"} → ${nomComplet(duFichier.prenom, duFichier.nom)}`;
  }

  if ("telephone" in complement || "linkedinUrl" in complement || "prenom" in complement) {
    const cles = clesDeDedoublonnage({ ...actuel, ...complement });
    complement.cleTelephone = cles.cleTelephone;
    complement.cleLinkedin = cles.cleLinkedin;
    complement.cleNom = cles.cleNom;
  }
  const champsCompletes = Object.keys(complement)
    .filter((champ): champ is keyof typeof LIBELLES_CHAMPS => champ in LIBELLES_CHAMPS)
    .map((champ) => LIBELLES_CHAMPS[champ]);

  const aDejaUnCv = (await db.document.count({ where: { candidatId: actuel.id, type: "CV", ...ACTIF, fichierEffaceLe: null } })) > 0;
  // Le fichier même est déjà sur la fiche : on ne le dépose pas une seconde fois.
  const memeFichierDejaLa = reconnue.parFichier;
  const attacher = !aDejaUnCv && !memeFichierDejaLa;
  if (!attacher && champsCompletes.length === 0 && !nomCorrige) {
    return ligne(fichier.nom, "DEJA_CONNU", "Déjà dans le CRM, avec ce CV : rien n'a été ajouté.", identite);
  }

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return ligne(fichier.nom, "DEJA_CONNU", `Déjà dans le CRM — ${refusDroit.message}`, identite);

  // Un export LinkedIn ne remplace pas un CV : sans CV il en tient lieu.
  const typePiece = typePieceDuProfil(profil.origine, aDejaUnCv);
  const documentId = attacher ? nouvelIdentifiantDocument() : null;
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

  const apres = { ...identite, nom: nomCorrige && duFichier ? nomComplet(duFichier.prenom, duFichier.nom) : identite.nom, champsCompletes, nomCorrige };
  const complete = champsCompletes.length > 0 ? ` Complété : ${champsCompletes.join(", ")}.` : "";
  const corrige = nomCorrige ? ` Nom corrigé : ${nomCorrige}.` : "";
  if (range) return ligne(fichier.nom, "CV_ATTACHE", `Déjà dans le CRM : CV attaché à la fiche.${complete}${corrige}`, apres);
  return ligne(fichier.nom, "COMPLETEE", `Déjà dans le CRM${memeFichierDejaLa ? ", avec ce CV" : ", avec un CV"}.${complete}${corrige}`, apres);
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
