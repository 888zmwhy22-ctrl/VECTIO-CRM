/**
 * =============================================================================
 *  Service — Mail de réponse négative (no go) (23/12/2026, décision de Louis)
 * =============================================================================
 *  DES MODÈLES PRÉ-ENREGISTRÉS, gérés par `GERER_MODELES_MAILS` (Founders et
 *  Admin CRM) : nom, objet, texte, avec {prénom}, {poste} et {entreprise}.
 *  Créer, corriger, archiver, restaurer — rien en « voir comme »
 *  (`exigerPermission`), tout au journal (objet `MODELE_MAIL_NO_GO`), rien ne
 *  se supprime (règle 8).
 *
 *  LE CRM N'ENVOIE RIEN (règle 25 inchangée) : sur la fiche d'un candidat en
 *  no go, il compose un lien `mailto:` pré-rempli (`lienMailNoGo`, pur) que la
 *  messagerie de qui clique ouvre. « Marquer comme envoyé » garde la trace du
 *  geste sur le candidat (`mailNoGoEnvoyeLe`, journalisé) — le droit de
 *  modifier la fiche, jamais en « voir comme ».
 *
 *  LES VARIABLES : {prénom} = celui du candidat ; {poste} = l'intitulé du
 *  dernier besoin où il a été positionné, sinon son poste ; {entreprise} = la
 *  société du groupe qui le porte. Ce qui manque reste dit (« le poste »),
 *  jamais inventé.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { lienMailNoGo, type ValeursMailNoGo } from "@/lib/mail-no-go";
import { schemaModeleMailNoGo } from "@/lib/validations";
import {
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne } from "@/lib/services/visibilite";
import { journaliserArchivage, journaliserCreation, journaliserModification } from "@/lib/services/journal";

/** Le bouton et les gestes de gestion : la même décision que le service. */
export function peutGererLesModelesMail(contexte: Contexte): boolean {
  return !contexte.observateur && aLaPermission(contexte, "GERER_MODELES_MAILS");
}

/** Les modèles ACTIFS, proposés sur la fiche d'un candidat en no go. */
export async function listerModelesMailNoGo(contexte: Contexte) {
  if (!contexte.utilisateurId) return [];
  return db.modeleMailNoGo.findMany({
    where: { archiveLe: null },
    orderBy: [{ nom: "asc" }, { id: "asc" }],
    select: { id: true, nom: true, objet: true, corps: true },
  });
}

/** L'écran d'administration : actifs et archivés, pour qui gère. */
export async function lireAdministrationModelesMail(contexte: Contexte) {
  const refus = exigerPermission(contexte, "GERER_MODELES_MAILS");
  if (refus) return refus;
  const modeles = await db.modeleMailNoGo.findMany({
    orderBy: [{ archiveLe: { sort: "asc", nulls: "first" } }, { nom: "asc" }, { id: "asc" }],
    select: { id: true, nom: true, objet: true, corps: true, archiveLe: true },
  });
  return reussite(modeles);
}

export async function creerModeleMailNoGo(entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaModeleMailNoGo.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_MAILS");
  if (refus) return refus;
  const cree = await db.$transaction(async (transaction) => {
    const modele = await transaction.modeleMailNoGo.create({
      data: { ...analyse.data, creeParId: contexte.utilisateurId },
      select: { id: true },
    });
    await journaliserCreation(transaction, "MODELE_MAIL_NO_GO", modele.id, contexte);
    return modele;
  });
  return reussite(cree);
}

export async function modifierModeleMailNoGo(id: string, entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaModeleMailNoGo.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_MAILS");
  if (refus) return refus;
  const actuel = await db.modeleMailNoGo.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce modèle n'existe plus.");
  if (actuel.archiveLe) return echecEtat("Ce modèle est archivé : restaurez-le pour le corriger.");
  await db.$transaction(async (transaction) => {
    const modifie = await transaction.modeleMailNoGo.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "MODELE_MAIL_NO_GO", id, actuel, modifie, contexte);
  });
  return reussite({ id });
}

