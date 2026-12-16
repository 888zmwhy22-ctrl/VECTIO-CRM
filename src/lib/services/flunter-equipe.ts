/**
 * =============================================================================
 *  Service — Relire les appels Flunter de toute l'équipe
 * =============================================================================
 *  Lot « Listes par BM », lot 3 (décisions de Louis du 16/12/2026). Jusqu'ici,
 *  chacun n'importait que SES appels : ceux d'un BM qui n'ouvre pas le CRM ne
 *  remontaient jamais. « Relire les appels de l'équipe » (Founders, AU
 *  BOUTON — aucune relecture automatique) relit les appels sortants de toute
 *  l'organisation Flunter et les consigne chacun à son AUTEUR RÉEL :
 *
 *    · l'auteur se lit dans la CORRESPONDANCE Flunter ↔ CRM (Administration ›
 *      Aide à l'appel), sinon par l'adresse e-mail. JAMAIS attribué par
 *      défaut — ni à qui relit, ni au BM de la liste ;
 *    · AUTEUR INTROUVABLE : l'appel est MIS DE CÔTÉ, sans échange (donc hors
 *      des statistiques) ; un Founder confirme l'auteur, et l'échange naît
 *      alors, journalisé ;
 *    · UNE OPPOSITION S'APPLIQUE TOUT DE SUITE : un résultat qui dit « ne plus
 *      appeler » (`libelleDitOpposition`) pose l'opposition au démarchage sur
 *      le contact, journalisée, sans attendre l'auteur (règle 4) ;
 *    · chaque échange garde sa PROVENANCE : la campagne, la liste et le BM de
 *      la liste au moment de l'appel (`provenances_appels_flunter`).
 *
 *  JAMAIS EN DOUBLE, PAR LA BASE : la même clé `flunter:<uuid>` que l'import
 *  de chacun (unique en base), et l'appel mis de côté est unique par son uuid.
 *  Qu'un appel arrive par l'import de son auteur ou par cette relecture, il
 *  n'est compté qu'une fois.
 *
 *  INTERRUPTEUR `LISTES_PAR_BM` ÉTEINT : tout refuse (« introuvable »). L'import
 *  de chacun (`importerAppelsFlunter`) ne change pas.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import { lireAppels, lireUtilisateursFlunter, type AppelFlunter, type LecteurFlunter, type UtilisateurFlunter } from "@/lib/flunter/appels";
import { issueDeLAppel } from "@/lib/flunter/issues";
import { libelleDitOpposition } from "@/lib/flunter/opposition";
import { nomComplet } from "@/lib/utils";
import { creerActivite } from "@/lib/services/activites";
import {
  annuaire,
  cleAppel,
  contactDeLAppel,
  correspondancesIssues,
  duree,
  EN_COURS,
  garderAppelInconnu,
  SOURCE_FLUNTER,
} from "@/lib/services/flunter";
import { refleterEtatFlunter, type BilanRetourFlunter } from "@/lib/services/flunter-retour";
import { echec, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerDroit, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { bmDe } from "@/lib/services/listes-actives";

type Options = { lire?: LecteurFlunter; maintenant?: Date; pause?: number };

/** Qui relit l'équipe et confirme les auteurs : les Founders (comme « Répartir »). */
const PERMISSION_EQUIPE = "REPARTIR_SES_COMPTES" as const;

function refusEquipe(contexte: Contexte) {
  return (
    refusFonctionEteinte("LISTES_PAR_BM") ??
    refusFonctionEteinte("CONNEXION_FLUNTER") ??
    exigerPermission(contexte, PERMISSION_EQUIPE) ??
    exigerDroit(contexte, "creer", "ACTIVITE")
  );
}

export function peutRelireLEquipe(contexte: Contexte): boolean {
  return !refusFonctionEteinte("LISTES_PAR_BM") && !refusFonctionEteinte("CONNEXION_FLUNTER") && !contexte.observateur && aLaPermission(contexte, PERMISSION_EQUIPE);
}

