/**
 * =============================================================================
 *  Service — Les gestes sur un rendez-vous Outlook (18/12/2026)
 * =============================================================================
 *  Lot « Outlook : RDV inconnus actionnables ». `rdv-outlook.ts` LIT l'agenda ;
 *  ce fichier porte les gestes qui en font quelque chose, sur le modèle des
 *  appels Flunter vers un inconnu (`flunter-inconnus.ts`) :
 *
 *  · LIER un invité inconnu à une fiche EXISTANTE : souvent la fiche existe,
 *    sans email. Le P+ est consigné sur elle, et l'adresse de l'invité est
 *    écrite sur la fiche — SEULEMENT si son email est vide (règle 5), et
 *    dédoublonnée (`verifierEmailLibre`, refus qui nomme qui suit l'autre
 *    fiche). Le rendez-vous suivant se reconnaît alors tout seul.
 *  · CRÉER le contact : « Nouveau contact » pré-rempli depuis l'invité (nom,
 *    adresse, entreprise PROPOSÉE depuis le domaine — jamais pour une
 *    messagerie grand public), par la création ordinaire
 *    (`creerContactPrerempli` : dédoublonnage, opposition au démarchage —
 *    règle 4 —, droits, journal ; un compte par `preparerCreationCompte`),
 *    puis le P+ sur la fiche créée.
 *  · ÉCARTER : « Ignorer », ou « Déjà consigné » pour un rendez-vous reconnu
 *    dont le P+ est déjà dans la fiche (saisi à la main, venu de Flunter). Une
 *    ligne technique (`rdvs_outlook_traites`, clé unique) l'empêche de revenir ;
 *    AUCUNE identité n'y est gardée.
 *
 *  RIEN NE VIENT DE LA DEMANDE que l'identifiant du rendez-vous, l'adresse de
 *  l'invité choisi et la fiche visée : chaque geste RELIT l'agenda chez
 *  Microsoft (`candidatsDe`), et refuse un rendez-vous qui n'est plus à
 *  traiter ou qui n'est pas dans SON agenda. Rien en « voir comme »
 *  (`exigerDroit`, `exigerDroitSurFiche`), aucune création automatique.
 *  Coupe-circuit `AGENDA_OUTLOOK` (règle 40).
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { contientTexte, formaterDateHeure, nomComplet } from "@/lib/utils";
import { domaineDeLAdresse, entrepriseDuDomaine, estDomaineGrandPublic, identiteDeLInvite } from "@/lib/domaines-email";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { listerContacts, modifierChampContact, verifierEmailLibre } from "@/lib/services/contacts";
import { analyserChampsContact, creerContactPrerempli, type LectureContact } from "@/lib/services/pre-remplissage";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import {
  candidatsDe,
  consignerLeRdv,
  dateRetenue,
  doublonAConfirmer,
  schemaConfirmation,
  SOURCE_RDV_OUTLOOK,
  type InviteInconnu,
  type RdvOutlookInconnu,
} from "@/lib/services/rdv-outlook";
import type { Activite, Contact } from "@/generated/prisma/client";

type Options = { appeler?: typeof fetch; maintenant?: Date };

/** Pourquoi un rendez-vous quitte la liste sans P+ consigné par le CRM. */
export const ISSUES_RDV_OUTLOOK_TRAITE = ["IGNORE", "DEJA_CONSIGNE"] as const;
export type IssueRdvOutlookTraite = (typeof ISSUES_RDV_OUTLOOK_TRAITE)[number];

const MESSAGE_PLUS_A_TRAITER =
  "Ce rendez-vous n'est plus à traiter : il a déjà été consigné ou écarté, ou il n'est pas dans votre agenda.";

/** Relit SON agenda ; rien d'autre ne fait foi. */
async function relire(contexte: Contexte, options: Options) {
  const candidats = await candidatsDe(contexte, options);
  if (candidats.etat === "non-connecte") return echec("Connectez votre compte Microsoft pour utiliser cette fonction.");
  if (candidats.etat === "erreur") return echec(candidats.message);
  if (candidats.etat !== "ok") return echecIntrouvable(MESSAGE_PLUS_A_TRAITER);
  return reussite(candidats);
}

