/**
 * =============================================================================
 *  Service — Sourcing éclair (lot 10e)
 * =============================================================================
 *  Enchaîner le sourcing sans effort administratif, et sans perdre la
 *  traçabilité ISO 9001. Un champ, et trois issues :
 *
 *    · DÉJÀ CONNU : la fiche, son historique (échanges, entretiens, RT), son
 *      étape — et l'on note un échange ou l'on planifie l'EC ;
 *    · INCONNU, avec un échange réel (appel ou SMS) : la fiche naît au statut
 *      Sourcing / Préqual, avec son échange et son CV ;
 *    · INCONNU, avec un entretien : la fiche naît, passe en EC1 PAR LA RÈGLE
 *      ORDINAIRE (`manquesPourEtape`), et l'EC1 est enregistré — le tout en
 *      une transaction ;
 *    · INCONNU, sans échange (« Créer la fiche », 09/12/2026) : une
 *      candidature reçue, une cooptation. Le sourcing éclair est devenu LA
 *      porte de création d'un candidat (« + Nouveau candidat ») : la fiche
 *      naît comme pour un échange, sans échange ni « dernier contact » ;
 *    · « Pas de réponse : ne rien garder » N'APPELLE PAS CE SERVICE. Le CV n'a
 *      été lu qu'en mémoire (`lireCvPourSourcing` n'écrit rien) : il n'y a
 *      rien à effacer, parce que rien n'a été rangé.
 *
 *  Jusqu'au 09/12/2026, seuls les candidats avec un échange réel étaient
 *  enregistrés ici : l'ancien formulaire « Nouveau candidat » créait les
 *  autres. Il n'est plus accessible directement, d'où l'issue « FICHE ».
 *
 *  RIEN N'EST RÉÉCRIT ICI : le dédoublonnage est celui du lot 4
 *  (`chercherDoublonsCandidat`), les règles de passage celles de
 *  `recrutement.ts`, le rangement du CV celui de `documents.ts`, l'échange
 *  sur une fiche existante `creerActivite`, la tâche `creerTache`.
 * =============================================================================
 */

