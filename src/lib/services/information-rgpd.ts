/**
 * =============================================================================
 *  Service — L'email d'information RGPD d'un candidat sourcé (lot 10e)
 * =============================================================================
 *  Trois gestes, et aucun ne se déclenche seul :
 *
 *    · LIRE L'APERÇU : le destinataire et le texte, tels qu'ils partiraient ;
 *    · ENVOYER, après l'aperçu : depuis la boîte Microsoft de qui clique
 *      (délégué, règle 25), puis la date et l'adresse sont posées sur la
 *      fiche, au journal ;
 *    · RÉGLER LE MODÈLE : réservé à `GERER_RGPD` (le COSMIC FOUNDER au départ),
 *      journalisé.
 *
 *  Et une lecture pour « Ma journée » : les informations EN RETARD des
 *  candidats que l'on suit, calculées à l'affichage (règle 20).
 *
 *  Les règles pures (échéance, état, remplissage du modèle) sont dans
 *  `src/lib/information-rgpd.ts`.
 * =============================================================================
 */

import { libelleDeSource, lireSourcesCandidat } from "@/lib/services/sources-candidat";
import { db } from "@/lib/db";
import { manque, type Manque, type ManqueAffiche } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import { ACTIF } from "@/lib/archivage";
import {
  MODELE_INFORMATION_PAR_DEFAUT,
  remplirModele,
} from "@/lib/information-rgpd";
import { cleEmail } from "@/lib/dedoublonnage";
import { nomComplet } from "@/lib/utils";
import { envoyerEmail } from "@/lib/graph/envoi";
import type { EchecGraph } from "@/lib/graph/appel";
import { schemaEnvoiInformationRgpd, schemaModeleInformationRgpd } from "@/lib/validations";
import {
  avecManques,
  echec,
  echecDroit,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserModification } from "@/lib/services/journal";
import { echecFicheAnonymisee, lireCandidatVisible } from "@/lib/services/candidats";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { jetonDAccesDe } from "@/lib/services/connexions";
import type { ModeleInformationRgpd } from "@/generated/prisma/client";

const ID_GENERAL = "GENERAL";

export type ModeleInformation = { objet: string; corps: string; contactRgpd: string | null };

/**
 * Le modèle en vigueur. Absent de la base, c'est le modèle livré, SANS
 * contact : une lecture n'écrit rien, et l'envoi est refusé tant qu'aucune
 * adresse n'a été renseignée.
 */
export async function lireModeleInformation(): Promise<ModeleInformation> {
  const enBase = await db.modeleInformationRgpd.findUnique({ where: { id: ID_GENERAL } });
  return enBase
    ? { objet: enBase.objet, corps: enBase.corps, contactRgpd: enBase.contactRgpd }
    : { ...MODELE_INFORMATION_PAR_DEFAUT, contactRgpd: null };
}

/** L'écran de réglage : le modèle, et qui l'a changé en dernier. */
export async function lireReglageInformation(contexte: Contexte) {
  // Une LECTURE : `aLaPermission`, qui laisse regarder en mode « voir comme ».
  if (!aLaPermission(contexte, "GERER_RGPD")) {
    return echecDroit("Votre habilitation ne permet pas de régler l'email d'information RGPD.");
  }
  const [modele, enBase] = await Promise.all([
    lireModeleInformation(),
    db.modeleInformationRgpd.findUnique({
      where: { id: ID_GENERAL },
      select: { modifieLe: true, modifiePar: { select: { prenom: true, nom: true } } },
    }),
  ]);
  return reussite({
    ...modele,
    modifieLe: enBase?.modifieLe ?? null,
    modifiePar: enBase?.modifiePar ? nomComplet(enBase.modifiePar.prenom, enBase.modifiePar.nom) : null,
  });
}