// -----------------------------------------------------------------------------
//  Qui est l'auteur d'un appel
// -----------------------------------------------------------------------------

type Annuaires = {
  /** Les correspondances réglées : uuid Flunter → utilisateur du CRM (`null` = personne). */
  reglees: Map<string, string | null>;
  /** Les utilisateurs actifs du CRM, par adresse. */
  parEmail: Map<string, string>;
  /** Ce que Flunter dit de ses utilisateurs. */
  flunter: Map<string, UtilisateurFlunter>;
};

async function annuairesDesAuteurs(lire: LecteurFlunter, cle: string): Promise<Annuaires> {
  const [reglees, utilisateurs, lus] = await Promise.all([
    db.correspondanceFlunter.findMany({ select: { flunterUuid: true, utilisateurId: true } }),
    db.utilisateur.findMany({ where: { actif: true, anonymiseLe: null }, select: { id: true, email: true } }),
    lireUtilisateursFlunter(lire, cle),
  ]);
  return {
    reglees: new Map(reglees.map((r) => [r.flunterUuid, r.utilisateurId])),
    parEmail: new Map(utilisateurs.filter((u) => u.email).map((u) => [u.email.trim().toLowerCase(), u.id])),
    flunter: new Map((lus.succes ? lus.donnees : []).map((u) => [u.uuid, u])),
  };
}

/** L'auteur CRM d'un appel, ou `null` — jamais deviné. */
export function auteurDeLAppel(appel: Pick<AppelFlunter, "auteurUuid" | "auteurEmail">, annuaires: Annuaires, actifs: ReadonlySet<string>): string | null {
  if (appel.auteurUuid && annuaires.reglees.has(appel.auteurUuid)) {
    const choisi = annuaires.reglees.get(appel.auteurUuid) ?? null;
    return choisi && actifs.has(choisi) ? choisi : null;
  }
  const email = appel.auteurEmail ?? (appel.auteurUuid ? annuaires.flunter.get(appel.auteurUuid)?.email : null) ?? null;
  return email ? (annuaires.parEmail.get(email.trim().toLowerCase()) ?? null) : null;
}

// -----------------------------------------------------------------------------
//  D'où vient un appel : campagne, liste, BM
// -----------------------------------------------------------------------------

type Provenance = { campagneUuid: string | null; listeId: string | null; listeNom: string | null; bmId: string | null };

async function provenancesDesCampagnes(uuids: readonly string[]): Promise<Map<string, Provenance>> {
  if (uuids.length === 0) return new Map();
  const campagnes = await db.campagneFlunter.findMany({
    where: { campagneUuid: { in: [...new Set(uuids)] } },
    select: { campagneUuid: true, listeId: true, liste: { select: { nom: true, proprietaireId: true, creeParId: true } } },
  });
  return new Map(
    campagnes.map((c) => [c.campagneUuid, { campagneUuid: c.campagneUuid, listeId: c.listeId, listeNom: c.liste.nom, bmId: bmDe(c.liste) }]),
  );
}

const provenanceDe = (uuid: string | null, connues: Map<string, Provenance>): Provenance =>
  (uuid && connues.get(uuid)) || { campagneUuid: uuid, listeId: null, listeNom: null, bmId: null };

// -----------------------------------------------------------------------------
//  L'opposition, tout de suite
// -----------------------------------------------------------------------------

/**
 * Pose l'opposition au démarchage sur un contact parce qu'un appel Flunter l'a
 * dit. Une PROTECTION (règle 4) : journalisée au nom de qui a lancé la
 * relecture, dans une transaction. Rend vrai si elle a été posée.
 */
async function poserOppositionDepuisFlunter(contactId: string, contexte: Contexte, maintenant: Date): Promise<boolean> {
  return db.$transaction(async (transaction) => {
    const avant = await transaction.contact.findUnique({ where: { id: contactId } });
    if (!avant || avant.optOut) return false;
    const apres = await transaction.contact.update({ where: { id: contactId }, data: { optOut: true, optOutLe: maintenant } });
    await journaliserModification(transaction, "CONTACT", contactId, avant, apres, contexte);
    return true;
  });
}

