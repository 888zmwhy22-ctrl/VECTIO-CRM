/**
 * =============================================================================
 *  Service — Les appels Flunter vers des contacts inconnus du CRM
 * =============================================================================
 *  Décision de Louis du 08/12/2026. Un appel passé dans Flunter à quelqu'un
 *  que le CRM ne connaît pas n'est pas consigné « dans le vide » (règle 25) :
 *  l'import le GARDE (`appels_flunter_inconnus`, `flunter.ts`), et celui qui
 *  a appelé décide, depuis Mes connexions :
 *
 *  · « CRÉER LE CONTACT » ouvre le formulaire ORDINAIRE, pré-rempli comme
 *    depuis un export LinkedIn (`analyserChampsContact` : compte proposé par
 *    la clé d'entreprise, doublon, opposition). La création passe par
 *    `creerContactPrerempli`, donc par toutes les vérifications d'une saisie
 *    — dédoublonnage, opposition au démarchage (règle 4), droits, journal —,
 *    plus une de plus : le MÊME NUMÉRO (`cleTelephone`). L'appel est alors
 *    consigné sur la fiche créée, comme un cold call importé.
 *  · « IGNORER » le retire de la liste.
 *
 *  DONNÉE MINIMALE ET PROVISOIRE : dans les deux cas, l'identité lue chez
 *  Flunter est EFFACÉE de la ligne ; seul l'identifiant de l'appel reste,
 *  pour ne pas le reproposer. Chacun ne voit et ne traite que SES appels.
 *  Interrupteur `CONNEXION_FLUNTER` (règle 40).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { cleTelephone } from "@/lib/dedoublonnage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { ISSUES_APPEL } from "@/lib/referentiels";
import { formaterDateHeure, nomComplet } from "@/lib/utils";
import { creerActivite } from "@/lib/services/activites";
import { echec, echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { SOURCE_FLUNTER } from "@/lib/services/flunter";
import { analyserChampsContact, creerContactPrerempli, type LectureContact } from "@/lib/services/pre-remplissage";
import type { Contact } from "@/generated/prisma/client";

/** Au-delà, la liste le dit plutôt que de s'allonger sans fin. */
const LIGNES_MAX = 100;

const IDENTITE_EFFACEE = {
  prenom: null,
  nom: null,
  email: null,
  telephone: null,
  entreprise: null,
  poste: null,
  flunterContactUuid: null,
} as const;

export type AppelInconnu = {
  id: string;
  le: Date;
  dureeSecondes: number;
  issue: string | null;
  nom: string;
  telephone: string | null;
  entreprise: string | null;
  poste: string | null;
};

/** « Rappeler le… » est un libellé de saisie : ici, l'issue seule. */
const libelleIssue = (valeur: string | null) =>
  ISSUES_APPEL.find((issue) => issue.valeur === valeur)?.libelle.replace(/ le…$/, "") ?? null;

/** SES appels encore à décider, du plus récent au plus ancien. */
export async function listerAppelsInconnus(
  contexte: Contexte,
): Promise<ResultatService<{ lignes: AppelInconnu[]; total: number }>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return reussite({ lignes: [], total: 0 });
  const ou = { utilisateurId: contexte.utilisateurId, traiteLe: null };
  const [lignes, total] = await Promise.all([
    db.appelFlunterInconnu.findMany({ where: ou, orderBy: { le: "desc" }, take: LIGNES_MAX }),
    db.appelFlunterInconnu.count({ where: ou }),
  ]);
  return reussite({
    total,
    lignes: lignes.map((ligne) => ({
      id: ligne.id,
      le: ligne.le,
      dureeSecondes: ligne.dureeSecondes,
      issue: libelleIssue(ligne.issueAppel),
      nom: nomComplet(ligne.prenom, ligne.nom) || "Sans nom",
      telephone: ligne.telephone,
      entreprise: ligne.entreprise,
      poste: ligne.poste,
    })),
  });
}

/** La ligne, si elle est à soi et pas encore traitée. */
async function sonAppel(id: string, contexte: Contexte) {
  if (!contexte.utilisateurId) return null;
  const ligne = await db.appelFlunterInconnu.findUnique({ where: { id } });
  return ligne && ligne.utilisateurId === contexte.utilisateurId && !ligne.traiteLe ? ligne : null;
}

