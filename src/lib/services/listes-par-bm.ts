/**
 * =============================================================================
 *  Service — le BM d'une liste, sa fin, et les chevauchements (lot « Listes
 *  par BM »)
 * =============================================================================
 *  Décisions de Louis du 16/12/2026, interrupteur `LISTES_PAR_BM` :
 *
 *  · CHANGER LE BM D'UNE LISTE : un clic, par un Founder
 *    (`REPARTIR_SES_COMPTES`) qui peut modifier la liste ; journalisé (qui,
 *    quand, de qui à qui). Avant de valider, l'aperçu NOMME les contacts dont
 *    le compte est attribué à un autre BM. Les résultats passés restent à
 *    leur auteur : seule la liste change de mains.
 *  · TERMINER / ROUVRIR : une liste terminée n'est plus active, ses contacts
 *    redeviennent libres. Rouvrir est refusé si cela remettrait un contact
 *    dans deux listes actives (les fautifs sont nommés).
 *  · LES CHEVAUCHEMENTS D'AVANT : lus, jamais corrigés — Louis tranche.
 *
 *  Jamais en « voir comme » : chaque écriture passe par `exigerDroitSurFiche`
 *  ou `exigerPermission`.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { nomComplet } from "@/lib/utils";
import { echec, echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import { CHAMPS_DROITS } from "@/lib/services/listes";
import { bmDe, CLAUSE_LISTE_ACTIVE, libellesDesBm, refusDeListeActive } from "@/lib/services/listes-actives";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";

/** Qui peut changer le BM d'une liste et voir les chevauchements : les Founders. */
export function peutRepartirLesListes(contexte: Contexte): boolean {
  return !refusFonctionEteinte("LISTES_PAR_BM") && aLaPermission(contexte, "REPARTIR_SES_COMPTES");
}

export type ApercuChangementBm = {
  /** Les contacts dont le compte est attribué à un AUTRE BM que le nouveau. */
  comptesAttribuesAilleurs: { contactId: string; contact: string; compte: string; porteur: string }[];
  nouveauBm: string;
};

async function lireListe(id: string) {
  return db.liste.findUnique({ where: { id }, select: { ...CHAMPS_DROITS, nom: true, role: true, termineeLe: true } });
}

/** Ce que changer le BM d'une liste signalerait, sans rien écrire. */
export async function apercuChangementDeBm(
  listeId: string,
  nouveauBmId: string,
  contexte: Contexte,
): Promise<ResultatService<ApercuChangementBm>> {
  const refus = refusFonctionEteinte("LISTES_PAR_BM") ?? exigerPermission(contexte, "REPARTIR_SES_COMPTES");
  if (refus) return refus;
  const liste = await lireListe(listeId);
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const nouveau = await db.utilisateur.findFirst({ where: { id: nouveauBmId, actif: true }, select: { id: true } });
  if (!nouveau) return echec("Ce BM n'est pas actif : choisissez quelqu'un d'autre.");

  const membres = await db.contactDansListe.findMany({
    where: {
      listeId,
      // Un compte ATTRIBUÉ ; « à un autre BM » se juge en mémoire (règle 17 :
      // jamais de négation dans un filtre).
      contact: { is: { archiveLe: null, compte: { is: { proprietaireId: { not: null } } } } },
    },
    orderBy: { ajouteLe: "asc" },
    select: {
      contact: {
        select: {
          id: true,
          prenom: true,
          nom: true,
          compte: { select: { nom: true, proprietaireId: true, proprietaire: { select: { prenom: true, nom: true, actif: true } } } },
        },
      },
    },
  });
  const libelles = await libellesDesBm([nouveauBmId]);
  return reussite({
    nouveauBm: libelles.get(nouveauBmId) ?? "",
    comptesAttribuesAilleurs: membres
      .filter(({ contact }) => contact.compte?.proprietaire?.actif && contact.compte.proprietaireId !== nouveauBmId)
      .map(({ contact }) => ({
        contactId: contact.id,
        contact: nomComplet(contact.prenom, contact.nom),
        compte: contact.compte?.nom ?? "",
        porteur: contact.compte?.proprietaire ? nomComplet(contact.compte.proprietaire.prenom, contact.compte.proprietaire.nom) : "",
      })),
  });
}