// -----------------------------------------------------------------------------
//  Relire l'équipe
// -----------------------------------------------------------------------------

export type BilanEquipe = {
  consignes: number;
  dejaConnus: number;
  /** Mis de côté : auteur introuvable dans le CRM. */
  sansAuteur: number;
  /** Gardés pour leur auteur : contact inconnu du CRM. */
  inconnus: number;
  /** Oppositions posées tout de suite, sur la foi du résultat de l'appel. */
  oppositionsPosees: number;
  ecartes: { repere: string; motif: string }[];
  retour: BilanRetourFlunter;
};

const schemaRelecture = z.object({ jours: z.coerce.number().int().min(1).max(7).default(2) });

export async function relireAppelsEquipe(entree: unknown, contexte: Contexte, options: Options = {}): Promise<ResultatService<BilanEquipe>> {
  const refus = refusEquipe(contexte);
  if (refus) return refus;
  const analyse = schemaRelecture.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  if (!cle) return echec("Flunter n'est pas configuré : la clé FLUNTER-CLE-API n'est pas au coffre.");

  const lire = options.lire ?? (fetch as unknown as LecteurFlunter);
  const maintenant = options.maintenant ?? new Date();
  const pause = options.pause ?? 120;
  const du = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - (analyse.data.jours - 1));

  const lus = await lireAppels(lire, cle, null, du, maintenant);
  if (!lus.succes) return echec(lus.message);

  const bilan: BilanEquipe = {
    consignes: 0, dejaConnus: 0, sansAuteur: 0, inconnus: 0, oppositionsPosees: 0, ecartes: [],
    retour: { contactsRelus: 0, statutsMisAJour: 0, statutsRefuses: 0 },
  };
  if (lus.donnees.illisibles > 0) {
    bilan.ecartes.push({ repere: `${lus.donnees.illisibles} appel(s)`, motif: "Réponse de Flunter incomplète (identifiant ou date absents)." });
  }
  const sortants = lus.donnees.appels.filter((a) => !a.entrant);
  const uuids = sortants.map((a) => a.uuid);
  const [dejaConsignes, dejaDeCote, dejaInconnus] = await Promise.all([
    db.activite.findMany({ where: { sourceExterneId: { in: uuids.map(cleAppel) } }, select: { sourceExterneId: true } }),
    db.appelFlunterSansAuteur.findMany({ where: { appelUuid: { in: uuids } }, select: { appelUuid: true } }),
    db.appelFlunterInconnu.findMany({ where: { appelUuid: { in: uuids } }, select: { appelUuid: true } }),
  ]);
  const connus = new Set([
    ...dejaConsignes.map((a) => a.sourceExterneId?.slice("flunter:".length) ?? ""),
    ...dejaDeCote.map((a) => a.appelUuid),
    ...dejaInconnus.map((a) => a.appelUuid),
  ]);

  const annuaires = await annuairesDesAuteurs(lire, cle);
  const actifs = new Set(annuaires.parEmail.values());
  for (const choisi of annuaires.reglees.values()) if (choisi) actifs.add(choisi);
  const actifsVerifies = new Set(
    (await db.utilisateur.findMany({ where: { id: { in: [...actifs] }, actif: true, anonymiseLe: null }, select: { id: true } })).map((u) => u.id),
  );
  const contacts = await annuaire();
  const issues = await correspondancesIssues(sortants, lire, cle, maintenant);
  const issueDe = (appel: AppelFlunter) => issueDeLAppel(appel, issues.reglees, issues.libelles);
  // Les libellés Flunter de chaque résultat, pour reconnaître une opposition.
  const libellesConnus = new Map(
    (await db.referentielFlunter.findMany({ where: { genre: "ISSUE" }, select: { cle: true, libelle: true } })).map((r) => [Number(r.cle), r.libelle]),
  );
  const libelleDe = (appel: AppelFlunter) => (appel.issue === null ? null : (issues.libelles.get(appel.issue) ?? libellesConnus.get(appel.issue) ?? null));
  const provenances = await provenancesDesCampagnes(sortants.flatMap((a) => (a.campagneUuid ? [a.campagneUuid] : [])));
  const appelsParContact = new Map<string, AppelFlunter[]>();

  for (const appel of sortants) {
    const repere = `${appel.contactNom ?? appel.numero ?? "Appel"} — ${appel.le.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" })}`;
    if (connus.has(appel.uuid)) {
      bilan.dejaConnus += 1;
      continue;
    }
    if (EN_COURS.has(appel.statut)) {
      bilan.ecartes.push({ repere, motif: "Appel pas encore terminé dans Flunter : il sera repris à la prochaine relecture." });
      continue;
    }
    const contact = await contactDeLAppel(appel, contacts, lire, cle);

    // L'OPPOSITION D'ABORD, quel que soit l'auteur (décision de Louis).
    let oppositionPoseeLe: Date | null = null;
    if (contact && contact !== "PLUSIEURS" && !contact.optOut && libelleDitOpposition(libelleDe(appel))) {
      if (await poserOppositionDepuisFlunter(contact.id, contexte, maintenant)) {
        bilan.oppositionsPosees += 1;
        oppositionPoseeLe = maintenant;
      }
      contact.optOut = true;
    }

    const auteurId = auteurDeLAppel(appel, annuaires, actifsVerifies);
    if (!auteurId) {
      if (contact === null) {
        bilan.ecartes.push({ repere, motif: "Ni l'auteur ni le contact ne sont connus du CRM : appel non gardé." });
        continue;
      }
      await db.appelFlunterSansAuteur.createMany({
        data: [
          {
            appelUuid: appel.uuid,
            le: appel.le,
            dureeSecondes: appel.dureeSecondes,
            issueFlunter: appel.issue,
            flunterUserUuid: appel.auteurUuid,
            flunterUserEmail: appel.auteurEmail ?? (appel.auteurUuid ? (annuaires.flunter.get(appel.auteurUuid)?.email ?? null) : null),
            flunterUserNom: appel.auteurNom ?? (appel.auteurUuid ? (annuaires.flunter.get(appel.auteurUuid)?.nom ?? null) : null),
            campagneUuid: appel.campagneUuid,
            contactId: contact === "PLUSIEURS" ? null : contact.id,
            oppositionPoseeLe,
          },
        ],
        skipDuplicates: true,
      });
      bilan.sansAuteur += 1;
      continue;
    }
    if (contact === "PLUSIEURS") {
      bilan.ecartes.push({ repere, motif: "Ce numéro appartient à plusieurs contacts du CRM : à consigner à la main sur le bon." });
      continue;
    }
    if (!contact) {
      await garderAppelInconnu(appel, issueDe(appel), auteurId, lire, cle, new Set());
      bilan.inconnus += 1;
      continue;
    }
    if (contact.optOut) {
      bilan.ecartes.push({ repere, motif: `${contact.nom} est opposé(e) au démarchage : l'appel n'est pas consigné.` });
      continue;
    }
    const cree = await consignerALAuteur(appel, contact, auteurId, provenanceDe(appel.campagneUuid, provenances), issueDe(appel), contexte);
    if (cree.succes) {
      bilan.consignes += 1;
      appelsParContact.set(contact.id, [...(appelsParContact.get(contact.id) ?? []), appel]);
    } else bilan.ecartes.push({ repere, motif: cree.message });
  }

  bilan.retour = await refleterEtatFlunter(appelsParContact, issues, contexte, { lire, cle, maintenant, pause, source: SOURCE_FLUNTER });
  return reussite(bilan);
}

