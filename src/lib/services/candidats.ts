/**
 * =============================================================================
 *  Service — Candidats
 * =============================================================================
 *  Un candidat ne se supprime jamais : il s'archive (voir `archivage.ts`), et
 *  ses données personnelles ne disparaissent que par l'anonymisation que
 *  décide un administrateur (voir `rgpd-candidats.ts`).
 *
 *  DÉDOUBLONNAGE — la règle choisie avec le propriétaire du projet :
 *    - même email, même téléphone ou même profil LinkedIn : la saisie est
 *      REFUSÉE, car ces clés n'appartiennent qu'à une personne ;
 *    - même prénom et nom seulement : simple AVERTISSEMENT, deux homonymes
 *      existent.
 *  Le formulaire interroge `chercherDoublonsCandidat` pendant la saisie, pour
 *  que l'alerte arrive AVANT l'enregistrement ; le refus ci-dessous est le
 *  filet de sécurité qui vaut aussi pour l'API et l'assistant IA.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import {
  cleNom,
  clesDeDedoublonnage,
  cleTelephone,
  cleLinkedin,
  LIBELLES_MOTIFS,
  motifBloquant,
  phraseDernierContact,
  type CorrespondanceCandidat,
  type MotifRapprochement,
} from "@/lib/dedoublonnage";
import { nomComplet } from "@/lib/utils";
import { LEVIERS, libelle } from "@/lib/referentiels";
import {
  schemaCandidat,
  schemaRechercheDoublons,
  schemaStatutCandidat,
} from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { changerArchivage, echecFicheArchivee } from "@/lib/services/archivage";
import { calculerDateOptOut } from "@/lib/services/contacts";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { Prisma, type Candidat } from "@/generated/prisma/client";

/**
 * Les leviers, en texte : « Salaire, Télétravail ». C'est sous cette forme
 * qu'ils passent au journal — ils vivent dans une table de liaison, que le
 * journal ne sait pas comparer seule.
 */
export function texteLeviers(leviers: readonly string[]): string | null {
  if (leviers.length === 0) return null;
  return [...leviers]
    .sort()
    .map((levier) => libelle(LEVIERS, levier))
    .join(", ");
}

/** Refus d'écrire sur une fiche dont les données personnelles ont été effacées. */
export function echecFicheAnonymisee(): EchecService {
  return echec(
    "Ce candidat a été anonymisé : sa fiche ne peut plus être modifiée. Pour le suivre à nouveau, créez une nouvelle fiche.",
  );
}

// -----------------------------------------------------------------------------
//  Recherche de doublons
// -----------------------------------------------------------------------------

type Criteres = {
  email: string | null;
  cleTelephone: string | null;
  cleLinkedin: string | null;
  /** Vide quand le prénom ou le nom manque : un nom partiel ne prouve rien. */
  cleNom: string | null;
};

/** Au-delà, la liste n'aide plus à décider : on en montre les premières. */
const CORRESPONDANCES_MAX = 5;

