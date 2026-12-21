/**
 * =============================================================================
 *  La réservation territoriale (21/12/2026, lot « Territoires », partie B)
 * =============================================================================
 *  Dans une société, un département se réserve à UN Business Manager. Les
 *  prospects de ce département — `departementDuContact` : son code postal,
 *  sinon le siège de son compte — sortent de la prospection FROIDE des AUTRES
 *  BM. Ce fichier LIT et RÈGLE ; la porte unique (`blocagesDeDemarchage`,
 *  règle 54) et celle des listes (`refusDeComposition`, règle 80) appliquent,
 *  avec le jugement pur `territoireReserveAUnAutre` (`src/lib/territoires.ts`).
 *
 *  Calculé à la lecture (règle 20) : ni minuteur ni drapeau posé sur un
 *  contact. Régler : `REPARTIR_SES_COMPTES` (les Founders), par
 *  `exigerPermission` — donc rien en « voir comme » —, à une personne ACTIVE
 *  de son équipe et de la société ; journalisé (objet RESERVATION_TERRITOIRE)
 *  ; on retire (`retireLe`), rien ne se supprime.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { estRattacheAuGroupe, SELECTION_RATTACHEMENT } from "@/lib/rattachement-groupe";
import { DEPARTEMENTS, departementDuContact, estUnDepartement, libelleDepartement } from "@/lib/regions";
import { nomDeLaZone, zonesDe, type FaitsTerritoire, type Zone } from "@/lib/territoires";
import { nomComplet } from "@/lib/utils";
import { echec, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { journaliserDecision } from "@/lib/services/journal";
import { gardeSonEquipe, refusHorsEquipe } from "@/lib/services/perimetre";

/** PostgreSQL plafonne les paramètres d'une requête : les contacts se lisent par paquets. */
const TAILLE_PAQUET = 2_000;

const schemaReservation = z.object({
  societe: z.string().trim().min(1, "Choisissez une société."),
  utilisateurId: z.string().trim().min(1, "Choisissez un Business Manager."),
  departements: z.array(z.string()).max(DEPARTEMENTS.length),
});

/** Les réservations ACTIVES, (société, département) → réservataire. */
async function reservationsActives(societes?: readonly string[]) {
  return db.reservationTerritoire.findMany({
    where: { retireLe: null, ...(societes ? { societeCode: { in: [...societes] } } : {}) },
    orderBy: [{ societeCode: "asc" }, { departement: "asc" }],
    select: {
      societeCode: true,
      departement: true,
      utilisateur: { select: { id: true, prenom: true, nom: true } },
    },
  });
}

/** Les sociétés d'une personne : ses codes, ou toutes si elle est au Groupe. */
async function societesDeLaPersonne(utilisateurId: string): Promise<{ codes: Set<string>; toutLeGroupe: boolean }> {
  const fiche = await db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { ...SELECTION_RATTACHEMENT, societes: { select: { societeCode: true, societe: { select: { couvreLeGroupe: true } } } } },
  });
  if (!fiche) return { codes: new Set(), toutLeGroupe: false };
  return { codes: new Set(fiche.societes.map((s) => s.societeCode)), toutLeGroupe: estRattacheAuGroupe(fiche) };
}

/**
 * LES FAITS QUE JUGE LA PORTE, pour chaque contact : les réservataires de son
 * département dans ses sociétés que l'APPELANT porte (un BM d'une autre
 * société n'est pas arrêté par une zone qui n'est pas la sienne), et les
 * porteurs de la fiche et de son compte. Un contact sans département lisible
 * n'a aucun réservataire : il n'est jamais capté.
 */