/** L'échange, à son AUTEUR réel, avec sa provenance (campagne, liste, BM). */
async function consignerALAuteur(
  appel: Pick<AppelFlunter, "uuid" | "le" | "dureeSecondes" | "transcription" | "resumeTranscription">,
  contact: { id: string; compteId: string | null },
  auteurId: string,
  provenance: Provenance,
  issue: string | null,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const cree = await creerActivite(
    {
      type: "APPEL",
      sens: "SORTANT",
      sujet: `Appel Flunter (${duree(appel.dureeSecondes)})`,
      dateActivite: appel.le.toISOString(),
      contactId: contact.id,
      compteId: contact.compteId,
      issueAppel: issue,
      auteurId,
    },
    contexte,
    { source: SOURCE_FLUNTER, sourceId: cleAppel(appel.uuid), transcription: appel.transcription, resumeTranscription: appel.resumeTranscription },
  );
  if (!cree.succes) return cree;
  await db.provenanceAppelFlunter.createMany({
    data: [{ activiteId: cree.donnees.id, campagneUuid: provenance.campagneUuid, listeId: provenance.listeId, listeNom: provenance.listeNom, bmId: provenance.bmId }],
    skipDuplicates: true,
  });
  return reussite({ id: cree.donnees.id });
}

// -----------------------------------------------------------------------------
//  Les appels à auteur à confirmer
// -----------------------------------------------------------------------------

