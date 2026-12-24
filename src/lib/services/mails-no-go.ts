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
 *  messagerie de qui clique ouvre. OUVRIR LE MAIL POSE LA TRACE TOUT SEUL
 *  (24/12/2026, décision de Louis, qui retire « Marquer comme envoyé ») :
 *  `tracerMailNoGoOuvert` écrit « mail de no go ouvert le … par … » dans la
 *  colonne d'avant (`mailNoGoEnvoyeLe`, valeur inchangée, règle 14 — seul le
 *  libellé dit « ouvert » : le CRM ne sait pas si le mail est parti). Le droit
 *  de modifier la fiche, jamais en « voir comme ».
 *
 *  « ÉCARTER ET RÉPONDRE » (`ecarterEtRepondre`) : UN geste qui écarte par le
 *  chemin ordinaire (`changerStatutCandidat`, ses droits, son journal) puis
 *  pose la même trace et rend le lien du modèle CHOISI — aucun modèle par
 *  défaut quand il y en a plusieurs. Tout se vérifie AVANT d'écarter : sans
 *  adresse ou sans modèle, rien ne s'écrit.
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
import { MISSIONS_QUI_OCCUPENT, STATUTS_EN_RECRUTEMENT, refusSurPersonne } from "@/lib/services/visibilite";
import { journaliserArchivage, journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { changerStatutCandidat } from "@/lib/services/candidats";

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
  /** Écarté : la carte « Ouvrir le mail ». En recrutement : « Écarter et répondre ». */
  ecarte: boolean;
  email: string | null;
  valeurs: ValeursMailNoGo;
  modeles: { id: string; nom: string; lien: string | null }[];
  ouvertLe: Date | null;
  ouvertPar: string | null;
};

/** Le message quand aucun modèle n'existe : il dit où les créer. */
export const SANS_MODELE_MAIL_NO_GO =
  "Aucun modèle de mail no go : les Founders les créent dans Administration › Modèles de mail no go.";

/**
 * Ce que la fiche montre : un lien `mailto:` par modèle actif, pour un
 * candidat en no go (« Ouvrir le mail ») ou encore en recrutement (« Écarter et
 * répondre »). `null` pour les autres, et pour un candidat qu'on ne voit pas.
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
  if (!candidat || candidat.anonymiseLe) return null;
  const ecarte = candidat.statut === "ECARTE";
  if (!ecarte && !STATUTS_EN_RECRUTEMENT.includes(candidat.statut)) return null;
  if (refusSurPersonne(contexte, await perimetreDe(contexte), candidat)) return null;

  const societe = candidat.entite ? await db.societe.findUnique({ where: { code: candidat.entite }, select: { nom: true } }) : null;
  const valeurs: ValeursMailNoGo = {
    prenom: candidat.prenom,
    poste: candidat.positionnements[0]?.besoin.titre ?? candidat.titre ?? "le poste",
    entreprise: societe?.nom ?? "notre société",
  };
  const modeles = await listerModelesMailNoGo(contexte);
  return {
    ecarte,
    email: candidat.email,
    valeurs,
    modeles: modeles.map((modele) => ({
      id: modele.id,
      nom: modele.nom,
      lien: candidat.email ? lienMailNoGo(candidat.email, modele, valeurs) : null,
    })),
    ouvertLe: candidat.mailNoGoEnvoyeLe,
    ouvertPar: candidat.mailNoGoEnvoyePar ? `${candidat.mailNoGoEnvoyePar.prenom} ${candidat.mailNoGoEnvoyePar.nom}` : null,
  };
}

/**
 * Le lien d'UN modèle actif pour ce candidat, ou le refus qui dit ce qui
 * manque (adresse, modèle). N'écrit rien.
 */
