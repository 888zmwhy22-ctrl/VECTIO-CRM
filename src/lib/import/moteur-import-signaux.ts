/**
 * =============================================================================
 *  Moteur d'import — signaux de prospection (le radar)
 * =============================================================================
 *  Reprend l'export d'un outil de veille — « telle entreprise recrute, le
 *  12/10 » — et en fait ce dont un ingénieur d'affaires a besoin : une
 *  ENTREPRISE dans le CRM, et une TÂCHE DATÉE dans « À faire ».
 *
 *  AUCUN MODÈLE NOUVEAU, et c'est un choix. Un signal n'est pas un objet à
 *  suivre : c'est une raison d'appeler. Stocké dans une table à lui, il
 *  faudrait un écran pour le lire, un statut pour dire qu'il a été traité, et
 *  un jour quelqu'un demanderait pourquoi « À faire » et « Signaux » ne
 *  disent pas la même chose. Une tâche, elle, est déjà au bon endroit.
 *
 *  L'IDEMPOTENCE EST LE SUJET PRINCIPAL. Un outil de veille exporte des
 *  fenêtres qui se recouvrent : le même fait revient d'un export à l'autre.
 *  Chaque signal reçoit donc une clé — entreprise + date + type — posée dans
 *  `sourceExterneId`, UNIQUE en base. Réimporter le fichier de la semaine
 *  dernière ne crée rien : la garantie vient de la base, pas d'une promesse
 *  du code.
 *
 *  DEUX COLONNES SANS LESQUELLES ON N'ÉCRIT RIEN : l'entreprise et la date.
 *  Sans entreprise, le signal ne se rattache à rien ; sans date, il n'est pas
 *  identifiable, et le réimport d'un même export créerait un doublon par
 *  passage. La ligne est écartée, et le bilan dit laquelle et pourquoi.
 *
 *  UNE ENTREPRISE ARCHIVÉE NE SE RÉVEILLE PAS TOUTE SEULE, à la différence de
 *  l'import de contacts. Un fichier de contacts est une liste que l'on a
 *  CHOISI de prospecter ; un export de radar est un flux que l'on n'a pas
 *  choisi. Ressortir des archives une société qu'on a décidé de laisser
 *  tomber, sur la foi d'une offre d'emploi, serait prendre cette décision à
 *  la place de quelqu'un.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { libelle, TYPES_SIGNAL, type TypeSignal } from "@/lib/referentiels";
import { normaliser } from "@/lib/utils";
import {
  champsACompleter,
  emailPlausible,
  lireDate,
  lireReferentielLibre,
  normaliserUrl,
  preparerResolutionResponsable,
  preparerSocietes,
  valeurChamp,
  type Correspondance,
  type LigneEnErreur,
} from "@/lib/import/noyau-import";
import type { Contexte } from "@/lib/services/contexte";
import { chargerListeOpposition, type ListeOpposition } from "@/lib/services/oppositions";
import {
  journaliserCreation,
  journaliserModification,
} from "@/lib/services/journal";

export type ResultatImportSignaux = {
  lignesTotal: number;
  /** Signaux retenus, donc tâches créées. */
  signauxRetenus: number;
  /** Signaux déjà remontés par un import précédent : rien n'est récrit. */
  signauxDejaConnus: number;
  comptesCrees: number;
  contactsCrees: number;
  lignesIgnorees: number;
  erreurs: LigneEnErreur[];
  avertissements: string[];
};

/**
 * Délai laissé pour traiter un signal. Une semaine : au-delà, l'information
 * n'a plus l'avantage de la fraîcheur qui fait tout son intérêt.
 */
const DELAI_TRAITEMENT_JOURS = 7;

/**
 * Ce qu'écrivent les outils de veille à la place de nos valeurs. Comparés en
 * sous-chaîne et sans accent par `lireReferentielLibre` : « Hiring intent »
 * comme « recrute 5 profils » tombent sur RECRUTEMENT.
 */