export type AppelAConfirmer = {
  id: string;
  le: Date;
  dureeSecondes: number;
  resultat: string | null;
  appelant: string;
  contact: { id: string; nom: string; compte: string | null } | null;
  oppositionPosee: boolean;
};

export async function listerAppelsSansAuteur(contexte: Contexte): Promise<ResultatService<{ appels: AppelAConfirmer[]; choix: { id: string; libelle: string }[] }>> {
  const refus = refusEquipe(contexte);
  if (refus) return refus;
  const lignes = await db.appelFlunterSansAuteur.findMany({
    where: { traiteLe: null },
    orderBy: { le: "desc" },
    take: 200,
    select: {
      id: true, le: true, dureeSecondes: true, issueFlunter: true, flunterUserEmail: true, flunterUserNom: true, oppositionPoseeLe: true,
      contact: { select: { id: true, prenom: true, nom: true, compte: { select: { nom: true } } } },
    },
  });
  const libelles = new Map(
    (await db.referentielFlunter.findMany({ where: { genre: "ISSUE" }, select: { cle: true, libelle: true } })).map((r) => [Number(r.cle), r.libelle]),
  );
  const personnes = await db.utilisateur.findMany({
    where: { actif: true, anonymiseLe: null },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    select: { id: true, prenom: true, nom: true },
  });
  return reussite({
    appels: lignes.map((l) => ({
      id: l.id,
      le: l.le,
      dureeSecondes: l.dureeSecondes,
      resultat: l.issueFlunter === null ? null : (libelles.get(l.issueFlunter) ?? null),
      appelant: l.flunterUserNom ?? l.flunterUserEmail ?? "Appelant inconnu de Flunter",
      contact: l.contact ? { id: l.contact.id, nom: nomComplet(l.contact.prenom, l.contact.nom), compte: l.contact.compte?.nom ?? null } : null,
      oppositionPosee: l.oppositionPoseeLe !== null,
    })),
    choix: personnes.map((p) => ({ id: p.id, libelle: nomComplet(p.prenom, p.nom) })),
  });
}

const schemaConfirmation = z.object({
  id: z.string().min(1),
  auteurId: z.string().min(1, "Choisissez l'auteur de l'appel."),
  /** Retenir ce choix pour les prochains appels de cet utilisateur Flunter. */
  memoriser: z.boolean().default(false),
});

/**
 * CONFIRMER L'AUTEUR d'un appel mis de côté : l'échange naît, à son nom, avec
 * sa provenance, journalisé. Si l'auteur l'a importé lui-même entre-temps,
 * rien n'est recréé. Le contact devenu opposé : l'appel n'est pas consigné.
 */