async function trouverCorrespondances(
  criteres: Criteres,
  idExclu?: string | null,
): Promise<CorrespondanceCandidat[]> {
  const conditions: Prisma.CandidatWhereInput[] = [];
  if (criteres.email) conditions.push({ email: criteres.email });
  if (criteres.cleTelephone) conditions.push({ cleTelephone: criteres.cleTelephone });
  if (criteres.cleLinkedin) conditions.push({ cleLinkedin: criteres.cleLinkedin });
  if (criteres.cleNom) conditions.push({ cleNom: criteres.cleNom });
  if (conditions.length === 0) return [];

  const fiches = await db.candidat.findMany({
    where: {
      OR: conditions,
      // Les fiches ARCHIVÉES sont incluses, à dessein : elles sont la raison
      // d'être du dédoublonnage (« ne recréez pas, restaurez »). Les fiches
      // anonymisées, elles, ne portent plus rien qui puisse correspondre.
      anonymiseLe: null,
      ...(idExclu ? { id: { not: idExclu } } : {}),
    },
    take: CORRESPONDANCES_MAX,
    orderBy: { creeLe: "asc" },
    select: {
      id: true,
      prenom: true,
      nom: true,
      email: true,
      cleTelephone: true,
      cleLinkedin: true,
      cleNom: true,
      archiveLe: true,
      optOut: true,
      creeLe: true,
      dernierContactLe: true,
      proprietaire: { select: { prenom: true, nom: true } },
      activites: {
        where: { ...ACTIF, type: { not: "NOTE" } },
        orderBy: { dateActivite: "desc" },
        take: 1,
        select: { dateActivite: true, auteur: { select: { prenom: true, nom: true } } },
      },
    },
  });

  return fiches.map((fiche) => {
    const motifs: MotifRapprochement[] = [];
    if (criteres.email && fiche.email === criteres.email) motifs.push("EMAIL");
    if (criteres.cleTelephone && fiche.cleTelephone === criteres.cleTelephone) motifs.push("TELEPHONE");
    if (criteres.cleLinkedin && fiche.cleLinkedin === criteres.cleLinkedin) motifs.push("LINKEDIN");
    if (criteres.cleNom && fiche.cleNom === criteres.cleNom) motifs.push("NOM");

    const [echange] = fiche.activites;

    return {
      id: fiche.id,
      prenom: fiche.prenom,
      nom: fiche.nom,
      motifs,
      bloquant: motifs.some(motifBloquant),
      archive: fiche.archiveLe !== null,
      optOut: fiche.optOut,
      dernierEchange: echange
        ? {
            le: echange.dateActivite,
            par: echange.auteur ? nomComplet(echange.auteur.prenom, echange.auteur.nom) : null,
          }
        : null,
      dernierContactLe: fiche.dernierContactLe,
      creeLe: fiche.creeLe,
      responsable: fiche.proprietaire
        ? nomComplet(fiche.proprietaire.prenom, fiche.proprietaire.nom)
        : null,
    };
  });
}

/**
 * Fiches qui ressemblent à celle qu'on saisit. Appelé par le formulaire
 * pendant la frappe : rien n'est écrit, et le résultat dit pour chacune si
 * elle bloque l'enregistrement ou ne fait qu'avertir.
 */
export async function chercherDoublonsCandidat(
  entree: unknown,
): Promise<ResultatService<CorrespondanceCandidat[]>> {
  const analyse = schemaRechercheDoublons.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { email, telephone, linkedinUrl, prenom, nom, idExclu } = analyse.data;

  return reussite(
    await trouverCorrespondances(
      {
        email,
        cleTelephone: cleTelephone(telephone),
        cleLinkedin: cleLinkedin(linkedinUrl),
        cleNom: prenom && nom ? cleNom(prenom, nom) : null,
      },
      idExclu,
    ),
  );
}

/** Champ du formulaire sous lequel afficher chaque motif de refus. */
const CHAMP_DU_MOTIF: Partial<Record<MotifRapprochement, string>> = {
  EMAIL: "email",
  TELEPHONE: "telephone",
  LINKEDIN: "linkedinUrl",
};

/**
 * Refuse l'écriture si une autre fiche partage une clé bloquante. Le message
 * nomme la personne et dit quand elle a été contactée, et par qui : c'est
 * l'information qui évite le second appel.
 */
async function verifierAbsenceDeDoublon(
  criteres: Omit<Criteres, "cleNom">,
  idExclu?: string,
): Promise<EchecService | null> {
  const correspondances = await trouverCorrespondances({ ...criteres, cleNom: null }, idExclu);
  const doublon = correspondances.find((correspondance) => correspondance.bloquant);
  if (!doublon) return null;

  const motifs = doublon.motifs.filter(motifBloquant);
  const archive = doublon.archive ? " Sa fiche est archivée : restaurez-la plutôt que d'en créer une autre." : "";

  const erreurs: Record<string, string[]> = {};
  for (const motif of motifs) {
    const champ = CHAMP_DU_MOTIF[motif];
    if (champ) erreurs[champ] = [`Déjà utilisé par ${nomComplet(doublon.prenom, doublon.nom)}.`];
  }

  return echec(
    `Ce candidat existe déjà : ${nomComplet(doublon.prenom, doublon.nom)} (${motifs
      .map((motif) => LIBELLES_MOTIFS[motif])
      .join(", ")}), ${phraseDernierContact(doublon)}.${archive}`,
    erreurs,
  );
}

/**
 * Deux enregistrements simultanés du même candidat passent tous deux la
 * vérification ci-dessus ; c'est la contrainte d'unicité de la base qui
 * départage, et l'erreur technique devient un message lisible.
 */
function estDoublonEnBase(erreur: unknown): boolean {
  return erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === "P2002";
}

const MESSAGE_DOUBLON_CONCURRENT =
  "Un candidat avec cet email, ce téléphone ou ce profil LinkedIn vient d'être enregistré par quelqu'un d'autre. Rechargez la page pour le retrouver.";

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