/** Ce que le formulaire « Nouveau contact » reçoit pour partir de cet appel. */
export async function lireAppelInconnuPourContact(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ lecture: LectureContact; resume: string }>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  const refus = exigerDroit(contexte, "creer", "CONTACT");
  if (refus) return refus;
  const ligne = await sonAppel(id, contexte);
  if (!ligne) return echecIntrouvable("Cet appel n'est plus à traiter.");

  const champs = {
    prenom: ligne.prenom,
    nom: ligne.nom,
    email: ligne.email,
    telephone: ligne.telephone,
    linkedinUrl: null,
    intitulePoste: ligne.poste,
    localisation: null,
    entreprise: ligne.entreprise,
  };
  const issue = libelleIssue(ligne.issueAppel);
  return reussite({
    lecture: { issue: "LU", origine: null, champs, ...(await analyserChampsContact(champs, contexte)) },
    resume: `Appel du ${formaterDateHeure(ligne.le)}${issue ? ` · ${issue}` : ""}. Il sera consigné sur la fiche créée.`,
  });
}

/** Un contact actif qui porte déjà ce numéro, et qui le suit. */
async function memeNumero(telephone: string | null): Promise<{ porteur: string | null } | null> {
  const cle = cleTelephone(telephone);
  if (!cle) return null;
  // Comparé EN MÉMOIRE, comme l'annuaire de l'import : un numéro s'écrit de
  // dix façons (« 06 12… », « +33 6… »), et seule `cleTelephone` les rapproche.
  const candidats = await db.contact.findMany({
    where: { ...ACTIF, OR: [{ telephone: { not: null } }, { mobile: { not: null } }, { mobilePerso: { not: null } }] },
    select: { telephone: true, mobile: true, mobilePerso: true, proprietaire: { select: { prenom: true, nom: true } } },
  });
  const trouve = candidats.find((c) => [c.telephone, c.mobile, c.mobilePerso].some((n) => cleTelephone(n) === cle));
  return trouve ? { porteur: trouve.proprietaire ? nomComplet(trouve.proprietaire.prenom, trouve.proprietaire.nom) : null } : null;
}

/**
 * Crée le contact par la création ordinaire, puis consigne l'appel sur sa
 * fiche et efface l'identité gardée. Le numéro est revérifié ICI : entre
 * l'import et le clic, un collègue a pu créer la fiche.
 */
export async function creerContactDepuisAppel(
  id: string,
  contact: unknown,
  nouveauCompte: unknown | null,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<Contact>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  const refus = exigerDroit(contexte, "creer", "CONTACT");
  if (refus) return refus;
  const ligne = await sonAppel(id, contexte);
  if (!ligne) return echecIntrouvable("Cet appel n'est plus à traiter.");

  const telephones = contact && typeof contact === "object" ? [(contact as Record<string, unknown>).mobile, (contact as Record<string, unknown>).telephone] : [];
  for (const numero of [ligne.telephone, ...telephones]) {
    const existant = await memeNumero(typeof numero === "string" ? numero : null);
    if (existant) {
      return echec(
        `Un contact du CRM porte déjà ce numéro${existant.porteur ? `, suivi par ${existant.porteur}` : ""} : l'appel lui sera rattaché au prochain import de vos appels. Ignorez celui-ci.`,
      );
    }
  }

  const cree = await creerContactPrerempli(contact, nouveauCompte, contexte);
  if (!cree.succes) return cree;

  // La décision est prise : l'appel quitte la liste, l'identité gardée part.
  await db.appelFlunterInconnu.update({
    where: { id },
    data: { ...IDENTITE_EFFACEE, traiteLe: maintenant, contactId: cree.donnees.id },
  });
  // L'appel devient un cold call sur la fiche, avec la même clé qu'un import :
  // un import suivant ne le doublera pas.
  await creerActivite(
    {
      type: "APPEL",
      sens: "SORTANT",
      sujet: "Appel Flunter",
      dateActivite: ligne.le.toISOString(),
      contactId: cree.donnees.id,
      compteId: cree.donnees.compteId,
      issueAppel: ligne.issueAppel,
    },
    contexte,
    { source: SOURCE_FLUNTER, sourceId: `flunter:${ligne.appelUuid}` },
  );
  return cree;
}

/** « Ignorer » : l'appel quitte la liste, son identité gardée est effacée. */
export async function ignorerAppelInconnu(id: string, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<null>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  // Le même droit que l'import (`exigerDroit` refuse aussi « voir comme »).
  const refus = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refus) return refus;
  const ligne = await sonAppel(id, contexte);
  if (!ligne) return echecIntrouvable("Cet appel n'est plus à traiter.");
  await db.appelFlunterInconnu.updateMany({
    where: { id, traiteLe: null },
    data: { ...IDENTITE_EFFACEE, traiteLe: maintenant },
  });
  return reussite(null);
}