async function lienDuModele(
  candidat: { email: string | null; prenom: string; titre: string | null; entite: string | null; id: string },
  modeleId: string,
): Promise<ResultatService<{ lien: string }>> {
  const modeles = await db.modeleMailNoGo.count({ where: { archiveLe: null } });
  if (modeles === 0) return echecEtat(SANS_MODELE_MAIL_NO_GO);
  if (!candidat.email) return echecEtat("Ce candidat n'a pas d'adresse e-mail : renseignez-la sur la fiche pour lui répondre.");
  const modele = await db.modeleMailNoGo.findFirst({ where: { id: modeleId, archiveLe: null }, select: { objet: true, corps: true } });
  if (!modele) return echecEtat("Choisissez le modèle de mail à ouvrir.");
  const [positionnement, societe] = await Promise.all([
    db.positionnement.findFirst({
      where: { candidatId: candidat.id },
      orderBy: [{ creeLe: "desc" }, { id: "asc" }],
      select: { besoin: { select: { titre: true } } },
    }),
    candidat.entite ? db.societe.findUnique({ where: { code: candidat.entite }, select: { nom: true } }) : null,
  ]);
  const valeurs: ValeursMailNoGo = {
    prenom: candidat.prenom,
    poste: positionnement?.besoin.titre ?? candidat.titre ?? "le poste",
    entreprise: societe?.nom ?? "notre société",
  };
  return reussite({ lien: lienMailNoGo(candidat.email, modele, valeurs) });
}

/**
 * Ouvrir le mail d'un candidat en no go : la trace « ouvert le … par … » se
 * pose TOUTE SEULE, et le lien du modèle choisi revient à l'écran. Le droit de
 * modifier la fiche (`exigerDroitSurFiche`, donc rien en « voir comme »).
 */
export async function tracerMailNoGoOuvert(
  candidatId: string,
  modeleId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ lien: string }>> {
  if (typeof modeleId !== "string" || !modeleId) return echecEtat("Choisissez le modèle de mail à ouvrir.");
  const actuel = await db.candidat.findUnique({ where: { id: candidatId } });
  if (!actuel) return echecIntrouvable("Ce candidat n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refus) return refus;
  if (actuel.anonymiseLe || actuel.archiveLe) return echecEtat("Ce candidat est archivé ou anonymisé.");
  if (actuel.statut !== "ECARTE") return echecEtat("Ce candidat n'est pas en no go : aucune réponse négative à ouvrir.");
  const lien = await lienDuModele(actuel, modeleId);
  if (!lien.succes) return lien;
  await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({
      where: { id: candidatId },
      data: { mailNoGoEnvoyeLe: maintenant, mailNoGoEnvoyeParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "CANDIDAT", candidatId, actuel, modifie, contexte);
  });
  return lien;
}

/**
 * « Écarter et répondre » : un geste. Tout se vérifie d'abord (droit, adresse,
 * modèle) ; puis l'écart passe par le chemin ORDINAIRE (`changerStatutCandidat`
 * — ses refus, son journal), puis la trace et le lien (`tracerMailNoGoOuvert`).
 */
export async function ecarterEtRepondre(
  candidatId: string,
  modeleId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ lien: string }>> {
  if (typeof modeleId !== "string" || !modeleId) return echecEtat("Choisissez le modèle de mail à ouvrir.");
  const actuel = await db.candidat.findUnique({ where: { id: candidatId } });
  if (!actuel) return echecIntrouvable("Ce candidat n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refus) return refus;
  if (actuel.anonymiseLe || actuel.archiveLe) return echecEtat("Ce candidat est archivé ou anonymisé.");
  if (actuel.statut === "ECARTE") return echecEtat("Ce candidat est déjà en no go : ouvrez le mail depuis sa fiche.");
  if (!STATUTS_EN_RECRUTEMENT.includes(actuel.statut)) return echecEtat("Seul un candidat en recrutement s'écarte ainsi.");
  const verification = await lienDuModele(actuel, modeleId);
  if (!verification.succes) return verification;
  const ecart = await changerStatutCandidat(candidatId, { statut: "ECARTE" }, contexte);
  if (!ecart.succes) return ecart;
  return tracerMailNoGoOuvert(candidatId, modeleId, contexte, maintenant);
}