/** Le rendez-vous inconnu et l'invité choisi — tels que l'agenda les rend. */
async function inconnuEtInvite(
  sourceId: string,
  /** L'adresse de l'invité, ou son rang dans la ligne (l'adresse d'un écran ne porte jamais d'email). */
  adresse: string | number,
  contexte: Contexte,
  options: Options,
): Promise<ResultatService<{ rdv: RdvOutlookInconnu; invite: InviteInconnu }>> {
  const lus = await relire(contexte, options);
  if (!lus.succes) return lus;
  const rdv = lus.donnees.inconnus.find((ligne) => ligne.sourceId === sourceId);
  if (!rdv) return echecIntrouvable(MESSAGE_PLUS_A_TRAITER);
  const invite =
    typeof adresse === "number" ? rdv.invites[adresse] : rdv.invites.find((i) => i.adresse === adresse.trim().toLowerCase());
  if (!invite) return echecIntrouvable("Cet invité n'est pas un interlocuteur inconnu de ce rendez-vous.");
  return reussite({ rdv, invite });
}

// -----------------------------------------------------------------------------
//  Écarter : « Ignorer », « Déjà consigné »
// -----------------------------------------------------------------------------

const schemaEcart = z.object({
  sourceId: z.string().trim().min(1, "Ce rendez-vous n'a pas d'identifiant Outlook."),
  issue: z.enum(ISSUES_RDV_OUTLOOK_TRAITE, { message: "Geste inconnu." }),
});

/**
 * Le rendez-vous quitte la liste et n'y revient jamais. IDEMPOTENT PAR LA
 * BASE (règle 25) : un second clic, ou deux onglets, ne font qu'une ligne.
 * Ne crée aucun échange : « Déjà consigné » dit que le P+ est DÉJÀ dans la
 * fiche, jamais qu'il faut l'écrire une seconde fois.
 */
export async function ecarterRdvOutlook(
  entree: unknown,
  contexte: Contexte,
  options: Options = {},
): Promise<ResultatService<{ issue: IssueRdvOutlookTraite }>> {
  const eteinte = refusFonctionEteinte("AGENDA_OUTLOOK");
  if (eteinte) return eteinte;
  // Le droit de consigner un échange (`exigerDroit` refuse aussi « voir comme »).
  const refus = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refus) return refus;
  const analyse = schemaEcart.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { sourceId, issue } = analyse.data;
  const utilisateurId = contexte.utilisateurId;
  if (!utilisateurId) return echecIntrouvable(MESSAGE_PLUS_A_TRAITER);

  // Déjà écarté par soi : le même clic, rejoué, réussit sans rien écrire.
  const deja = await db.rdvOutlookTraite.findUnique({
    where: { sourceExterneId: sourceId },
    select: { utilisateurId: true, issue: true },
  });
  if (deja) {
    return deja.utilisateurId === utilisateurId
      ? reussite({ issue: deja.issue as IssueRdvOutlookTraite })
      : echecIntrouvable(MESSAGE_PLUS_A_TRAITER);
  }

  const lus = await relire(contexte, options);
  if (!lus.succes) return lus;
  const present =
    lus.donnees.lignes.some((ligne) => ligne.sourceId === sourceId) ||
    lus.donnees.inconnus.some((ligne) => ligne.sourceId === sourceId);
  if (!present) return echecIntrouvable(MESSAGE_PLUS_A_TRAITER);

  await db.rdvOutlookTraite.createMany({
    data: [{ sourceExterne: SOURCE_RDV_OUTLOOK, sourceExterneId: sourceId, utilisateurId, issue }],
    skipDuplicates: true,
  });
  return reussite({ issue });
}

// -----------------------------------------------------------------------------
//  Lier à une fiche existante
// -----------------------------------------------------------------------------

export type ContactALier = {
  id: string;
  nom: string;
  intitulePoste: string | null;
  compte: string | null;
  /** L'email déjà saisi sur la fiche : il ne sera pas remplacé. */
  email: string | null;
};

