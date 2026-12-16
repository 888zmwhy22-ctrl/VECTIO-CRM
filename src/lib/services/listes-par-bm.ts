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
 *    redeviennent libres ; « Terminer » se fait aussi en masse. Rouvrir est un
 *    geste manuel qui REVÉRIFIE chaque contact : ceux qui ne peuvent plus y
 *    être sortent de la liste, nommés.
 *  · LES CHEVAUCHEMENTS D'AVANT : lus, jamais corrigés — Louis tranche.
 *
 *  Jamais en « voir comme » : chaque écriture passe par `exigerDroitSurFiche`
 *  ou `exigerPermission`.
 * =============================================================================
 */

import { alignerCampagneSurLeBm, lireCampagneDuBm } from "@/lib/services/flunter-campagne-bm";
import {
  compterSortiesAFaire,
  RETRAITS_IMMEDIATS,
  retirerDeFlunterApresSortie,
  retirerLesSortisDesCampagnes,
  type BilanSorties,
} from "@/lib/services/flunter-sorties";
import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { nomComplet } from "@/lib/utils";
import { echec, echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserModification, journaliserModificationsEnMasse } from "@/lib/services/journal";
import { CHAMPS_DROITS } from "@/lib/services/listes";
import { bmDe, CLAUSE_LISTE_ACTIVE, libellesDesBm, refusDeListeActive } from "@/lib/services/listes-actives";
import { exigerDroitSurFiche, gardeSonEquipe, refusHorsEquipe } from "@/lib/services/perimetre";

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
  return db.liste.findUnique({ where: { id }, select: { ...CHAMPS_DROITS, nom: true, role: true, termineeLe: true, repartition: true } });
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
  // LA CASCADE (règle 29) : on ne confie qu'à quelqu'un de son équipe —
  // la vérification même d'`attribuerComptes`, nommée à l'écran.
  const horsEquipe = await refusHorsEquipe(contexte, [nouveauBmId]);
  if (horsEquipe) return horsEquipe;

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
): Promise<ResultatService<ApercuChangementBm & { id: string; consigneFlunter?: string | null }>> {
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
    // Lot « Listes par BM » 2 : la campagne Flunter suit le BM. Si Flunter ne
    // confirme pas, l'écran donne la consigne à suivre à la main.
    const etat = await alignerCampagneSurLeBm(listeId);
    if (etat?.remplacees) await retirerLesSortisDesCampagnes({ listeId, max: RETRAITS_IMMEDIATS });
    return reussite({ ...apercu.donnees, id: listeId, consigneFlunter: etat?.consigne ?? null });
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
  // Lot 2 : ses contacts quittent sa campagne Flunter (le reste au prochain passage).
  await retirerLesSortisDesCampagnes({ listeId, max: RETRAITS_IMMEDIATS });
  return reussite({ id: listeId });
}

export type BilanReouverture = {
  id: string;
  /** Les contacts sortis de la liste en la rouvrant, et pourquoi. */
  ecartes: { contactId: string; contact: string; raison: string }[];
};

/**
 * ROUVRIR une liste terminée — un geste MANUEL seulement (une répartition ne
 * rouvre jamais, décision de Louis du 16/12/2026). Chaque contact est
 * REVÉRIFIÉ : celui qui est entre-temps entré dans une autre liste active,
 * dont le compte est chez un autre BM ou qui est opposé au démarchage SORT de
 * la liste, nommé avec sa raison, dans la transaction de la réouverture
 * (journal « Listes » de chaque contact). Refusé si la même répartition a
 * déjà une liste active pour ce BM : deux listes actives d'une répartition
 * ne cohabitent pas.
 */