/**
 * CHANGER LE BM D'UNE LISTE. L'aperçu est rendu avec la réussite : l'écran
 * l'a montré avant, le bilan le redit. Rien d'autre ne change — ni les
 * contacts, ni leurs comptes, ni les résultats passés.
 */
export async function changerBmDeLaListe(
  listeId: string,
  nouveauBmId: string,
  contexte: Contexte,
): Promise<ResultatService<ApercuChangementBm & { id: string }>> {
  const apercu = await apercuChangementDeBm(listeId, nouveauBmId, contexte);
  if (!apercu.succes) return apercu;
  const liste = await lireListe(listeId);
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
  if (refusDroit) return refusDroit;
  if (liste.role) return echec("Cette liste est tenue par le CRM : son BM ne se change pas.");

  const avant = bmDe(liste);
  if (avant !== nouveauBmId) {
    await db.$transaction(async (transaction) => {
      await transaction.liste.update({ where: { id: listeId }, data: { proprietaireId: nouveauBmId } });
      await journaliserModification(transaction, "LISTE", listeId, { proprietaireId: avant }, { proprietaireId: nouveauBmId }, contexte);
    });
  }
  return reussite({ ...apercu.donnees, id: listeId });
}

/** TERMINER une liste : elle n'est plus active, ses contacts sont libres. */
export async function terminerListe(listeId: string, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("LISTES_PAR_BM");
  if (eteinte) return eteinte;
  const liste = await lireListe(listeId);
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
  if (refusDroit) return refusDroit;
  if (liste.role) return echec("Cette liste est tenue par le CRM : elle ne se termine pas.");
  if (liste.termineeLe) return reussite({ id: listeId });

  await db.$transaction(async (transaction) => {
    await transaction.liste.update({ where: { id: listeId }, data: { termineeLe: maintenant, termineeParId: contexte.utilisateurId } });
    await journaliserModification(transaction, "LISTE", listeId, { termineeLe: null }, { termineeLe: maintenant }, contexte);
  });
  return reussite({ id: listeId });
}

/**
 * ROUVRIR une liste terminée — refusé si l'un de ses contacts est entre-temps
 * entré dans une autre liste active, ou si son compte est désormais suivi par
 * un autre BM : rouvrir le mettrait dans deux listes. Les fautifs sont nommés.
 */
export async function rouvrirListe(listeId: string, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("LISTES_PAR_BM");
  if (eteinte) return eteinte;
  const liste = await lireListe(listeId);
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
  if (refusDroit) return refusDroit;
  if (!liste.termineeLe) return reussite({ id: listeId });

  const membres = await db.contactDansListe.findMany({
    where: { listeId, contact: { is: { archiveLe: null, optOut: false } } },
    select: { contactId: true, contact: { select: { prenom: true, nom: true } } },
  });
  const refus = await refusDeListeActive(
    membres.map((m) => m.contactId),
    { listeId, bmId: bmDe(liste) },
  );
  if (refus.size > 0) {
    const noms = membres
      .filter((m) => refus.has(m.contactId))
      .slice(0, 10)
      .map((m) => `${nomComplet(m.contact.prenom, m.contact.nom)} (${refus.get(m.contactId)})`);
    return echec(
      `Rouvrir remettrait ${refus.size} contact(s) dans deux listes actives — retirez-les d'abord de celle-ci : ${noms.join(" ; ")}` +
        (refus.size > noms.length ? ` ; et ${refus.size - noms.length} autre(s).` : "."),
    );
  }

  await db.$transaction(async (transaction) => {
    await transaction.liste.update({ where: { id: listeId }, data: { termineeLe: null, termineeParId: null } });
    await journaliserModification(transaction, "LISTE", listeId, { termineeLe: liste.termineeLe }, { termineeLe: null }, contexte);
  });
  return reussite({ id: listeId });
}

export type Chevauchement = {
  contactId: string;
  contact: string;
  compte: string | null;
  listes: { id: string; nom: string; bm: string }[];
};