/**
 * Les fiches à proposer pour « Lier » : la recherche de Comptes & contacts
 * (mêmes mots, même périmètre, toutes ses sociétés), sans les fiches grisées
 * d'un collègue — on ne les modifie pas — ni les opposés.
 */
export async function chercherContactsALier(saisie: string, contexte: Contexte): Promise<ContactALier[]> {
  const recherche = saisie.trim();
  // Elle ne sert qu'à LIER, un geste refusé en « voir comme » : rien à proposer.
  if (recherche.length < 2 || !contexte.utilisateurId || contexte.observateur) return [];
  const lus = await listerContacts({ recherche, societe: "toutes", parPage: 8 }, contexte);
  return lus.lignes
    .filter((contact) => !contact.grise && !contact.optOut)
    .map((contact) => ({
      id: contact.id,
      nom: nomComplet(contact.prenom, contact.nom),
      intitulePoste: contact.intitulePoste,
      compte: contact.compte?.nom ?? null,
      email: contact.email,
    }));
}

const schemaLien = schemaConfirmation.extend({
  adresse: z.string().trim().min(3, "Choisissez l'invité à lier."),
  contactId: z.string().trim().min(1, "Choisissez la fiche à lier."),
});

export type IssueLien = {
  activite: Activite;
  /** L'adresse a été écrite sur la fiche, ou la fiche en avait déjà une. */
  email: "ECRIT" | "CONSERVE";
};

/**
 * LIER : le P+ sur une fiche existante, et l'adresse de l'invité sur cette
 * fiche si elle n'en a pas. Tout se vérifie AVANT d'écrire : la fiche se
 * modifie (droit, périmètre, pas archivée), n'est pas opposée, l'adresse
 * n'appartient pas déjà à un autre contact.
 */
export async function lierRdvOutlook(
  entree: unknown,
  contexte: Contexte,
  options: Options = {},
): Promise<ResultatService<IssueLien>> {
  const eteinte = refusFonctionEteinte("AGENDA_OUTLOOK");
  if (eteinte) return eteinte;
  const refus = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refus) return refus;
  const analyse = schemaLien.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { sourceId, adresse, contactId, ...complement } = analyse.data;

  const trouve = await inconnuEtInvite(sourceId, adresse, contexte, options);
  if (!trouve.succes) return trouve;
  const { rdv, invite } = trouve.donnees;

  const fiche = await db.contact.findUnique({
    where: { id: contactId, supprimeLe: null },
    include: { societes: { select: { societeCode: true } } },
  });
  if (!fiche) return echecIntrouvable("Ce contact n'existe plus.");
  if (fiche.archiveLe) return echec("Ce contact est archivé : restaurez-le avant d'y consigner un rendez-vous.");
  // Règle 4 : on ne consigne pas de rendez-vous commercial sur un opposé.
  if (fiche.optOut) return echec("Ce contact s'est opposé au démarchage : aucun rendez-vous ne s'y consigne.");
  const refusFiche = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", fiche);
  if (refusFiche) return refusFiche;

  // 19/12/2026 : un P+ proche sur cette fiche se confirme AVANT d'écrire
  // l'adresse — sinon un « annuler » laisserait la fiche modifiée.
  const doublon = await doublonAConfirmer(fiche.id, dateRetenue(complement, rdv.date), complement.confirmerDoublon);
  if (doublon) return doublon;

  // Règle 5 : un email saisi ne se remplace jamais ; une adresse déjà portée
  // par un AUTRE contact est refusée, en nommant qui suit cette fiche.
  const aEcrire = !fiche.email;
  if (aEcrire) {
    const conflit = await verifierEmailLibre(invite.adresse, contexte, fiche.id);
    if (conflit) return conflit;
    const ecrit = await modifierChampContact(fiche.id, { champ: "email", valeur: invite.adresse }, contexte);
    if (!ecrit.succes) return ecrit;
  }

  const activite = await consignerLeRdv(
    rdv,
    { id: fiche.id, compteId: fiche.compteId },
    complement,
    contexte,
    options.maintenant,
  );
  if (!activite.succes) return activite;
  return reussite({ activite: activite.donnees, email: aEcrire ? "ECRIT" : "CONSERVE" });
}