export async function rouvrirListe(listeId: string, contexte: Contexte): Promise<ResultatService<BilanReouverture>> {
  const eteinte = refusFonctionEteinte("LISTES_PAR_BM");
  if (eteinte) return eteinte;
  const liste = await lireListe(listeId);
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
  if (refusDroit) return refusDroit;
  if (!liste.termineeLe) return reussite({ id: listeId, ecartes: [] });

  const bmId = bmDe(liste);
  if (liste.repartition && bmId) {
    const jumelle = await db.liste.findFirst({
      where: { repartition: liste.repartition, proprietaireId: bmId, termineeLe: null },
      select: { nom: true },
    });
    if (jumelle) {
      return echec(
        `La répartition « ${liste.repartition} » a déjà une liste active pour ce BM : « ${jumelle.nom} ». Terminez-la d'abord, ou complétez-la.`,
      );
    }
  }

  const membres = await db.contactDansListe.findMany({
    where: { listeId, contact: { is: { archiveLe: null } } },
    orderBy: { ajouteLe: "asc" },
    select: { contactId: true, contact: { select: { prenom: true, nom: true, optOut: true } } },
  });
  const refus = await refusDeListeActive(
    membres.map((m) => m.contactId),
    { listeId, bmId },
  );
  const ecartes = membres.flatMap((m) => {
    const raison = m.contact.optOut ? "opposé au démarchage" : refus.get(m.contactId);
    return raison ? [{ contactId: m.contactId, contact: nomComplet(m.contact.prenom, m.contact.nom), raison }] : [];
  });

  const avant = new Map<string, string[]>();
  if (ecartes.length > 0) {
    const appartenances = await db.contactDansListe.findMany({
      where: { contactId: { in: ecartes.map((e) => e.contactId) } },
      select: { contactId: true, liste: { select: { nom: true } } },
    });
    for (const a of appartenances) avant.set(a.contactId, [...(avant.get(a.contactId) ?? []), a.liste.nom]);
  }
  const noms = (listes: string[]) => (listes.length > 0 ? [...listes].sort((x, y) => x.localeCompare(y, "fr")).join(", ") : null);

  await db.$transaction(async (transaction) => {
    if (ecartes.length > 0) {
      await transaction.contactDansListe.deleteMany({ where: { listeId, contactId: { in: ecartes.map((e) => e.contactId) } } });
      await journaliserModificationsEnMasse(
        transaction,
        "CONTACT",
        ecartes.map((e) => {
          const listes = avant.get(e.contactId) ?? [];
          const retiree = listes.indexOf(liste.nom);
          return {
            objetId: e.contactId,
            avant: { listes: noms(listes) },
            apres: { listes: noms(listes.filter((_, i) => i !== retiree)) },
          };
        }),
        contexte,
      );
    }
    await transaction.liste.update({ where: { id: listeId }, data: { termineeLe: null, termineeParId: null } });
    await journaliserModification(transaction, "LISTE", listeId, { termineeLe: liste.termineeLe }, { termineeLe: null }, contexte);
  });
  // Lot 2 : les contacts sortis en rouvrant quittent aussi sa campagne Flunter.
  await retirerDeFlunterApresSortie(ecartes.map((e) => e.contactId));
  return reussite({ id: listeId, ecartes });
}

/**
 * TERMINER PLUSIEURS LISTES d'un geste (décision de Louis du 16/12/2026),
 * Founders seulement. L'APERÇU (`ecrire: false`) dit, liste par liste, ses
 * contacts, et combien seront LIBÉRÉS — dans aucune autre liste active une
 * fois la sélection terminée. Chaque liste passe par les mêmes contrôles que
 * « Terminer » ; une liste du CRM (« Déjà rencontré ») ou déjà terminée est
 * nommée et ignorée.
 */
export type BilanTerminaison = {
  listes: { id: string; nom: string; bm: string; contacts: number }[];
  ignorees: { id: string; nom: string; raison: string }[];
  /** Contacts qui ne seront (ou ne sont) plus dans aucune liste active. */
  liberes: number;
  ecrit: boolean;
};