/**
 * LES CHEVAUCHEMENTS : les contacts dans PLUSIEURS listes actives, avec ces
 * listes et leur BM. Lecture seule, réservée aux Founders ; rien n'est
 * corrigé tout seul. Au plus `max` contacts, le total dit le reste.
 */
export async function lireChevauchements(
  contexte: Contexte,
  max = 200,
): Promise<ResultatService<{ total: number; lignes: Chevauchement[] }>> {
  const refus = refusFonctionEteinte("LISTES_PAR_BM") ?? exigerPermission(contexte, "REPARTIR_SES_COMPTES");
  if (refus) return refus;
  const groupes = await db.contactDansListe.groupBy({
    by: ["contactId"],
    where: { liste: { is: CLAUSE_LISTE_ACTIVE }, contact: { is: { archiveLe: null } } },
    having: { contactId: { _count: { gt: 1 } } },
    orderBy: { contactId: "asc" },
  });
  const ids = groupes.slice(0, max).map((g) => g.contactId);
  const membres = await db.contactDansListe.findMany({
    where: { contactId: { in: ids }, liste: { is: CLAUSE_LISTE_ACTIVE } },
    orderBy: { ajouteLe: "asc" },
    select: {
      contact: { select: { id: true, prenom: true, nom: true, compte: { select: { nom: true } } } },
      liste: { select: { id: true, nom: true, proprietaireId: true, creeParId: true } },
    },
  });
  const libelles = await libellesDesBm(membres.map((m) => bmDe(m.liste)));
  const parContact = new Map<string, Chevauchement>();
  for (const { contact, liste } of membres) {
    const ligne = parContact.get(contact.id) ?? {
      contactId: contact.id,
      contact: nomComplet(contact.prenom, contact.nom),
      compte: contact.compte?.nom ?? null,
      listes: [],
    };
    ligne.listes.push({ id: liste.id, nom: liste.nom, bm: (bmDe(liste) && libelles.get(bmDe(liste) as string)) || "personne" });
    parContact.set(contact.id, ligne);
  }
  return reussite({
    total: groupes.length,
    lignes: [...parContact.values()].sort((a, b) => a.contact.localeCompare(b.contact, "fr")),
  });
}

export type BmDeLaListe = {
  actif: boolean;
  bm: { id: string; libelle: string } | null;
  termineeLe: Date | null;
  /** Changer le BM : Founders, liste modifiable, hors « voir comme ». */
  peutChangerBm: boolean;
  /** Terminer / Rouvrir : qui peut modifier la liste, hors « voir comme ». */
  peutTerminer: boolean;
  /** Les BM qu'on peut choisir : les personnes actives, hors profils non commerciaux. */
  choix: { id: string; libelle: string }[];
};

/** Ce que la page d'une liste montre du BM et de sa fin — la décision du service. */
export async function lireBmDeLaListe(listeId: string, contexte: Contexte): Promise<BmDeLaListe> {
  const vide: BmDeLaListe = { actif: false, bm: null, termineeLe: null, peutChangerBm: false, peutTerminer: false, choix: [] };
  if (refusFonctionEteinte("LISTES_PAR_BM")) return vide;
  const liste = await lireListe(listeId);
  if (!liste) return vide;
  const bmId = bmDe(liste);
  const libelles = await libellesDesBm(bmId ? [bmId] : []);
  const peutModifier = !contexte.observateur && liste.role === null && !(await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste));
  const peutChangerBm = peutModifier && peutRepartirLesListes(contexte);
  let choix: BmDeLaListe["choix"] = [];
  if (peutChangerBm) {
    const personnes = await db.utilisateur.findMany({
      where: { actif: true, anonymiseLe: null, horsPilotageCommercial: false },
      orderBy: [{ prenom: "asc" }, { nom: "asc" }],
      select: { id: true },
    });
    const tous = await libellesDesBm(personnes.map((p) => p.id));
    choix = personnes.map((p) => ({ id: p.id, libelle: tous.get(p.id) ?? p.id }));
  }
  return {
    actif: true,
    bm: bmId ? { id: bmId, libelle: libelles.get(bmId) ?? "" } : null,
    termineeLe: liste.termineeLe,
    peutChangerBm,
    peutTerminer: peutModifier,
    choix,
  };
}