// -----------------------------------------------------------------------------
//  Créer le contact
// -----------------------------------------------------------------------------

/**
 * L'entreprise que suggère le domaine de l'invité : d'abord le compte que
 * portent déjà les contacts de ce domaine (un seul), sinon le nom tiré du
 * domaine. Jamais pour une messagerie grand public. Une PROPOSITION : la
 * création revérifie tout.
 */
async function entrepriseProposee(adresse: string): Promise<string | null> {
  const domaine = domaineDeLAdresse(adresse);
  if (!domaine || estDomaineGrandPublic(domaine)) return null;
  const memesDomaine = await db.contact.findMany({
    where: { ...ACTIF, supprimeLe: null, compteId: { not: null }, email: contientTexte(`@${domaine}`) },
    select: { compte: { select: { nom: true } } },
    orderBy: { id: "asc" },
    take: 50,
  });
  const comptes = [...new Set(memesDomaine.map((c) => c.compte?.nom).filter((n): n is string => !!n))];
  return comptes.length === 1 ? (comptes[0] ?? null) : entrepriseDuDomaine(domaine);
}

/** Ce que « Nouveau contact » reçoit pour partir de cet invité. */
export async function lireRdvOutlookPourContact(
  sourceId: string,
  /** Le rang de l'invité dans la ligne : l'adresse de la page ne porte jamais son email. */
  rang: number,
  contexte: Contexte,
  options: Options = {},
): Promise<ResultatService<{ lecture: LectureContact; resume: string; adresse: string }>> {
  const eteinte = refusFonctionEteinte("AGENDA_OUTLOOK");
  if (eteinte) return eteinte;
  const refus = exigerDroit(contexte, "creer", "CONTACT");
  if (refus) return refus;
  if (!Number.isInteger(rang) || rang < 0) return echecIntrouvable("Cet invité n'est pas un interlocuteur inconnu de ce rendez-vous.");
  const trouve = await inconnuEtInvite(sourceId, rang, contexte, options);
  if (!trouve.succes) return trouve;
  const { rdv, invite } = trouve.donnees;

  const { prenom, nom } = identiteDeLInvite(invite);
  const champs = {
    prenom,
    nom,
    email: invite.adresse,
    telephone: null,
    linkedinUrl: null,
    intitulePoste: null,
    localisation: null,
    entreprise: await entrepriseProposee(invite.adresse),
  };
  return reussite({
    lecture: { issue: "LU", origine: null, champs, ...(await analyserChampsContact(champs, contexte)) },
    resume: `Rendez-vous Outlook du ${formaterDateHeure(rdv.date)} · ${rdv.sujet}. Il sera consigné en P+ sur la fiche créée.`,
    adresse: invite.adresse,
  });
}

/**
 * CRÉER : la création ordinaire, puis le P+ sur la fiche créée. Le rendez-vous
 * et l'invité sont RELUS : entre l'affichage et l'envoi, un collègue a pu
 * créer la fiche — il n'est alors plus « inconnu », et la création est refusée
 * plutôt que de faire un doublon.
 */
export async function creerContactDepuisRdvOutlook(
  sourceId: string,
  adresse: string,
  contact: unknown,
  nouveauCompte: unknown | null,
  contexte: Contexte,
  options: Options = {},
): Promise<ResultatService<Contact>> {
  const eteinte = refusFonctionEteinte("AGENDA_OUTLOOK");
  if (eteinte) return eteinte;
  const refus = exigerDroit(contexte, "creer", "CONTACT");
  if (refus) return refus;
  const trouve = await inconnuEtInvite(sourceId, adresse, contexte, options);
  if (!trouve.succes) return trouve;

  const cree = await creerContactPrerempli(contact, nouveauCompte, contexte);
  if (!cree.succes) return cree;
  const pPlus = await consignerLeRdv(
    trouve.donnees.rdv,
    { id: cree.donnees.id, compteId: cree.donnees.compteId },
    {},
    contexte,
    options.maintenant,
  );
  if (!pPlus.succes) {
    return echec(`Le contact est créé, mais le rendez-vous n'a pas pu être consigné : ${pPlus.message}`);
  }
  return cree;
}