const SYNONYMES_TYPE: Record<string, TypeSignal> = {
  recrut: "RECRUTEMENT",
  embauche: "RECRUTEMENT",
  "offre d emploi": "RECRUTEMENT",
  hiring: "RECRUTEMENT",
  job: "RECRUTEMENT",
  "levee de fonds": "LEVEE_DE_FONDS",
  levee: "LEVEE_DE_FONDS",
  funding: "LEVEE_DE_FONDS",
  fundraising: "LEVEE_DE_FONDS",
  serie: "LEVEE_DE_FONDS",
  nomination: "NOMINATION",
  nomme: "NOMINATION",
  appointment: "NOMINATION",
  "new ceo": "NOMINATION",
  arrivee: "NOMINATION",
  acquisition: "CROISSANCE",
  ouverture: "CROISSANCE",
  expansion: "CROISSANCE",
  croissance: "CROISSANCE",
  implantation: "CROISSANCE",
  "appel d offres": "APPEL_OFFRES",
  "marche public": "APPEL_OFFRES",
  tender: "APPEL_OFFRES",
  rfp: "APPEL_OFFRES",
  // Lot « Intelligence de compte » : une demande de prestation EXPLICITE,
  // qui pèse ×1,5 dans le score de compte comme un appel d'offres.
  prestation: "BESOIN_PRESTATION",
  "sous traitance": "BESOIN_PRESTATION",
  "consultants externes": "BESOIN_PRESTATION",
  regie: "BESOIN_PRESTATION",
  outsourcing: "BESOIN_PRESTATION",
};