export async function creerCandidat(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaCandidat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "CANDIDAT");
  if (refusDroit) return refusDroit;

  const { optOut, statut, source, leviers, ...reste } = analyse.data;
  const cles = clesDeDedoublonnage(reste);

  const doublon = await verifierAbsenceDeDoublon({
    email: reste.email,
    cleTelephone: cles.cleTelephone,
    cleLinkedin: cles.cleLinkedin,
  });
  if (doublon) return doublon;

  try {
    const candidat = await db.$transaction(async (transaction) => {
      const cree = await transaction.candidat.create({
        data: {
          ...reste,
          ...cles,
          leviers: { create: leviers.map((levier) => ({ levier })) },
          ...(statut ? { statut } : {}),
          ...(source ? { source } : {}),
          optOut,
          optOutLe: optOut ? new Date() : null,
          // À défaut de choix explicite, le candidat est suivi par qui le saisit.
          proprietaireId: reste.proprietaireId ?? contexte.utilisateurId,
        },
      });
      await journaliserCreation(transaction, "CANDIDAT", cree.id, contexte);
      return cree;
    });
    return reussite(candidat);
  } catch (erreur) {
    if (estDoublonEnBase(erreur)) return echec(MESSAGE_DOUBLON_CONCURRENT);
    throw erreur;
  }
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierCandidat(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaCandidat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const lu = await db.candidat.findUnique({
    where: { id },
    include: { leviers: { select: { levier: true } } },
  });
  if (!lu) return echecIntrouvable("Ce candidat n'existe plus.");
  const { leviers: leviersActuels, ...actuel } = lu;
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  const { optOut, statut, source, leviers, ...reste } = analyse.data;
  const cles = clesDeDedoublonnage(reste);

  const doublon = await verifierAbsenceDeDoublon(
    { email: reste.email, cleTelephone: cles.cleTelephone, cleLinkedin: cles.cleLinkedin },
    id,
  );
  if (doublon) return doublon;

  try {
    const candidat = await db.$transaction(async (transaction) => {
      const modifie = await transaction.candidat.update({
        where: { id },
        data: {
          ...reste,
          ...cles,
          // Absents (appel d'API partiel), statut et source restent inchangés.
          statut: statut ?? actuel.statut,
          source: source ?? actuel.source,
          optOut,
          // La date d'opposition est une preuve : elle ne rajeunit pas à
          // chaque sauvegarde (même règle que pour les contacts).
          optOutLe: calculerDateOptOut(optOut, actuel.optOut, actuel.optOutLe),
        },
      });

      // Les leviers sont remplacés en bloc, comme le reste de la fiche.
      await transaction.levierCandidat.deleteMany({ where: { candidatId: id } });
      await transaction.levierCandidat.createMany({
        data: leviers.map((levier) => ({ candidatId: id, levier })),
      });

      await journaliserModification(
        transaction,
        "CANDIDAT",
        id,
        { ...actuel, leviers: texteLeviers(leviersActuels.map((ligne) => ligne.levier)) },
        { ...modifie, leviers: texteLeviers(leviers) },
        contexte,
      );
      return modifie;
    });
    return reussite(candidat);
  } catch (erreur) {
    if (estDoublonEnBase(erreur)) return echec(MESSAGE_DOUBLON_CONCURRENT);
    throw erreur;
  }
}

export async function changerStatutCandidat(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaStatutCandidat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.candidat.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce candidat n'existe plus.");
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({
      where: { id },
      data: { statut: analyse.data.statut },
    });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(candidat);
}

/**
 * Archive un candidat. Ses positionnements, échanges et documents ne sont pas
 * archivés avec lui : l'historique d'un besoin doit continuer à montrer qui y
 * a été proposé.
 */
export async function archiverCandidat(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  return changerArchivage(
    "archiver",
    "CANDIDAT",
    {
      lire: () => db.candidat.findUnique({ where: { id } }),
      ecrire: (client, data) => client.candidat.update({ where: { id }, data }),
    },
    contexte,
    "Ce candidat n'existe plus.",
  );
}

export async function restaurerCandidat(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  return changerArchivage(
    "restaurer",
    "CANDIDAT",
    {
      lire: () => db.candidat.findUnique({ where: { id } }),
      ecrire: (client, data) => client.candidat.update({ where: { id }, data }),
    },
    contexte,
    "Ce candidat n'existe plus.",
  );
}