export async function confirmerAuteurAppel(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ activiteId: string | null }>> {
  const refus = refusEquipe(contexte);
  if (refus) return refus;
  const analyse = schemaConfirmation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { id, auteurId, memoriser } = analyse.data;

  const ligne = await db.appelFlunterSansAuteur.findUnique({ where: { id } });
  if (!ligne || ligne.traiteLe) return echecIntrouvable("Cet appel a déjà été traité.");
  const auteur = await db.utilisateur.findFirst({ where: { id: auteurId, actif: true, anonymiseLe: null }, select: { id: true } });
  if (!auteur) return echec("Choisissez une personne active du CRM.", { auteurId: ["Personne introuvable ou désactivée."] });

  if (memoriser && ligne.flunterUserUuid) {
    const resultat = await enregistrerCorrespondanceFlunter({ flunterUuid: ligne.flunterUserUuid, utilisateurId: auteurId, email: ligne.flunterUserEmail, nom: ligne.flunterUserNom }, contexte);
    if (!resultat.succes) return resultat;
  }

  let activiteId: string | null = null;
  const deja = await db.activite.findUnique({ where: { sourceExterneId: cleAppel(ligne.appelUuid) }, select: { id: true } });
  if (deja) activiteId = deja.id;
  else if (ligne.contactId) {
    const contact = await db.contact.findUnique({ where: { id: ligne.contactId }, select: { id: true, compteId: true, optOut: true, archiveLe: true } });
    if (contact && !contact.optOut && !contact.archiveLe) {
      const provenances = await provenancesDesCampagnes(ligne.campagneUuid ? [ligne.campagneUuid] : []);
      const issues = await db.issueFlunter.findMany({ select: { valeurFlunter: true, issueAppel: true } });
      const reglee = ligne.issueFlunter === null ? null : (issues.find((i) => i.valeurFlunter === ligne.issueFlunter)?.issueAppel ?? null);
      const cree = await consignerALAuteur(
        { uuid: ligne.appelUuid, le: ligne.le, dureeSecondes: ligne.dureeSecondes, transcription: null, resumeTranscription: null },
        contact,
        auteurId,
        provenanceDe(ligne.campagneUuid, provenances),
        reglee,
        contexte,
      );
      if (!cree.succes) return cree;
      activiteId = cree.donnees.id;
    }
  }
  await db.appelFlunterSansAuteur.update({
    where: { id },
    data: { traiteLe: maintenant, traiteParId: contexte.utilisateurId, auteurId, activiteId },
  });
  return reussite({ activiteId });
}