export async function faitsTerritoireDesContacts(
  contactIds: readonly string[],
  appelantId: string | null,
): Promise<Map<string, FaitsTerritoire>> {
  const faits = new Map<string, FaitsTerritoire>();
  if (contactIds.length === 0 || !appelantId) return faits;
  const reservations = await reservationsActives();
  if (reservations.length === 0) return faits;

  const appelant = await societesDeLaPersonne(appelantId);
  // Les départements de chaque BM, par société : le nom de sa zone.
  const departementsDuBm = new Map<string, string[]>();
  const reservataire = new Map<string, { id: string; nom: string }>();
  for (const ligne of reservations) {
    const cleBm = `${ligne.societeCode}|${ligne.utilisateur.id}`;
    departementsDuBm.set(cleBm, [...(departementsDuBm.get(cleBm) ?? []), ligne.departement]);
    reservataire.set(`${ligne.societeCode}|${ligne.departement}`, {
      id: ligne.utilisateur.id,
      nom: nomComplet(ligne.utilisateur.prenom, ligne.utilisateur.nom),
    });
  }

  const ids = [...new Set(contactIds)];
  for (let debut = 0; debut < ids.length; debut += TAILLE_PAQUET) {
    const contacts = await db.contact.findMany({
      where: { id: { in: ids.slice(debut, debut + TAILLE_PAQUET) } },
      select: {
        id: true,
        codePostal: true,
        proprietaireId: true,
        compte: { select: { codePostal: true, ville: true, proprietaireId: true } },
        societes: { select: { societeCode: true } },
      },
    });
    for (const contact of contacts) {
      const departement = departementDuContact(contact, contact.compte);
      if (!departement) continue;
      const reservataires = contact.societes
        .map((s) => s.societeCode)
        .filter((code) => appelant.toutLeGroupe || appelant.codes.has(code))
        .sort()
        .flatMap((code) => {
          const qui = reservataire.get(`${code}|${departement}`);
          if (!qui) return [];
          return [{ ...qui, zone: nomDeLaZone(departementsDuBm.get(`${code}|${qui.id}`) ?? [departement], departement) }];
        });
      if (reservataires.length === 0) continue;
      faits.set(contact.id, {
        reservataires,
        porteurContactId: contact.proprietaireId,
        porteurCompteId: contact.compte?.proprietaireId ?? null,
      });
    }
  }
  return faits;
}

/** Le BADGE d'une fiche : à qui son département est réservé, dans ses sociétés — `null` s'il est libre. */
export async function lireTerritoireDuContact(contactId: string): Promise<{ parNom: string; zone: string }[]> {
  const contact = await db.contact.findUnique({
    where: { id: contactId },
    select: { codePostal: true, compte: { select: { codePostal: true, ville: true } }, societes: { select: { societeCode: true } } },
  });
  const departement = contact ? departementDuContact(contact, contact.compte) : null;
  if (!contact || !departement) return [];
  const reservations = await reservationsActives(contact.societes.map((s) => s.societeCode));
  return reservations
    .filter((ligne) => ligne.departement === departement)
    .map((ligne) => ({
      parNom: nomComplet(ligne.utilisateur.prenom, ligne.utilisateur.nom),
      zone: nomDeLaZone(
        reservations.filter((r) => r.societeCode === ligne.societeCode && r.utilisateur.id === ligne.utilisateur.id).map((r) => r.departement),
        departement,
      ),
    }));
}

/** Le réglage, pour l'écran : par société, chaque BM, ses départements et ses zones. */
export type ReglageTerritoires = {
  societes: {
    code: string;
    nom: string;
    bms: { id: string; nom: string; departements: string[]; zones: Zone[] }[];
  }[];
};

export async function lireReglageTerritoires(contexte: Contexte): Promise<ResultatService<ReglageTerritoires>> {
  const refus = exigerPermission(contexte, "REPARTIR_SES_COMPTES");
  if (refus) return refus;
  const [societes, reservations, personnes] = await Promise.all([
    db.societe.findMany({ where: { couvreLeGroupe: false }, orderBy: [{ ordre: "asc" }, { nom: "asc" }], select: { code: true, nom: true } }),
    reservationsActives(),
    db.utilisateur.findMany({
      where: { actif: true, anonymiseLe: null },
      orderBy: [{ prenom: "asc" }, { nom: "asc" }],
      select: { id: true, prenom: true, nom: true, societes: { select: { societeCode: true } } },
    }),
  ]);
  // Ceux à qui l'on peut confier une zone : actifs, de son équipe (la même
  // vérification que le service, `gardeSonEquipe`), de la société.
  const confiables = await gardeSonEquipe(contexte, personnes);
  return reussite({
    societes: societes.map((societe) => {
      const parBm = new Map<string, { id: string; nom: string; departements: string[] }>();
      for (const ligne of reservations.filter((r) => r.societeCode === societe.code)) {
        const bm = parBm.get(ligne.utilisateur.id) ?? { id: ligne.utilisateur.id, nom: nomComplet(ligne.utilisateur.prenom, ligne.utilisateur.nom), departements: [] };
        bm.departements.push(ligne.departement);
        parBm.set(bm.id, bm);
      }
      for (const personne of confiables) {
        if (parBm.has(personne.id) || !personne.societes.some((ligne) => ligne.societeCode === societe.code)) continue;
        parBm.set(personne.id, { id: personne.id, nom: nomComplet(personne.prenom, personne.nom), departements: [] });
      }
      return {
        code: societe.code,
        nom: societe.nom,
        bms: [...parBm.values()]
          .sort((a, b) => a.nom.localeCompare(b.nom, "fr"))
          .map((bm) => ({ ...bm, zones: zonesDe(bm.departements) })),
      };
    }),
  });
}