import { MESSAGE_NATIONALITE_A_PRECISER, nationaliteAPreciserRefusee } from "@/lib/nationalite";
import { preparerSourceEtSourcePar } from "@/lib/services/sources-candidat";
import { choisirSocieteDuCandidat } from "@/lib/services/societes";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtrePerimetrePositionnement, filtreVivier } from "@/lib/perimetre";
import { STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import {
  cleEmail,
  cleLinkedin,
  cleNom,
  clesDeDedoublonnage,
  cleTelephone,
  LIBELLES_MOTIFS,
  motifBloquant,
  messageDoublon,
  phraseDernierContact,
  phraseFicheMasquee,
  type CorrespondanceCandidat,
} from "@/lib/dedoublonnage";
import { lireTexteCv, type IssueLecture } from "@/lib/cv/lecture";
import { AUCUN_CHAMP_LU, ajouterCompetences, type ChampsLusDansLeCv } from "@/lib/cv/extraction";
import { lireProfil, typePieceDuProfil } from "@/lib/cv/profil";
import { proposerExperiences, type ExperienceProposee } from "@/lib/services/pre-remplissage";
import { preparerExperiencesDuNouveauCandidat } from "@/lib/services/experiences";
import { echeanceInformation } from "@/lib/information-rgpd";
import { etapeBusinessDe } from "@/lib/business";
import {
  ETAPES_POSITIONNEMENT,
  ETAPES_RECRUTEMENT,
  MOTIFS_REFUS,
  NIVEAUX_ENTRETIEN,
  STATUTS_CANDIDAT,
  etapeEntretien,
  libelle,
} from "@/lib/referentiels";
import { contientTexte, nomComplet, normaliser } from "@/lib/utils";
import {
  schemaCandidat,
  schemaEntretien,
  schemaPlanificationEntretien,
  schemaRechercheSourcing,
  schemaSourcing,
} from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";
import { personneVisible } from "@/lib/services/visibilite";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { chercherDoublonsCandidat, echecFicheAnonymisee, lireCandidatVisible } from "@/lib/services/candidats";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { ecrireEntretien, lireEtatRecrutement, manquesPourEtape } from "@/lib/services/recrutement";
import { manquesBloquants, messageManques } from "@/lib/manques";
import { creerActivite } from "@/lib/services/activites";
import { creerTache } from "@/lib/services/taches";
import {
  ecrireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  reserverNumeroCandidat,
  retirerFichierOrphelin,
  verifierFichierDocument,
  type FichierRecu,
} from "@/lib/services/documents";
import { signalerActivite } from "@/lib/signaux-activite";
import { oppositionCommercialeDe } from "@/lib/services/oppositions";
import { Prisma, type Candidat } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Ce qu'on montre d'un candidat déjà connu
// -----------------------------------------------------------------------------

export type EvenementHistorique = {
  date: Date;
  /** « Appel », « SMS », « EC1 », « RT »… */
  type: string;
  genre: "ECHANGE" | "ENTRETIEN" | "RT";
  par: string | null;
  detail: string;
};

export type CandidatConnu =
  | {
      visible: true;
      id: string;
      prenom: string;
      nom: string;
      titre: string | null;
      anneesExperience: number | null;
      typeContrat: string | null;
      localisation: string | null;
      etape: string;
      statut: string;
      /** « EC2 à planifier », « En process »… : ce qui attend, en clair. */
      situation: string;
      /** Le niveau d'EC à planifier, ou `null` s'il n'y en a pas. */
      ecAPlanifier: number | null;
      optOut: boolean;
      archive: boolean;
      suiviPar: string | null;
      historique: EvenementHistorique[];
      /** RT posés hors du périmètre de qui regarde : annoncés en nombre. */
      rtHorsPerimetre: number;
      motifs: string[];
    }
  | {
      /**
       * En mission hors du périmètre : on dit qu'il existe, et qui le suit —
       * rien d'autre, ni nom ni identifiant (audit I3, comme le vivier).
       */
      visible: false;
      suiviPar: string | null;
      motifs: string[];
    };

const HISTORIQUE_MAX = 12;

/**
 * Le niveau d'EC à planifier ensuite, ou `null`. Sourcing → EC1 ; un ECn
 * « go » → l'EC suivant ; un ECn sans entretien → cet ECn lui-même.
 */
export function ecAPlanifier(
  candidat: { etape: string; statut: string },
  avisParNiveau: ReadonlyMap<number, string>,
): number | null {
  if (candidat.statut !== "EN_PROCESS") return null;
  if (candidat.etape === "SOURCING") return 1;
  const ec = /^EC(\d)$/.exec(candidat.etape);
  if (!ec) return null;
  const niveau = Number(ec[1]);
  const avis = avisParNiveau.get(niveau);
  if (!avis) return niveau;
  if (avis === "GO" && niveau < NIVEAUX_ENTRETIEN) return niveau + 1;
  return null;
}

function situationDe(candidat: { etape: string; statut: string }, aPlanifier: number | null): string {
  if (aPlanifier) return `EC${aPlanifier} à planifier`;
  if (candidat.statut !== "EN_PROCESS") return libelle(STATUTS_CANDIDAT, candidat.statut);
  return libelle(ETAPES_RECRUTEMENT, candidat.etape);
}

const nomDe = (personne: { prenom: string; nom: string } | null | undefined) =>
  personne ? nomComplet(personne.prenom, personne.nom) : null;

/** La fiche d'un candidat déjà connu, telle que le bandeau « Déjà dans le CRM » la montre. */
async function decrireCandidatConnu(
  id: string,
  motifs: string[],
  contexte: Contexte,
): Promise<CandidatConnu | null> {
  const [candidat, perimetre] = await Promise.all([
    db.candidat.findUnique({
      where: { id },
      include: {
        proprietaire: { select: { prenom: true, nom: true } },
        missions: {
          where: { statut: { in: [...STATUTS_MISSION_ACTIFS] } },
          select: { proprietaireId: true, entite: true, compteId: true },
        },
        activites: {
          where: { ...ACTIF, type: { not: "NOTE" } },
          orderBy: { dateActivite: "desc" },
          take: HISTORIQUE_MAX,
          select: {
            type: true,
            sujet: true,
            compteRendu: true,
            dateActivite: true,
            auteur: { select: { prenom: true, nom: true } },
          },
        },
        entretiens: {
          where: ACTIF,
          orderBy: { dateEntretien: "asc" },
          select: {
            niveau: true,
            avis: true,
            compteRendu: true,
            dateEntretien: true,
            intervieweur: { select: { prenom: true, nom: true } },
          },
        },
      },
    }),
    perimetreDe(contexte),
  ]);
  if (!candidat || candidat.anonymiseLe) return null;

  const suiviPar = nomDe(candidat.proprietaire);
  if (!personneVisible(contexte, perimetre, candidat, candidat.missions)) {
    return { visible: false, suiviPar, motifs };
  }

  // Les RT sont cloisonnés (règle 17) : ceux qu'on ne voit pas sont COMPTÉS.
  const [positionnements, totalRt] = await Promise.all([
    db.positionnement.findMany({
      where: { candidatId: id, ...ACTIF, ...filtrePerimetrePositionnement(perimetre) },
      orderBy: { creeLe: "desc" },
      take: HISTORIQUE_MAX,
      select: {
        creeLe: true,
        rtLe: true,
        etape: true,
        motifRefus: true,
        proprietaire: { select: { prenom: true, nom: true } },
        besoin: { select: { titre: true, compte: { select: { nom: true } } } },
      },
    }),
    db.positionnement.count({ where: { candidatId: id, ...ACTIF } }),
  ]);

  const avisParNiveau = new Map<number, string>();
  for (const entretien of candidat.entretiens) avisParNiveau.set(entretien.niveau, entretien.avis);
  const aPlanifier = ecAPlanifier(candidat, avisParNiveau);

  const historique: EvenementHistorique[] = [
    ...candidat.activites.map((activite) => ({
      date: activite.dateActivite,
      type: activite.type === "SMS" ? "SMS" : activite.type === "APPEL" ? "Appel" : activite.type === "ENTRETIEN" ? "Entretien" : activite.type === "EMAIL" ? "Email" : "Échange",
      genre: "ECHANGE" as const,
      par: nomDe(activite.auteur),
      detail: activite.compteRendu?.trim() || activite.sujet,
    })),
    ...candidat.entretiens.map((entretien) => ({
      date: entretien.dateEntretien,
      type: `EC${entretien.niveau}`,
      genre: "ENTRETIEN" as const,
      par: nomDe(entretien.intervieweur),
      detail: `avis ${entretien.avis === "GO" ? "GO" : "NO GO"} · ${entretien.compteRendu}`,
    })),
    ...positionnements.map((positionnement) => ({
      date: positionnement.rtLe ?? positionnement.creeLe,
      type: positionnement.etape === "SHOOTE" ? "CV envoyé" : "RT",
      genre: "RT" as const,
      par: nomDe(positionnement.proprietaire),
      detail: `${positionnement.besoin.titre} chez ${positionnement.besoin.compte.nom} · ${libelle(ETAPES_POSITIONNEMENT, positionnement.etape)}${
        positionnement.motifRefus ? ` (${libelle(MOTIFS_REFUS, positionnement.motifRefus).toLowerCase()})` : ""
      }`,
    })),
  ]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(-HISTORIQUE_MAX);

  return {
    visible: true,
    id,
    prenom: candidat.prenom,
    nom: candidat.nom,
    titre: candidat.titre,
    anneesExperience: candidat.anneesExperience,
    typeContrat: candidat.typeContrat,
    localisation: candidat.localisation,
    etape: candidat.etape,
    statut: candidat.statut,
    situation: situationDe(candidat, aPlanifier),
    ecAPlanifier: aPlanifier,
    optOut: candidat.optOut,
    archive: candidat.archiveLe !== null,
    suiviPar,
    historique,
    rtHorsPerimetre: totalRt - positionnements.length,
    motifs,
  };
}

// -----------------------------------------------------------------------------
//  Le champ unique : chercher dans tout le vivier du groupe
// -----------------------------------------------------------------------------

export type GenreSaisie = "VIDE" | "EMAIL" | "TELEPHONE" | "LINKEDIN" | "NOM";

/**
 * Ce qu'on a tapé : un email, un téléphone, un profil LinkedIn, ou un nom.
 * Fonction pure. Un numéro se reconnaît à ses chiffres (au moins huit) —
 * « 06 12 34 56 78 » comme « +33 6 12… ».
 */
export function genreDeSaisie(saisie: string): GenreSaisie {
  const texte = saisie.trim();
  if (texte.length < 2) return "VIDE";
  if (texte.includes("@")) return "EMAIL";
  if (/linkedin\.com\//i.test(texte)) return "LINKEDIN";
  if (/^[+\d\s().-]+$/.test(texte) && cleTelephone(texte)) return "TELEPHONE";
  return "NOM";
}

const RESULTATS_MAX = 6;

/**
 * La recherche instantanée du sourcing, dans TOUT le vivier — fiches
 * archivées comprises (« ne recréez pas, restaurez ») —, parce que c'est elle
 * qui empêche d'appeler deux fois la même personne. TOLÉRANTE par
 * construction : elle cherche par les CLÉS du dédoublonnage, jamais par la
 * valeur saisie.
 *
 *   · email : `cleEmail`, sans tenir compte de la casse ;
 *   · téléphone : `cleTelephone` (« 06 12… », « +33 6… », « 0033… ») ;
 *   · nom : chaque mot, sans accents ni majuscules, dans `cleNom` — « elodie
 *     MARTIN » trouve « Élodie Martin », dans n'importe quel ordre.
 */
export async function rechercherDansLeVivier(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ genre: GenreSaisie; candidats: CandidatConnu[] }>> {
  const analyse = schemaRechercheSourcing.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const saisie = analyse.data.saisie;
  const genre = genreDeSaisie(saisie);
  if (genre === "VIDE") return reussite({ genre, candidats: [] });

  let clause: Prisma.CandidatWhereInput | null = null;
  let motif = "";
  if (genre === "EMAIL") {
    const cle = cleEmail(saisie);
    // Une adresse encore incomplète (« jean.dupont@ ») cherche ce qui commence pareil.
    clause = cle
      ? { email: { equals: cle, mode: "insensitive" } }
      : { email: { startsWith: saisie.trim().toLowerCase(), mode: "insensitive" } };
    motif = LIBELLES_MOTIFS.EMAIL;
  } else if (genre === "TELEPHONE") {
    clause = { cleTelephone: cleTelephone(saisie) };
    motif = LIBELLES_MOTIFS.TELEPHONE;
  } else if (genre === "LINKEDIN") {
    const cle = cleLinkedin(saisie);
    clause = cle ? { cleLinkedin: cle } : null;
    motif = LIBELLES_MOTIFS.LINKEDIN;
  } else {
    const mots = cleNom(saisie, "").split(" ").filter((mot) => mot.length >= 2);
    clause = mots.length > 0 ? { AND: mots.map((mot) => ({ cleNom: contientTexte(mot) })) } : null;
    motif = "nom approchant";
  }
  if (!clause) return reussite({ genre, candidats: [] });

  const trouves = await db.candidat.findMany({
    where: { ...clause, anonymiseLe: null },
    orderBy: [{ archiveLe: { sort: "asc", nulls: "first" } }, { modifieLe: "desc" }],
    take: RESULTATS_MAX,
    select: { id: true },
  });

  const candidats = (
    await Promise.all(trouves.map((trouve) => decrireCandidatConnu(trouve.id, [motif], contexte)))
  ).filter((candidat): candidat is CandidatConnu => candidat !== null);

  return reussite({ genre, candidats });
}

// -----------------------------------------------------------------------------
//  Lire un CV glissé — sans rien écrire
// -----------------------------------------------------------------------------

export type LectureCv = {
  issue: IssueLecture;
  champs: ChampsLusDansLeCv;
  /** Une fiche qui partage un email, un téléphone ou un LinkedIn : c'est elle. */
  connu: CandidatConnu | null;
  /** Même prénom et nom seulement : un homonyme possible, qui n'empêche rien. */
  /** `id` vide : un homonyme qu'on ne voit pas — ni lien, ni nom (audit I3). */
  homonymes: { id: string | null; nom: string; phrase: string }[];
  /** Opposée au démarchage commercial : un AVERTISSEMENT, jamais un refus (lot « Pré-remplissage »). */
  opposition: "OUI" | "NON" | "INCONNU";
  /** Le parcours lu, à garder ou non (09/12/2026 : comme l'ancien formulaire de création). */
  experiences: ExperienceProposee[];
};

/** Une correspondance bloquante, décrite pour le bandeau « Déjà dans le CRM ». */
async function decrireCorrespondance(
  correspondance: CorrespondanceCandidat,
  contexte: Contexte,
): Promise<CandidatConnu | null> {
  const motifs = correspondance.motifs.filter(motifBloquant).map((motif) => LIBELLES_MOTIFS[motif]);
  if (!correspondance.visible) return { visible: false, suiviPar: correspondance.responsable, motifs };
  return decrireCandidatConnu(correspondance.id, motifs, contexte);
}

/**
 * Lit un CV EN MÉMOIRE, en tire des champs proposés, et cherche aussitôt si la
 * personne est déjà connue. N'ÉCRIT RIEN, nulle part : ni base, ni disque, ni
 * journal — c'est la garantie de « Pas de réponse : ne rien garder ».
 */
export async function lireCvPourSourcing(
  fichier: FichierRecu,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<LectureCv>> {
  const refus = exigerDroit(contexte, "creer", "CANDIDAT");
  if (refus) return refus;

  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;

  const { issue, texte } = await lireTexteCv(verifie.donnees.contenu, verifie.donnees.extension);
  // La même lecture que la création d'une fiche (lot « Pré-remplissage ») :
  // un export LinkedIn s'y lit par sa forme fixe, un CV par ses règles.
  const profil = issue === "LU" ? lireProfil(texte, maintenant) : null;
  const champs = profil ? profil.champs : { ...AUCUN_CHAMP_LU };

  const doublons = await chercherDoublonsCandidat(
    {
      email: champs.email,
      telephone: champs.telephone,
      linkedinUrl: champs.linkedinUrl,
      prenom: champs.prenom,
      nom: champs.nom,
    },
    contexte,
  );
  const correspondances: CorrespondanceCandidat[] = doublons.succes ? doublons.donnees : [];
  const bloquante = correspondances.find((correspondance) => correspondance.bloquant);

  return reussite({
    issue,
    champs,
    opposition: await oppositionCommercialeDe(champs),
    experiences: await proposerExperiences(profil?.experiences ?? [], contexte),
    connu: bloquante ? await decrireCorrespondance(bloquante, contexte) : null,
    homonymes: correspondances
      .filter((correspondance) => !correspondance.bloquant)
      .map((correspondance) =>
        correspondance.visible
          ? {
              id: correspondance.id,
              nom: nomComplet(correspondance.prenom, correspondance.nom),
              phrase: phraseDernierContact(correspondance),
            }
          : { id: null, nom: "Une personne de ce nom", phrase: phraseFicheMasquee(correspondance) },
      ),
  });
}

// -----------------------------------------------------------------------------
//  Enregistrer un nouveau candidat : échange, ou entretien
// -----------------------------------------------------------------------------

export type BilanSourcing = {
  candidatId: string;
  nom: string;
  issue: "ECHANGE" | "ENTRETIEN" | "FICHE";
  etape: string;
  statut: string;
  cvRange: boolean;
  /** L'échéance de l'information RGPD (article 14), pour l'aperçu qui suit. */
  informationAvantLe: Date | null;
};

function estDoublonEnBase(erreur: unknown): boolean {
  return erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === "P2002";
}

/**
 * Crée le candidat sourcé, avec son échange ou son EC1, son CV et le journal,
 * en UNE transaction.
 *
 * Le CV est rangé AVANT la transaction (le stockage n'en fait pas partie),
 * sous des identifiants générés ici ; si la transaction échoue, il est
 * effacé aussitôt — l'exception prévue par la règle 16 pour un dépôt raté.
 */
export async function sourcerCandidat(
  entree: unknown,
  fichier: FichierRecu | null,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<BilanSourcing>> {
  const analyse = schemaSourcing.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { issue, typeEchange, noteEchange } = analyse.data;

  const analyseCandidat = schemaCandidat.safeParse(analyse.data.candidat);
  if (!analyseCandidat.success) return echecValidation(analyseCandidat.error);
  const {
    optOut: _optOut,
    statut: _statut,
    source,
    leviers,
    sourceParId,
    coopteParUtilisateurId,
    coopteParCandidatId,
    coopteParNom,
    entite: entiteDemandee,
    ...fiche
  } = analyseCandidat.data;

  // RGPD : la source est obligatoire ici — c'est elle que l'email
  // d'information annonce à la personne (« Source des données : LinkedIn »).
  if (!source) {
    return echec("Indiquez d'où vient ce candidat : c'est une mention obligatoire de l'information RGPD.", {
      source: ["D'où vient ce candidat ?"],
    });
  }

  const refusDroit = exigerDroit(contexte, "creer", "CANDIDAT");
  if (refusDroit) return refusDroit;
  if (nationaliteAPreciserRefusee(fiche.nationaliteCategorie, null)) {
    return echec(MESSAGE_NATIONALITE_A_PRECISER, { nationaliteCategorie: ["Choisissez Française, UE ou Hors UE."] });
  }

  // 09/12/2026 : une source active de la table, « Sourcé par » = qui source.
  const sourcing = await preparerSourceEtSourcePar(
    { source, sourceParId, coopteParUtilisateurId, coopteParCandidatId, coopteParNom },
    null,
    contexte,
  );
  if (!sourcing.succes) return sourcing;

  // 11/12/2026 : la société qui porte le candidat. Le sourcing éclair est un
  // ÉCRAN : qui a plusieurs sociétés la choisit, qui n'en a qu'une la reçoit.
  const societe = await choisirSocieteDuCandidat(entiteDemandee, contexte, { exigee: true });
  if (!societe.succes) return societe;

  // L'entretien est validé AVANT toute écriture, avec ses propres règles.
  const entretien =
    issue === "ENTRETIEN"
      ? schemaEntretien.safeParse({
          intervieweurId: contexte.utilisateurId,
          // Par défaut, l'entretien a lieu maintenant ; une date ISO se lit
          // en heure locale comme celle d'un `datetime-local`.
          dateEntretien: maintenant.toISOString(),
          ...analyse.data.entretien,
          niveau: 1,
        })
      : null;
  if (entretien && !entretien.success) return echecValidation(entretien.error);
  if (entretien) {
    const refusEntretien = exigerDroit(contexte, "creer", "ENTRETIEN");
    if (refusEntretien) return refusEntretien;
  }

  const verifie = fichier ? verifierFichierDocument(fichier) : null;
  if (verifie && !verifie.succes) return verifie;

  // Le parcours lu dans le CV et gardé à l'écran : vérifié AVANT toute
  // écriture, écrit dans la transaction — comme l'ancien formulaire.
  const parcours = await preparerExperiencesDuNouveauCandidat(analyse.data.experiences);
  if (!parcours.succes) return parcours;

  // L'ENTRÉE EN EC1 SUIT LA RÈGLE ORDINAIRE, vérifiée sur ce qui sera écrit :
  // CV, disponibilité, autorisation de travail, prétention, levier, ville.
  if (entretien) {
    const manques = manquesPourEtape(
      {
        candidat: {
          ...fiche,
          delaiDisponibilite: fiche.delaiDisponibilite ?? null,
          propositionContrat: null,
          propositionSalaireCentimes: null,
          propositionTjm: null,
        },
        leviers,
        documents: new Set(verifie ? ["CV"] : []),
        avisParNiveau: new Map(),
      },
      "EC1",
      maintenant,
    );
    // Le candidat n'existe pas encore : ses manques sont les champs mêmes du
    // formulaire de sourcing, qu'on complète là où l'on est déjà.
    // Lot S3 : les rappels ne retiennent pas l'entretien ; ils reviennent
    // dans « À compléter » une fois la fiche créée.
    const bloquants = manquesBloquants(manques);
    if (bloquants.length > 0) return echec(messageManques("Pour enregistrer l'entretien (EC1)", bloquants));
  }

  // Le dédoublonnage du lot 4, tel quel : une clé qui n'appartient qu'à une
  // personne refuse la création, et nomme qui l'a déjà contactée.
  const doublons = await chercherDoublonsCandidat(
    { email: fiche.email, telephone: fiche.telephone, linkedinUrl: fiche.linkedinUrl },
    contexte,
  );
  if (!doublons.succes) return doublons;
  const doublon = doublons.donnees.find((correspondance) => correspondance.bloquant);
  if (doublon) return echec(messageDoublon(doublon));

  const candidatId = randomUUID().replaceAll("-", "");
  const documentId = verifie ? nouvelIdentifiantDocument() : null;
  // Lot 11a : la référence est réservée avant le dépôt, que le dossier porte.
  const numero = verifie && documentId ? await reserverNumeroCandidat() : null;
  const range =
    verifie && documentId && numero
      ? await rangerFichierCandidat(
          { id: candidatId, prenom: fiche.prenom, nom: fiche.nom, numero },
          documentId,
          verifie.donnees,
          { type: "CV" },
          contexte,
          maintenant,
        )
      : null;

  try {
    const bilan = await db.$transaction(async (transaction) => {
      let candidat: Candidat = await transaction.candidat.create({
        data: {
          ...fiche,
          ...clesDeDedoublonnage(fiche),
          id: candidatId,
          entite: societe.donnees,
          ...(numero ? { numero } : {}),
          leviers: { create: leviers.map((levier) => ({ levier })) },
          ...sourcing.donnees,
          etape: "SOURCING",
          statut: "EN_PROCESS",
          optOut: false,
          dateCollecte: maintenant,
          // 29/12/2026 : le délai de disponibilité part du jour du sourcing.
          delaiDisponibilitePoseLe: fiche.delaiDisponibilite ? maintenant : null,
          // Une fiche créée sans échange n'a pas de « dernier contact ».
          dernierContactLe: issue === "FICHE" ? null : maintenant,
          // Article 14 : l'information est due dans le mois. L'échéance n'est
          // posée qu'ici, par le sourcing — l'historique n'est pas touché.
          informationRgpdAvantLe: echeanceInformation(maintenant),
          proprietaireId: fiche.proprietaireId ?? contexte.utilisateurId,
        },
      });
      await journaliserCreation(transaction, "CANDIDAT", candidat.id, contexte);
      await parcours.donnees(transaction, candidatId, contexte);

      if (verifie && documentId && range) {
        await ecrireDocument(
          transaction,
          { documentId, candidatId, missionId: null, type: "CV", fichier: verifie.donnees, range },
          contexte,
          maintenant,
        );
      }

      if (issue === "ECHANGE") {
        const activite = await transaction.activite.create({
          data: {
            type: typeEchange,
            sens: "SORTANT",
            sujet: typeEchange === "SMS" ? "Sourcing · SMS" : "Sourcing · appel",
            compteRendu: noteEchange,
            dateActivite: maintenant,
            candidatId,
            auteurId: contexte.utilisateurId,
            // Sur un candidat, un échange n'est jamais une marche de
            // l'entonnoir business : la règle le dit, on la rappelle.
            etapeBusiness: etapeBusinessDe({ type: typeEchange, sens: "SORTANT", compteClient: false, surUnCandidat: true }),
          },
        });
        await journaliserCreation(transaction, "ACTIVITE", activite.id, contexte);
      }

      if (entretien?.success) {
        const passe = await transaction.candidat.update({
          where: { id: candidatId },
          data: { etape: etapeEntretien(1) },
        });
        await journaliserModification(transaction, "CANDIDAT", candidatId, candidat, passe, contexte);
        await ecrireEntretien(transaction, passe, entretien.data, contexte);
        candidat = await transaction.candidat.findUniqueOrThrow({ where: { id: candidatId } });
      }

      return {
        candidatId,
        nom: nomComplet(candidat.prenom, candidat.nom),
        issue,
        etape: candidat.etape,
        statut: candidat.statut,
        cvRange: Boolean(range),
        informationAvantLe: candidat.informationRgpdAvantLe,
      };
    });
    signalerActivite();
    return reussite(bilan);
  } catch (erreur) {
    if (range) await retirerFichierOrphelin(range.cle);
    if (estDoublonEnBase(erreur)) {
      return echec(
        "Un candidat avec cet email, ce téléphone ou ce profil LinkedIn vient d'être enregistré par quelqu'un d'autre. Relancez la recherche pour le retrouver.",
      );
    }
    throw erreur;
  }
}

// -----------------------------------------------------------------------------
//  Sur un candidat déjà connu
// -----------------------------------------------------------------------------

/** Le refus commun : un candidat opposé au démarchage ne se relance pas (règle 4). */
function refusOpposition(candidat: { optOut: boolean }) {
  return candidat.optOut
    ? echec("Ce candidat s'est opposé au démarchage : on ne le relance pas, et on ne planifie rien avec lui.")
    : null;
}

/** « Noter un échange » : `creerActivite`, après le refus d'opposition. */
export async function noterEchangeSourcing(
  candidatId: string,
  entree: { typeEchange?: unknown; note?: unknown },
  contexte: Contexte,
  maintenant: Date = new Date(),
) {
  const lu = await lireCandidatVisible(candidatId, contexte);
  if (!lu.succes) return lu;
  const refus = refusOpposition(lu.donnees);
  if (refus) return refus;

  const type = entree.typeEchange === "SMS" ? "SMS" : "APPEL";
  const note = typeof entree.note === "string" ? entree.note : null;
  const resultat = await creerActivite(
    {
      type,
      sens: "SORTANT",
      sujet: type === "SMS" ? "SMS" : "Appel",
      compteRendu: note,
      // Le schéma lit un TEXTE de date (champ de formulaire, API) : un objet
      // `Date` était refusé, et « Noter un échange » échouait toujours
      // (corrigé le 10/12/2026, vu à l'écran de la liste des candidats).
      dateActivite: maintenant.toISOString(),
      candidatId,
    },
    contexte,
  );
  return resultat;
}

/**
 * « Planifier l'EC » : une TÂCHE datée, pour qui mènera l'entretien. L'EC
 * lui-même ne s'enregistre qu'une fois mené, avec son compte rendu et son
 * avis — une date prévue n'est pas un entretien.
 */
export async function planifierEntretienSourcing(
  candidatId: string,
  entree: unknown,
  contexte: Contexte,
) {
  const analyse = schemaPlanificationEntretien.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lu = await lireCandidatVisible(candidatId, contexte);
  if (!lu.succes) return lu;
  const candidat = lu.donnees;
  const refus = refusOpposition(candidat);
  if (refus) return refus;
  if (candidat.anonymiseLe) return echecFicheAnonymisee();
  if (candidat.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const etat = await lireEtatRecrutement(candidatId);
  const niveau = etat ? ecAPlanifier(candidat, etat.avisParNiveau) : null;
  if (!niveau) {
    return echec(
      candidat.statut === "EN_PROCESS"
        ? "Aucun entretien n'est à planifier à cette étape du processus."
        : "Ce candidat n'est plus en process : remettez-le « En process » depuis sa fiche avant de planifier un entretien.",
    );
  }

  return creerTache(
    {
      titre: `EC${niveau} de ${nomComplet(candidat.prenom, candidat.nom)}`,
      description: `Entretien à mener. Le passage en EC${niveau} se fait depuis la fiche, où ses conditions sont vérifiées.`,
      // La saisie BRUTE : `creerTache` la revalide avec son propre schéma.
      echeanceLe: (entree as { echeanceLe: string }).echeanceLe,
      candidatId,
      assigneAId: analyse.data.assigneAId ?? contexte.utilisateurId,
    },
    contexte,
  );
}

/**
 * Un CV glissé pour un candidat DÉJÀ CONNU : il rejoint son dossier, et les
 * compétences détectées S'AJOUTENT à celles de la fiche — jamais elles ne les
 * remplacent (`ajouterCompetences`). Une transaction, comme le reste.
 */
export async function joindreCvSourcing(
  candidatId: string,
  fichier: FichierRecu,
  competencesDetectees: readonly string[],
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ competencesAjoutees: string[]; typePiece: "CV" | "PROFIL_LINKEDIN" }>> {
  const refusDroit = exigerDroit(contexte, "creer", "DOCUMENT");
  if (refusDroit) return refusDroit;

  const lu = await lireCandidatVisible(candidatId, contexte);
  if (!lu.succes) return lu;
  const actuel = lu.donnees;
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;

  // Un export LinkedIn ne remplace pas le CV déjà là : il se range à côté,
  // en « Profil LinkedIn » (décision de Louis du 02/12/2026).
  const lecture = await lireTexteCv(verifie.donnees.contenu, verifie.donnees.extension);
  const origine = lecture.issue === "LU" ? lireProfil(lecture.texte, maintenant).origine : "CV";
  const aDejaUnCv =
    (await db.document.count({ where: { candidatId, type: "CV", ...ACTIF, fichierEffaceLe: null } })) > 0;
  const typePiece = typePieceDuProfil(origine, aDejaUnCv);

  const competences = ajouterCompetences(actuel.competences, competencesDetectees);
  const avant = normaliser(actuel.competences ?? "");
  const ajoutees = competencesDetectees.filter((libelleCompetence) => !avant.includes(normaliser(libelleCompetence)));

  const documentId = nouvelIdentifiantDocument();
  const range = await rangerFichierCandidat(actuel, documentId, verifie.donnees, { type: typePiece }, contexte, maintenant);
  try {
    await db.$transaction(async (transaction) => {
      await ecrireDocument(
        transaction,
        { documentId, candidatId, missionId: null, type: typePiece, fichier: verifie.donnees, range },
        contexte,
      );
      if (competences !== actuel.competences) {
        const modifie = await transaction.candidat.update({ where: { id: candidatId }, data: { competences } });
        await journaliserModification(transaction, "CANDIDAT", candidatId, actuel, modifie, contexte);
      }
    });
  } catch (erreur) {
    await retirerFichierOrphelin(range.cle);
    throw erreur;
  }
  return reussite({ competencesAjoutees: competences === actuel.competences ? [] : ajoutees, typePiece });
}

// -----------------------------------------------------------------------------
//  La colonne de droite
// -----------------------------------------------------------------------------

/**
 * « Sourcés récemment » : les candidats que l'équipe de qui regarde a fait
 * entrer dans le vivier, du plus récent au plus ancien. Hors imports : un
 * fichier repris n'est pas du sourcing.
 */
export async function listerSourcesRecemment(contexte: Contexte, nombre = 8) {
  const perimetre = await perimetreDe(contexte);
  const equipe = perimetre.total ? {} : { proprietaireId: { in: [...perimetre.utilisateurIds] } };
  return db.candidat.findMany({
    where: {
      ...ACTIF,
      anonymiseLe: null,
      source: { not: "IMPORT_EXCEL" },
      ...equipe,
      ...filtreVivier(perimetre),
    },
    orderBy: { creeLe: "desc" },
    take: nombre,
    select: {
      id: true,
      prenom: true,
      nom: true,
      titre: true,
      typeContrat: true,
      etape: true,
      statut: true,
      creeLe: true,
      proprietaireId: true,
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });
}