/** Écarter un appel mis de côté (un essai, un appelant hors de l'équipe) : il n'est pas consigné. */
export async function ignorerAppelSansAuteur(id: string, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<{ id: string }>> {
  const refus = refusEquipe(contexte);
  if (refus) return refus;
  const fait = await db.appelFlunterSansAuteur.updateMany({ where: { id, traiteLe: null }, data: { traiteLe: maintenant, traiteParId: contexte.utilisateurId, ignore: true } });
  if (fait.count === 0) return echecIntrouvable("Cet appel a déjà été traité.");
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  La correspondance Flunter ↔ CRM (Administration › Aide à l'appel)
// -----------------------------------------------------------------------------

export type LigneCorrespondance = {
  flunterUuid: string;
  email: string | null;
  nom: string | null;
  /** L'utilisateur du CRM retenu (réglé, sinon proposé par l'adresse). */
  utilisateurId: string | null;
  /** Vrai quand la ligne est RÉGLÉE ; faux quand elle n'est qu'une proposition. */
  reglee: boolean;
};

export async function lireCorrespondancesFlunter(
  contexte: Contexte,
  options: Options = {},
): Promise<ResultatService<{ lignes: LigneCorrespondance[]; choix: { id: string; libelle: string }[]; message: string | null }>> {
  const eteinte = refusFonctionEteinte("LISTES_PAR_BM") ?? refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "GERER_MODELES_ACCROCHE");
  if (refus) return refus;
  const [reglees, personnes] = await Promise.all([
    db.correspondanceFlunter.findMany({ select: { flunterUuid: true, email: true, nom: true, utilisateurId: true } }),
    db.utilisateur.findMany({ where: { actif: true, anonymiseLe: null }, orderBy: [{ prenom: "asc" }, { nom: "asc" }], select: { id: true, prenom: true, nom: true, email: true } }),
  ]);
  const parEmail = new Map(personnes.filter((p) => p.email).map((p) => [p.email.trim().toLowerCase(), p.id]));
  const parUuid = new Map(reglees.map((r) => [r.flunterUuid, r]));
  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  let message: string | null = null;
  let flunter: UtilisateurFlunter[] = [];
  if (!cle) message = "La clé d'API de Flunter n'est pas au coffre : la liste des utilisateurs Flunter s'affichera dès qu'elle y sera.";
  else {
    const lus = await lireUtilisateursFlunter(options.lire ?? (fetch as unknown as LecteurFlunter), cle);
    if (lus.succes) flunter = lus.donnees;
    else message = `Flunter ne donne pas la liste de ses utilisateurs : ${lus.message} (une clé de manager est nécessaire).`;
  }
  const lignes: LigneCorrespondance[] = flunter.map((u) => {
    const reglee = parUuid.get(u.uuid);
    return {
      flunterUuid: u.uuid,
      email: u.email,
      nom: u.nom,
      utilisateurId: reglee ? reglee.utilisateurId : u.email ? (parEmail.get(u.email.trim().toLowerCase()) ?? null) : null,
      reglee: !!reglee,
    };
  });
  // Les correspondances réglées d'utilisateurs que Flunter ne liste plus restent visibles.
  for (const r of reglees) if (!flunter.some((u) => u.uuid === r.flunterUuid)) lignes.push({ flunterUuid: r.flunterUuid, email: r.email, nom: r.nom, utilisateurId: r.utilisateurId, reglee: true });
  return reussite({ lignes, choix: personnes.map((p) => ({ id: p.id, libelle: nomComplet(p.prenom, p.nom) })), message });
}

const schemaCorrespondance = z.object({
  flunterUuid: z.string().min(1),
  /** Vide = « personne du CRM » : ses appels sont mis de côté. */
  utilisateurId: z.string().nullable().default(null),
  email: z.string().nullable().optional(),
  nom: z.string().nullable().optional(),
});

/** Règle (ou corrige) la correspondance d'un utilisateur Flunter ; journalisée (objet `CORRESPONDANCE_FLUNTER`). */
export async function enregistrerCorrespondanceFlunter(entree: unknown, contexte: Contexte): Promise<ResultatService<{ flunterUuid: string }>> {
  const eteinte = refusFonctionEteinte("LISTES_PAR_BM");
  if (eteinte) return eteinte;
  // Qui règle l'aide à l'appel, ou qui confirme les auteurs (« retenir ce choix »).
  const refus = exigerPermission(contexte, aLaPermission(contexte, "GERER_MODELES_ACCROCHE") ? "GERER_MODELES_ACCROCHE" : PERMISSION_EQUIPE);
  if (refus) return refus;
  const analyse = schemaCorrespondance.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { flunterUuid, email = null, nom = null } = analyse.data;
  const utilisateurId = analyse.data.utilisateurId || null;
  if (utilisateurId && !(await db.utilisateur.findFirst({ where: { id: utilisateurId, actif: true }, select: { id: true } }))) {
    return echec("Choisissez une personne active du CRM.", { utilisateurId: ["Personne introuvable ou désactivée."] });
  }
  await db.$transaction(async (transaction) => {
    const avant = await transaction.correspondanceFlunter.findUnique({ where: { flunterUuid } });
    if (!avant) {
      await transaction.correspondanceFlunter.create({ data: { flunterUuid, email, nom, utilisateurId } });
      await journaliserCreation(transaction, "CORRESPONDANCE_FLUNTER", flunterUuid, contexte);
      return;
    }
    const apres = await transaction.correspondanceFlunter.update({ where: { flunterUuid }, data: { utilisateurId, email: email ?? avant.email, nom: nom ?? avant.nom } });
    await journaliserModification(transaction, "CORRESPONDANCE_FLUNTER", flunterUuid, avant, apres, contexte);
  });
  return reussite({ flunterUuid });
}