/**
 * FIXE les départements d'UN BM dans UNE société : ceux qui manquent
 * s'ajoutent, les autres se retirent (`retireLe`). Un département déjà réservé
 * à UN AUTRE BM est REFUSÉ et nommé — on le retire d'abord de chez lui : une
 * zone ne change pas de mains en silence. La base le garantit aussi (index
 * unique partiel).
 */
export async function fixerTerritoireDuBm(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ modifie: boolean }>> {
  const analyse = schemaReservation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "REPARTIR_SES_COMPTES");
  if (refus) return refus;
  const { societe: code, utilisateurId } = analyse.data;
  const voulus = [...new Set(analyse.data.departements)].sort();
  const inconnus = voulus.filter((d) => !estUnDepartement(d));
  if (inconnus.length > 0) return echec(`Département inconnu : ${inconnus.join(", ")}.`, { departements: ["Choisissez des départements de la liste."] });

  const societe = await db.societe.findUnique({ where: { code }, select: { code: true, nom: true, couvreLeGroupe: true } });
  if (!societe) return echec("Cette société n'existe pas.", { societe: ["Choisissez une société de la liste."] });
  if (societe.couvreLeGroupe) return echec("Un territoire se réserve dans une société, jamais au Groupe.", { societe: ["Choisissez une société."] });

  const bm = await db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { id: true, prenom: true, nom: true, actif: true, societes: { select: { societeCode: true } } },
  });
  if (!bm || !bm.actif) return echec("Ce Business Manager n'est pas actif.", { utilisateurId: ["Choisissez une personne active."] });
  if (!bm.societes.some((s) => s.societeCode === code)) {
    return echec(`${nomComplet(bm.prenom, bm.nom)} n'est pas de ${societe.nom}.`, { utilisateurId: ["Choisissez une personne de la société."] });
  }
  const horsEquipe = await refusHorsEquipe(contexte, [utilisateurId]);
  if (horsEquipe) return horsEquipe;

  const actives = await db.reservationTerritoire.findMany({
    where: { societeCode: code, retireLe: null },
    select: { id: true, departement: true, utilisateurId: true, utilisateur: { select: { prenom: true, nom: true } } },
  });
  const chezUnAutre = actives.filter((r) => r.utilisateurId !== utilisateurId && voulus.includes(r.departement));
  if (chezUnAutre.length > 0) {
    const noms = chezUnAutre.map((r) => `${libelleDepartement(r.departement)} (réservé à ${nomComplet(r.utilisateur.prenom, r.utilisateur.nom)})`);
    return echec(`Déjà réservé à un autre Business Manager : ${noms.join(", ")}. Retirez-le d'abord de sa zone.`, {
      departements: noms.map((nom) => `${nom} : retirez-le d'abord de sa zone.`),
    });
  }

  const siens = actives.filter((r) => r.utilisateurId === utilisateurId);
  const avant = siens.map((r) => r.departement).sort();
  const aRetirer = siens.filter((r) => !voulus.includes(r.departement));
  const aAjouter = voulus.filter((d) => !avant.includes(d));
  if (aRetirer.length === 0 && aAjouter.length === 0) return reussite({ modifie: false });

  try {
    await db.$transaction(async (transaction) => {
      for (const ligne of aRetirer) await transaction.reservationTerritoire.update({ where: { id: ligne.id }, data: { retireLe: maintenant } });
      for (const departement of aAjouter) {
        await transaction.reservationTerritoire.create({ data: { societeCode: code, departement, utilisateurId } });
      }
      const decrire = (departements: string[]) => zonesDe(departements).map((zone) => zone.nom).join(", ") || "aucun";
      await journaliserDecision(
        transaction,
        "RESERVATION_TERRITOIRE",
        `${code}|${utilisateurId}`,
        "departements",
        `${societe.nom} · ${nomComplet(bm.prenom, bm.nom)} : ${decrire(avant)} → ${decrire(voulus)}`,
        contexte,
      );
    });
  } catch {
    // L'index unique partiel : un autre réglage simultané a pris un département.
    return echec("Un autre réglage vient de réserver l'un de ces départements : rechargez la page.");
  }
  return reussite({ modifie: true });
}