export async function terminerListesEnMasse(
  listeIds: readonly string[],
  contexte: Contexte,
  { ecrire }: { ecrire: boolean },
  maintenant = new Date(),
): Promise<ResultatService<BilanTerminaison>> {
  const refus = refusFonctionEteinte("LISTES_PAR_BM") ?? exigerPermission(contexte, "REPARTIR_SES_COMPTES");
  if (refus) return refus;
  const ids = [...new Set(listeIds)].slice(0, 500);
  if (ids.length === 0) return echec("Cochez au moins une liste.");

  const listes = await db.liste.findMany({
    where: { id: { in: ids } },
    orderBy: { nom: "asc" },
    select: { ...CHAMPS_DROITS, nom: true, role: true, termineeLe: true },
  });
  const ignorees: BilanTerminaison["ignorees"] = [];
  const retenues: typeof listes = [];
  for (const liste of listes) {
    if (liste.role) ignorees.push({ id: liste.id, nom: liste.nom, raison: "liste tenue par le CRM" });
    else if (liste.termineeLe) ignorees.push({ id: liste.id, nom: liste.nom, raison: "déjà terminée" });
    else if (await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste)) ignorees.push({ id: liste.id, nom: liste.nom, raison: "vous ne pouvez pas la modifier" });
    else retenues.push(liste);
  }
  const retenuesIds = retenues.map((l) => l.id);
  const [parListe, membres] = await Promise.all([
    db.contactDansListe.groupBy({ by: ["listeId"], where: { listeId: { in: retenuesIds }, contact: { is: { archiveLe: null } } }, _count: { _all: true } }),
    db.contactDansListe.findMany({ where: { listeId: { in: retenuesIds }, contact: { is: { archiveLe: null } } }, select: { contactId: true } }),
  ]);
  const contacts = [...new Set(membres.map((m) => m.contactId))];
  // Libérés : dans aucune liste active HORS de la sélection.
  const encoreAilleurs = new Set(
    (
      await db.contactDansListe.findMany({
        where: { contactId: { in: contacts }, liste: { is: { ...CLAUSE_LISTE_ACTIVE, id: { notIn: retenuesIds } } } },
        select: { contactId: true },
      })
    ).map((m) => m.contactId),
  );
  const libelles = await libellesDesBm(retenues.map((l) => bmDe(l)));
  const bilan: BilanTerminaison = {
    listes: retenues.map((l) => ({
      id: l.id,
      nom: l.nom,
      bm: (bmDe(l) && libelles.get(bmDe(l) as string)) || "personne",
      contacts: parListe.find((g) => g.listeId === l.id)?._count._all ?? 0,
    })),
    ignorees,
    liberes: contacts.filter((id) => !encoreAilleurs.has(id)).length,
    ecrit: false,
  };
  if (!ecrire || retenues.length === 0) return reussite(bilan);

  await db.$transaction(async (transaction) => {
    for (const liste of retenues) {
      await transaction.liste.update({ where: { id: liste.id }, data: { termineeLe: maintenant, termineeParId: contexte.utilisateurId } });
      await journaliserModification(transaction, "LISTE", liste.id, { termineeLe: null }, { termineeLe: maintenant }, contexte);
    }
  });
  // Lot 2 : leurs contacts quittent leurs campagnes Flunter (le reste au prochain passage).
  await retirerLesSortisDesCampagnes({ max: RETRAITS_IMMEDIATS });
  return reussite({ ...bilan, ecrit: true });
}

/** Les listes actives, pour la sélection de « Terminer plusieurs listes ». */
export async function listesActivesATerminer(contexte: Contexte): Promise<{ id: string; nom: string; bm: string }[]> {
  if (!peutRepartirLesListes(contexte) || contexte.observateur) return [];
  const listes = await db.liste.findMany({
    where: CLAUSE_LISTE_ACTIVE,
    orderBy: { nom: "asc" },
    select: { id: true, nom: true, proprietaireId: true, creeParId: true },
  });
  const libelles = await libellesDesBm(listes.map((l) => bmDe(l)));
  return listes.map((l) => ({ id: l.id, nom: l.nom, bm: (bmDe(l) && libelles.get(bmDe(l) as string)) || "personne" }));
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
  /** Lot 2 : la campagne Flunter de la liste (celle de son BM), si elle existe. */
  flunter: { bm: string; aligne: boolean; nom: string } | null;
  /** Lot 2 : contacts sortis de la liste encore dans une de ses campagnes. */
  sortiesFlunter: number;
};

/** Ce que la page d'une liste montre du BM et de sa fin — la décision du service. */
export async function lireBmDeLaListe(listeId: string, contexte: Contexte): Promise<BmDeLaListe> {
  const vide: BmDeLaListe = { actif: false, bm: null, termineeLe: null, peutChangerBm: false, peutTerminer: false, choix: [], flunter: null, sortiesFlunter: 0 };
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
    // Le menu ne propose que ce que le service accepterait (règle 15).
    const equipe = await gardeSonEquipe(contexte, personnes);
    const tous = await libellesDesBm(equipe.map((p) => p.id));
    choix = equipe.map((p) => ({ id: p.id, libelle: tous.get(p.id) ?? p.id }));
  }
  return {
    actif: true,
    bm: bmId ? { id: bmId, libelle: libelles.get(bmId) ?? "" } : null,
    termineeLe: liste.termineeLe,
    peutChangerBm,
    peutTerminer: peutModifier,
    choix,
    // Lot 2 : la campagne Flunter de la liste et ce qui attend d'en sortir.
    flunter: await lireCampagneDuBm(listeId),
    sortiesFlunter: await compterSortiesAFaire(listeId),
  };
}

/**
 * Lot « Listes par BM » 2 : retirer TOUT DE SUITE de la campagne Flunter les
 * contacts sortis de la liste (le bouton « Les retirer maintenant »). Le droit
 * de modifier la liste ; jamais en « voir comme ». Un passage borné : le reste
 * se fait au suivant.
 */
export async function retirerLesSortisDeFlunter(listeId: string, contexte: Contexte): Promise<ResultatService<BilanSorties>> {
  const eteinte = refusFonctionEteinte("LISTES_PAR_BM");
  if (eteinte) return eteinte;
  const liste = await lireListe(listeId);
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
  if (refusDroit) return refusDroit;
  return reussite(await retirerLesSortisDesCampagnes({ listeId }));
}