export async function modifierModeleInformation(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ModeleInformationRgpd>> {
  const analyse = schemaModeleInformationRgpd.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "GERER_RGPD");
  if (refus) return refus;

  const modele = await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.modeleInformationRgpd.findUnique({ where: { id: ID_GENERAL } })) ??
      (await transaction.modeleInformationRgpd.create({
        data: { id: ID_GENERAL, ...MODELE_INFORMATION_PAR_DEFAUT },
      }));
    const modifie = await transaction.modeleInformationRgpd.update({
      where: { id: ID_GENERAL },
      data: { ...analyse.data, modifieParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "MODELE_INFORMATION_RGPD", ID_GENERAL, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(modele);
}

// -----------------------------------------------------------------------------
//  Aperçu et envoi
// -----------------------------------------------------------------------------

export type ApercuInformation = {
  candidatId: string;
  destinataire: string | null;
  objet: string;
  corps: string;
  dejaEnvoyeeLe: Date | null;
  /** Ce qui empêche d'envoyer, en clair. Vide : on peut envoyer. */
  blocages: string[];
  /** Les mêmes, code par code, avec la façon de les lever pour qui regarde. */
  manques: ManqueAffiche[];
};

async function expediteurDe(contexte: Contexte): Promise<string> {
  if (!contexte.utilisateurId) return "";
  const moi = await db.utilisateur.findUnique({
    where: { id: contexte.utilisateurId },
    select: { prenom: true, nom: true },
  });
  return moi ? nomComplet(moi.prenom, moi.nom) : "";
}

/** L'email tel qu'il partirait, et ce qui l'en empêche encore. Rien n'est écrit. */
export async function lireApercuInformation(
  candidatId: string,
  contexte: Contexte,
): Promise<ResultatService<ApercuInformation>> {
  const lu = await lireCandidatVisible(candidatId, contexte);
  if (!lu.succes) return lu;
  const candidat = lu.donnees;

  const [modele, expediteur] = await Promise.all([lireModeleInformation(), expediteurDe(contexte)]);
  const valeurs = {
    prenom: candidat.prenom,
    nom: candidat.nom,
    // 09/12/2026 : une source ajoutée à l'écran se lit dans la table.
    source: libelleDeSource(candidat.source, await lireSourcesCandidat()),
    contact: modele.contactRgpd ?? "{{contact}}",
    expediteur,
  };

  const destinataire = cleEmail(candidat.email);
  const surLaFiche = { ficheId: candidat.id };
  // Chaque blocage a sa phrase (lue telle quelle depuis le lot 10e) et son
  // manque codé : l'adresse se complète dans la fenêtre même (lot
  // « Débloquer en un clic »), le contact RGPD s'ouvre dans l'administration.
  const constats: [string, Manque][] = [
    ...(destinataire
      ? []
      : [
          [
            "la fiche n'a pas d'adresse email : complétez-la, puis revenez ici",
            manque("CANDIDAT_EMAIL", "l'adresse email du candidat", surLaFiche),
          ] as [string, Manque],
        ]),
    ...(modele.contactRgpd
      ? []
      : [
          [
            "l'adresse de contact RGPD n'est pas renseignée (Administration · RGPD, réservé au COSMIC FOUNDER)",
            manque("RGPD_CONTACT_NON_RENSEIGNE", "l'adresse de contact RGPD de l'entreprise"),
          ] as [string, Manque],
        ]),
    ...(candidat.anonymiseLe
      ? [["la fiche est anonymisée", manque("CANDIDAT_ANONYMISE", "une fiche non anonymisée", surLaFiche)] as [string, Manque]]
      : []),
    ...(candidat.archiveLe
      ? [["la fiche est archivée", manque("CANDIDAT_ARCHIVE", "une fiche active", surLaFiche)] as [string, Manque]]
      : []),
  ];
  const blocages = constats.map(([phrase]) => phrase);

  return reussite({
    candidatId,
    destinataire,
    objet: remplirModele(modele.objet, valeurs),
    corps: remplirModele(modele.corps, valeurs),
    dejaEnvoyeeLe: candidat.informationRgpdEnvoyeeLe,
    blocages,
    manques: await resoudreManques(
      constats.map(([, entree]) => entree),
      contexte,
    ),
  });
}

/** Un refus de Graph en phrase qui dit quoi faire. */
function messageEnvoi(echecGraph: EchecGraph): string {
  if (echecGraph.statut === 401 || echecGraph.statut === 403) {
    return "Microsoft refuse l'envoi : votre connexion ne porte pas encore le droit d'envoyer un email (Mail.Send). Reconnectez votre compte Microsoft depuis « Mon profil » ; si le refus persiste, l'administrateur Entra doit donner son consentement (EXPLOITATION.md, section 2 bis).";
  }
  return `L'email n'est pas parti : Microsoft a répondu « ${echecGraph.message} ». Rien n'a été enregistré.`;
}

/**
 * Envoie l'email d'information, APRÈS l'aperçu. Le destinataire renvoyé par
 * l'écran doit être l'adresse de la fiche À CET INSTANT : si elle a changé
 * depuis l'aperçu, on refuse plutôt que d'écrire à l'ancienne.
 *
 * L'information RGPD n'est pas du démarchage : elle part aussi vers un
 * candidat opposé au démarchage — c'est une obligation légale envers lui.
 */
export async function envoyerInformationRgpd(
  candidatId: string,
  entree: unknown,
  contexte: Contexte,
  options: { appeler?: typeof fetch; maintenant?: Date } = {},
): Promise<ResultatService<{ envoyeeLe: Date; destinataire: string }>> {
  const analyse = schemaEnvoiInformationRgpd.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const apercu = await lireApercuInformation(candidatId, contexte);
  if (!apercu.succes) return apercu;

  const actuel = await db.candidat.findUnique({ where: { id: candidatId } });
  if (!actuel) return echec("Ce candidat n'existe plus.");
  if (actuel.anonymiseLe) return echecFicheAnonymisee();
  if (actuel.archiveLe) return echecFicheArchivee("Ce candidat est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  if (apercu.donnees.blocages.length > 0) {
    return avecManques(
      echec(`L'email ne peut pas partir : ${apercu.donnees.blocages.join(" ; ")}.`),
      apercu.donnees.manques,
    );
  }
  if (apercu.donnees.destinataire !== cleEmail(analyse.data.destinataire)) {
    return echec(
      "L'adresse de la fiche a changé depuis l'aperçu : relisez l'aperçu avant d'envoyer.",
      { destinataire: ["Ce n'est plus l'adresse de la fiche."] },
    );
  }
  const destinataire = apercu.donnees.destinataire as string;

  const appeler = options.appeler ?? fetch;
  const jeton = await jetonDAccesDe(contexte, appeler);
  if (!jeton.succes) return jeton;

  const envoi = await envoyerEmail(
    { destinataire, objet: apercu.donnees.objet, corps: apercu.donnees.corps },
    { jeton: jeton.donnees, appeler },
  );
  if (!envoi.succes) return echec(messageEnvoi(envoi.echec));

  // L'email est parti : on l'écrit, avec le journal (qui l'a envoyé, quand).
  // Si cette écriture échouait, l'email resterait dans les éléments envoyés de
  // la personne — la seule trace qu'on ne puisse pas perdre.
  const envoyeeLe = options.maintenant ?? new Date();
  await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({
      where: { id: candidatId },
      data: { informationRgpdEnvoyeeLe: envoyeeLe, informationRgpdEnvoyeeA: destinataire },
    });
    await journaliserModification(transaction, "CANDIDAT", candidatId, actuel, modifie, contexte);
  });

  return reussite({ envoyeeLe, destinataire });
}

// -----------------------------------------------------------------------------
//  Pour « Ma journée »
// -----------------------------------------------------------------------------

/**
 * Les candidats que la personne SUIT, dont l'information RGPD est en retard :
 * échéance passée, rien d'envoyé. Calculé à chaque affichage (règle 20) —
 * aucune tâche n'est posée, rien ne peut donc être périmé.
 */
export async function listerInformationsEnRetard(contexte: Contexte, maintenant: Date = new Date()) {
  if (!contexte.utilisateurId) return [];
  return db.candidat.findMany({
    where: {
      ...ACTIF,
      anonymiseLe: null,
      proprietaireId: contexte.utilisateurId,
      informationRgpdEnvoyeeLe: null,
      informationRgpdAvantLe: { lt: maintenant },
    },
    orderBy: { informationRgpdAvantLe: "asc" },
    take: 20,
    select: { id: true, prenom: true, nom: true, email: true, informationRgpdAvantLe: true },
  });
}