export async function archiverModeleMailNoGo(
  id: string,
  archiver: boolean,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const refus = exigerPermission(contexte, "GERER_MODELES_MAILS");
  if (refus) return refus;
  const actuel = await db.modeleMailNoGo.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce modèle n'existe plus.");
  if (archiver === (actuel.archiveLe !== null)) return reussite({ id });
  await db.$transaction(async (transaction) => {
    await transaction.modeleMailNoGo.update({
      where: { id },
      data: archiver ? { archiveLe: maintenant, archiveParId: contexte.utilisateurId } : { archiveLe: null, archiveParId: null },
    });
    await journaliserArchivage(transaction, "MODELE_MAIL_NO_GO", id, archiver ? "ARCHIVAGE" : "RESTAURATION", contexte);
  });
  return reussite({ id });
}

export type MailNoGoDuCandidat = {
  email: string | null;
  valeurs: ValeursMailNoGo;
  modeles: { id: string; nom: string; lien: string | null }[];
  envoyeLe: Date | null;
  envoyePar: string | null;
};

/**
 * Ce que la fiche d'un candidat en no go montre : un lien `mailto:` par
 * modèle actif. `null` pour un candidat qui n'est pas en no go, ou qu'on ne
 * voit pas.
 */
export async function lireMailNoGoDuCandidat(candidatId: string, contexte: Contexte): Promise<MailNoGoDuCandidat | null> {
  if (!contexte.utilisateurId) return null;
  const candidat = await db.candidat.findUnique({
    where: { id: candidatId },
    select: {
      prenom: true,
      email: true,
      titre: true,
      statut: true,
      entite: true,
      proprietaireId: true,
      anonymiseLe: true,
      mailNoGoEnvoyeLe: true,
      mailNoGoEnvoyePar: { select: { prenom: true, nom: true } },
      missions: MISSIONS_QUI_OCCUPENT,
      positionnements: {
        orderBy: [{ creeLe: "desc" }, { id: "asc" }],
        take: 1,
        select: { besoin: { select: { titre: true } } },
      },
    },
  });
  if (!candidat || candidat.anonymiseLe || candidat.statut !== "ECARTE") return null;
  if (refusSurPersonne(contexte, await perimetreDe(contexte), candidat)) return null;

  const societe = candidat.entite ? await db.societe.findUnique({ where: { code: candidat.entite }, select: { nom: true } }) : null;
  const valeurs: ValeursMailNoGo = {
    prenom: candidat.prenom,
    poste: candidat.positionnements[0]?.besoin.titre ?? candidat.titre ?? "le poste",
    entreprise: societe?.nom ?? "notre société",
  };
  const modeles = await listerModelesMailNoGo(contexte);
  return {
    email: candidat.email,
    valeurs,
    modeles: modeles.map((modele) => ({
      id: modele.id,
      nom: modele.nom,
      lien: candidat.email ? lienMailNoGo(candidat.email, modele, valeurs) : null,
    })),
    envoyeLe: candidat.mailNoGoEnvoyeLe,
    envoyePar: candidat.mailNoGoEnvoyePar ? `${candidat.mailNoGoEnvoyePar.prenom} ${candidat.mailNoGoEnvoyePar.nom}` : null,
  };
}

/** « Marquer comme envoyé » : la trace du geste, sur la fiche, journalisée. */
export async function marquerMailNoGoEnvoye(
  candidatId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const actuel = await db.candidat.findUnique({ where: { id: candidatId } });
  if (!actuel) return echecIntrouvable("Ce candidat n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refus) return refus;
  if (actuel.anonymiseLe || actuel.archiveLe) return echecEtat("Ce candidat est archivé ou anonymisé.");
  if (actuel.statut !== "ECARTE") return echecEtat("Ce candidat n'est pas en no go : aucune réponse négative à marquer.");
  await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({
      where: { id: candidatId },
      data: { mailNoGoEnvoyeLe: maintenant, mailNoGoEnvoyeParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "CANDIDAT", candidatId, actuel, modifie, contexte);
  });
  return reussite({ id: candidatId });
}