/** Jour civil d'une date, au format AAAA-MM-JJ, pour entrer dans une clé. */
function jourDeLaCle(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * La clé d'un signal : entreprise, jour, type.
 *
 * DEUX OFFRES D'EMPLOI PUBLIÉES LE MÊME JOUR PAR LA MÊME SOCIÉTÉ DONNENT UNE
 * SEULE TÂCHE, et c'est voulu : on appelle l'entreprise une fois. Le détail
 * des offres appartient à l'outil de veille, pas à « À faire ».
 */
function cleDuSignal(nomEntreprise: string, date: Date, type: TypeSignal): string {
  return `RADAR:${normaliser(nomEntreprise)}:${jourDeLaCle(date)}:${type}`;
}

/**
 * Quand traiter le signal. Une semaine après le fait — sauf si cette date est
 * déjà passée : un fichier vieux de trois mois ferait naître des tâches en
 * retard, et « À faire » afficherait un retard que personne n'a pris.
 */
function echeanceDuSignal(dateSignal: Date, maintenant: Date): Date {
  const prevue = new Date(dateSignal);
  prevue.setDate(prevue.getDate() + DELAI_TRAITEMENT_JOURS);
  if (prevue > maintenant) return prevue;

  const bientot = new Date(maintenant);
  bientot.setDate(bientot.getDate() + 2);
  return bientot;
}

/** Erreur d'unicité PostgreSQL remontée par Prisma. */
function estDoublon(erreur: unknown): boolean {
  return (
    typeof erreur === "object" &&
    erreur !== null &&
    (erreur as { code?: string }).code === "P2002"
  );
}

export async function executerImportSignaux({
  batchId,
  lignes,
  correspondance,
  proprietaireId,
  contexte,
  maintenant = new Date(),
}: {
  batchId: string;
  lignes: string[][];
  correspondance: Correspondance;
  /** À qui reviennent les tâches créées, à défaut de colonne dans le fichier. */
  proprietaireId?: string | null;
  contexte: Contexte;
  maintenant?: Date;
}): Promise<ResultatImportSignaux> {
  const resultat: ResultatImportSignaux = {
    lignesTotal: lignes.length,
    signauxRetenus: 0,
    signauxDejaConnus: 0,
    comptesCrees: 0,
    contactsCrees: 0,
    lignesIgnorees: 0,
    erreurs: [],
    avertissements: [],
  };

  // Index « nom normalisé → entreprise », préchargé en une requête : c'est lui
  // qui empêche « SOCIÉTÉ Générale » et « Societe Generale » de faire deux
  // fiches, aussi bien à l'intérieur d'un fichier qu'entre deux imports.
  // Même procédé que `moteur-import.ts`, et pour la même raison.
  const comptes = new Map<string, { id: string; archive: boolean }>();
  const comptesExistants = await db.compte.findMany({
    select: { id: true, nom: true, archiveLe: true },
    orderBy: { archiveLe: { sort: "asc", nulls: "first" } },
  });
  for (const compte of comptesExistants) {
    const cle = normaliser(compte.nom);
    if (!comptes.has(cle)) {
      comptes.set(cle, { id: compte.id, archive: compte.archiveLe !== null });
    }
  }

  // 18/12/2026 (décision de Louis) : un compte ou un interlocuteur CRÉÉ par
  // l'import naît sans porteur, sauf si la colonne du fichier ou « Attribuer
  // à » désigne quelqu'un — jamais qui importe. La TÂCHE de relance, elle, doit
  // être à quelqu'un : à défaut, à qui importe, comme avant.
  const proprietaires = await preparerResolutionResponsable(proprietaireId ?? null);
  // Lot 9d : la société des comptes créés, et celle de chaque contact (règle 32).
  const societes = await preparerSocietes(contexte);

  const entreprisesArchivees = new Set<string>();
  const interlocuteursOpposes = new Set<string>();
  // Lot I6 : la liste d'opposition qui survit à l'effacement (règle 4),
  // chargée une fois. Illisible, aucun interlocuteur n'est créé : le signal
  // reste sur l'entreprise, comme pour une personne opposée.
  const chargement = await chargerListeOpposition();
  const listeOpposition = chargement.succes ? chargement.donnees : null;
  const effaces = new Set<string>();

  for (const [index, ligne] of lignes.entries()) {
    // +2 : l'utilisateur compte à partir de 1, et la ligne 1 est l'en-tête.
    const numeroLigne = index + 2;

    try {
      const nomEntreprise = valeurChamp(ligne, correspondance, "compte.nom");
      if (!nomEntreprise) {
        resultat.lignesIgnorees++;
        resultat.erreurs.push({
          ligne: numeroLigne,
          motif: "Sans entreprise, un signal ne se rattache à rien : ligne ignorée.",
        });
        continue;
      }

      const dateSignal = lireDate(valeurChamp(ligne, correspondance, "signal.date"));
      if (!dateSignal) {
        resultat.lignesIgnorees++;
        resultat.erreurs.push({
          ligne: numeroLigne,
          motif:
            "Signal sans date lisible : impossible de garantir qu'un réimport ne le remontera pas une seconde fois.",
        });
        continue;
      }

      const type =
        lireReferentielLibre(
          valeurChamp(ligne, correspondance, "signal.type"),
          TYPES_SIGNAL,
          SYNONYMES_TYPE,
        ) ?? "AUTRE";

      // -----------------------------------------------------------------------
      //  1. L'entreprise
      // -----------------------------------------------------------------------
      const cleCompte = normaliser(nomEntreprise);
      const connu = comptes.get(cleCompte);

      if (connu?.archive) {
        entreprisesArchivees.add(nomEntreprise);
        resultat.lignesIgnorees++;
        resultat.erreurs.push({
          ligne: numeroLigne,
          motif: `« ${nomEntreprise} » est archivée : le signal n'est pas remonté.`,
        });
        continue;
      }

      const donneesCompte = {
        siteWeb: normaliserUrl(valeurChamp(ligne, correspondance, "compte.siteWeb")),
        linkedinUrl: normaliserUrl(valeurChamp(ligne, correspondance, "compte.linkedinUrl")),
        secteur: valeurChamp(ligne, correspondance, "compte.secteur"),
        effectif: valeurChamp(ligne, correspondance, "compte.effectif"),
        ville: valeurChamp(ligne, correspondance, "compte.ville"),
        codePostal: valeurChamp(ligne, correspondance, "compte.codePostal"),
        siren: valeurChamp(ligne, correspondance, "compte.siren")?.replace(/\s/g, "") ?? null,
      };

      let compteId: string;

      if (connu) {
        compteId = connu.id;
        // Mise à jour non destructive (règle 5) : on ne remplit que les
        // champs vides. Un secteur corrigé à la main survit au radar.
        const actuel = await db.compte.findUniqueOrThrow({ where: { id: compteId } });
        const aCompleter = champsACompleter(actuel, donneesCompte);
        if (Object.keys(aCompleter).length > 0) {
          await db.$transaction(async (transaction) => {
            const complete = await transaction.compte.update({
              where: { id: actuel.id },
              data: aCompleter,
            });
            await journaliserModification(
              transaction,
              "COMPTE",
              actuel.id,
              actuel,
              complete,
              contexte,
            );
          });
        }
      } else {
        const cree = await db.$transaction(async (transaction) => {
          const compte = await transaction.compte.create({
            data: {
              nom: nomEntreprise,
              ...donneesCompte,
              pays: valeurChamp(ligne, correspondance, "compte.pays") ?? "France",
              statut: "PROSPECT",
              typeCompte: "CLIENT_FINAL",
              entite: societes.societeImport,
              proprietaireId: proprietaires.resoudre(valeurChamp(ligne, correspondance, "proprietaire")),
            },
            select: { id: true },
          });
          await journaliserCreation(transaction, "COMPTE", compte.id, contexte);
          return compte;
        });

        compteId = cree.id;
        resultat.comptesCrees++;
        comptes.set(cleCompte, { id: compteId, archive: false });
      }

      // -----------------------------------------------------------------------
      //  2. L'interlocuteur, quand l'outil en nomme un
      // -----------------------------------------------------------------------
      const contactId = await rattacherInterlocuteur({
        ligne,
        correspondance,
        compteId,
        batchId,
        proprietaireId: proprietaires.resoudre(
          valeurChamp(ligne, correspondance, "proprietaire"),
        ),
        contexte,
        resultat,
        opposes: interlocuteursOpposes,
        listeOpposition,
        effaces,
        maintenant,
      });

      // -----------------------------------------------------------------------
      //  3. La tâche — le signal lui-même
      // -----------------------------------------------------------------------
      const cle = cleDuSignal(nomEntreprise, dateSignal, type);
      const deja = await db.tache.findUnique({
        where: { sourceExterneId: cle },
        select: { id: true },
      });
      if (deja) {
        resultat.signauxDejaConnus++;
        continue;
      }

      const intitule = valeurChamp(ligne, correspondance, "signal.titre");
      const libelleType = libelle(TYPES_SIGNAL, type);
      const detail = valeurChamp(ligne, correspondance, "signal.description");
      const lien = normaliserUrl(valeurChamp(ligne, correspondance, "signal.url"));

      try {
        await db.$transaction(async (transaction) => {
          const tache = await transaction.tache.create({
            data: {
              titre: (intitule
                ? `${libelleType} — ${intitule}`
                : `${libelleType} chez ${nomEntreprise}`
              ).slice(0, 200),
              description: [
                `Signal du ${dateSignal.toLocaleDateString("fr-FR")}, remonté par le radar de prospection.`,
                detail,
                lien,
              ]
                .filter(Boolean)
                .join("\n\n"),
              echeanceLe: echeanceDuSignal(dateSignal, maintenant),
              statut: "A_FAIRE",
              priorite: "NORMALE",
              compteId,
              contactId,
              assigneAId:
                proprietaires.resoudre(valeurChamp(ligne, correspondance, "proprietaire")) ??
                contexte.utilisateurId,
              sourceExterne: "RADAR",
              sourceExterneId: cle,
            },
            select: { id: true },
          });
          await journaliserCreation(transaction, "TACHE", tache.id, contexte);
        });
        resultat.signauxRetenus++;
      } catch (erreur) {
        // Deux imports lancés en même temps peuvent viser la même clé : la
        // base tranche, et le second passage est un doublon, pas une panne.
        if (!estDoublon(erreur)) throw erreur;
        resultat.signauxDejaConnus++;
      }
    } catch (erreur) {
      // Une ligne fautive n'interrompt jamais les suivantes.
      resultat.lignesIgnorees++;
      resultat.erreurs.push({
        ligne: numeroLigne,
        motif: erreur instanceof Error ? erreur.message : "Erreur inconnue.",
      });
    }
  }

  if (entreprisesArchivees.size > 0) {
    resultat.avertissements.push(
      `Entreprise(s) archivée(s) ignorée(s) : ${[...entreprisesArchivees].join(", ")}. ` +
        "Restaurez la fiche si vous voulez de nouveau y prospecter, puis relancez l'import.",
    );
  }

  if (!chargement.succes) resultat.avertissements.push(`Aucun interlocuteur n'a été créé ni rattaché. ${chargement.message}`);
  if (effaces.size > 0) {
    resultat.avertissements.push(
      `Interlocuteur(s) opposé(s) au démarchage dont la fiche a été effacée : ${[...effaces].join(", ")}. ` +
        "Aucune fiche n'a été recréée ; la tâche a été créée sur l'entreprise.",
    );
  }
  if (interlocuteursOpposes.size > 0) {
    resultat.avertissements.push(
      `Interlocuteur(s) opposé(s) au démarchage : ${[...interlocuteursOpposes].join(", ")}. ` +
        "La tâche a été créée sur l'entreprise, sans les y rattacher.",
    );
  }

  if (proprietaires.inconnus.size > 0) {
    resultat.avertissements.push(
      `Ingénieur(s) d'affaires non reconnu(s) : ${[...proprietaires.inconnus].join(", ")}. ` +
        "Les tâches concernées reviennent au responsable par défaut.",
    );
  }

  return resultat;
}

/**
 * Crée ou complète l'interlocuteur nommé par le signal, et rend l'identifiant
 * auquel rattacher la tâche.
 *
 * RÈGLE 4, SANS EXCEPTION : un contact opposé au démarchage n'est pas
 * rattaché à la tâche. Lui poser une relance serait exactement ce qu'il a
 * refusé, et le bilan le dit plutôt que de l'omettre.
 */

/** La société d'un compte, sinon l'entité de qui importe : la société d'un contact qui naît. */
async function societeDuCompte(compteId: string | null, contexte: Contexte): Promise<string> {
  if (!compteId) return contexte.entite;
  const compte = await db.compte.findUnique({ where: { id: compteId }, select: { entite: true } });
  return compte?.entite ?? contexte.entite;
}

async function rattacherInterlocuteur({
  ligne,
  correspondance,
  compteId,
  batchId,
  proprietaireId,
  contexte,
  resultat,
  opposes,
  listeOpposition,
  effaces,
  maintenant,
}: {
  ligne: string[];
  correspondance: Correspondance;
  compteId: string;
  batchId: string;
  proprietaireId: string | null;
  contexte: Contexte;
  resultat: ResultatImportSignaux;
  opposes: Set<string>;
  /** Lot I6 : `null` si la liste n'a pas pu être lue — alors, aucun interlocuteur. */
  listeOpposition: ListeOpposition | null;
  effaces: Set<string>;
  /** L'heure de l'import : la date de collecte et l'échéance du signal concordent. */
  maintenant: Date;
}): Promise<string | null> {
  const prenom = valeurChamp(ligne, correspondance, "prenom");
  const nom = valeurChamp(ligne, correspondance, "nom");
  if (!prenom && !nom) return null;

  const email = emailPlausible(valeurChamp(ligne, correspondance, "email"));
  if (!listeOpposition) return null;
  if (
    listeOpposition.estOpposee({
      email: valeurChamp(ligne, correspondance, "email"),
      linkedinUrl: valeurChamp(ligne, correspondance, "linkedinUrl"),
      prenom,
      nom,
      compteId,
    })
  ) {
    effaces.add(`${prenom ?? ""} ${nom ?? ""}`.trim());
    return null;
  }
  const donnees = {
    prenom: prenom ?? "",
    nom: nom ?? "",
    email,
    intitulePoste: valeurChamp(ligne, correspondance, "intitulePoste"),
    linkedinUrl: normaliserUrl(valeurChamp(ligne, correspondance, "linkedinUrl")),
    compteId,
  };

  // Rapprochement par email, puis par nom DANS L'ENTREPRISE : deux homonymes
  // chez deux clients restent deux personnes (`moteur-import.ts`).
  const existant = email
    ? await db.contact.findUnique({ where: { email }, include: SOCIETES_DU_CONTACT })
    : await db.contact.findFirst({
        where: {
          compteId,
          prenom: prenom ?? "",
          nom: nom ?? "",
        },
        include: SOCIETES_DU_CONTACT,
      });

  if (existant) {
    if (existant.optOut) {
      opposes.add(`${existant.prenom} ${existant.nom}`.trim());
      return null;
    }

    const aCompleter = champsACompleter(existant, donnees);
    // LES SOCIÉTÉS SANS ÉCRASER (règle 5, 11/12/2026) : complétées si vides,
    // jamais remplacées.
    const societesAPoser =
      existant.societes.length === 0 ? [await societeDuCompte(existant.compteId ?? compteId, contexte)] : [];
    if (Object.keys(aCompleter).length > 0 || societesAPoser.length > 0) {
      await db.$transaction(async (transaction) => {
        const complete = await transaction.contact.update({
          where: { id: existant.id },
          data: aCompleter,
        });
        if (societesAPoser.length > 0) {
          await transaction.contactSociete.createMany({
            data: societesAPoser.map((societeCode) => ({ contactId: existant.id, societeCode })),
            skipDuplicates: true,
          });
          await journaliserModification(
            transaction,
            "CONTACT",
            existant.id,
            { societesContact: "" },
            { societesContact: societesAPoser.join(", ") },
            contexte,
          );
        }
        await journaliserModification(
          transaction,
          "CONTACT",
          existant.id,
          existant,
          complete,
          contexte,
        );
      });
    }
    // Une fiche archivée n'est pas réveillée par un signal, pas plus qu'une
    // entreprise : la tâche reste sur l'entreprise.
    return existant.archiveLe ? null : existant.id;
  }

  const cree = await db.$transaction(async (transaction) => {
    const contact = await transaction.contact.create({
      data: {
        ...donnees,
        // À sa naissance, la société de son compte (11/12/2026) : la liaison
        // décide ; `entite`, dépréciée, ne sert qu'au NOT NULL.
        ...(await (async () => {
          const societe = await societeDuCompte(compteId, contexte);
          return { entite: societe, societes: { create: [{ societeCode: societe }] } };
        })()),
        statut: "A_CONTACTER",
        // RGPD (règle 4) : d'où vient la donnée, et quand elle a été
        // collectée. Un signal arrive par un fichier, comme le reste.
        source: "IMPORT_EXCEL",
        dateCollecte: maintenant,
        proprietaireId,
        importBatchId: batchId,
      },
      select: { id: true },
    });
    await journaliserCreation(transaction, "CONTACT", contact.id, contexte);
    return contact;
  });

  resultat.contactsCrees++;
  return cree.id;
}
