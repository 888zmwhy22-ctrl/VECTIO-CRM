/**
 * =============================================================================
 *  « Mes RDV » — les rendez-vous business, d'un coup d'œil (16/12/2026)
 * =============================================================================
 *  Décision de Louis : un onglet du Tableau de bord liste les P+ — date,
 *  client, contact, fonction, état, information, prochaine action —, les
 *  miens ou ceux de mon équipe. Aucun chiffre financier.
 *
 *  CE QUI EST LISTÉ : les échanges à l'étape `P_PLUS` (règle 33), dont
 *  l'AUTEUR est moi (« Moi ») ou ma descendance (« Mon équipe »,
 *  `descendanceDe`, la pyramide — jamais la portée, qui ouvrirait tout le
 *  groupe à un Founder). Chacun SE LIT COMME SON CONTACT (`filtreContacts`),
 *  ou comme son compte s'il n'a pas de contact (`filtreComptes`) : un
 *  rendez-vous dont la fiche est hors du périmètre n'apparaît pas.
 *
 *  L'ORDRE : les rendez-vous PRÉVUS à venir d'abord, le plus proche en tête ;
 *  puis le passé, le plus récent en tête — un « Prévu » dont l'heure est
 *  passée attend son issue et vit donc avec le passé. Deux lectures bornées
 *  plutôt qu'un tri en mémoire : la liste peut être longue.
 *
 *  RIEN N'EST STOCKÉ (règle 20) ; la « prochaine action » est la relance
 *  OUVERTE la plus proche sur le contact — une tâche n'est pas rattachée à
 *  l'échange qui l'a fait naître.
 * =============================================================================
 */

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import { filtreComptes, filtreContacts } from "@/lib/perimetre";
import { schemaMesRendezVous } from "@/lib/validations";
import type { Contexte } from "@/lib/services/contexte";
import { descendanceDe, perimetreDe } from "@/lib/services/perimetre";

/** Lignes affichées d'emblée ; « Voir plus » en ajoute autant. */
export const LIGNES_MES_RDV_MAX = 50;

const COMPTE_AFFICHE = { id: true, nom: true, compteParent: { select: { id: true, nom: true } } } as const;

const SELECTION = {
  id: true,
  dateActivite: true,
  etatRendezVous: true,
  compteRendu: true,
  sujet: true,
  auteur: { select: { id: true, prenom: true, nom: true } },
  compte: { select: COMPTE_AFFICHE },
  contact: {
    select: {
      id: true,
      prenom: true,
      nom: true,
      intitulePoste: true,
      // Repli d'AFFICHAGE de la colonne Client (correctif du 20/12/2026).
      compte: { select: { ...COMPTE_AFFICHE, supprimeLe: true } },
      taches: {
        where: { ...ACTIF, statut: "A_FAIRE" },
        orderBy: [{ echeanceLe: "asc" }, { id: "asc" }],
        take: 1,
        select: { id: true, titre: true, echeanceLe: true },
      },
    },
  },
} satisfies Prisma.ActiviteSelect;

type Lu = Prisma.ActiviteGetPayload<{ select: typeof SELECTION }>;

export type LigneMesRendezVous = {
  id: string;
  date: Date;
  etat: string;
  /** Prévu et à venir : la ligne de tête de la liste. */
  aVenir: boolean;
  information: string | null;
  sujet: string;
  auteur: { id: string; nom: string } | null;
  compte: { id: string; nom: string; maisonMere: { id: string; nom: string } | null } | null;
  contact: { id: string; nom: string; fonction: string | null } | null;
  action: { titre: string; echeanceLe: Date } | null;
};

export type MesRendezVous = {
  portee: "moi" | "equipe";
  statut: string | null;
  lignes: LigneMesRendezVous[];
  total: number;
  /** Combien de lignes la page a demandé : « Voir plus » repart de là. */
  nombre: number;
};

/**
 * LA COLONNE CLIENT (correctif du 20/12/2026) : le compte PROPRE du rendez-vous
 * (`Activite.compteId`, figé à la création), sinon le compte ACTUEL de son
 * contact — un RDV consigné avant que le contact ait un compte restait « — ».
 * C'est un repli d'AFFICHAGE seulement : rien n'est écrit, et le périmètre
 * comme les comptages de l'entonnoir (règles 17 et 21) lisent toujours
 * `compteId`. Le contact est déjà lu comme sa fiche ; on ne montre que le nom
 * de SON compte, jamais un compte supprimé définitivement (règle 70).
 */
function compteAffiche(lu: Lu): Lu["compte"] {
  if (lu.compte) return lu.compte;
  const duContact = lu.contact?.compte;
  if (!duContact || duContact.supprimeLe) return null;
  return { id: duContact.id, nom: duContact.nom, compteParent: duContact.compteParent };
}

function enLigne(lu: Lu, maintenant: Date): LigneMesRendezVous {
  const action = lu.contact?.taches[0];
  const compte = compteAffiche(lu);
  return {
    id: lu.id,
    date: lu.dateActivite,
    etat: lu.etatRendezVous ?? "PRIS",
    aVenir: lu.etatRendezVous === "PRIS" && lu.dateActivite >= maintenant,
    information: lu.compteRendu,
    sujet: lu.sujet,
    auteur: lu.auteur ? { id: lu.auteur.id, nom: `${lu.auteur.prenom} ${lu.auteur.nom}`.trim() } : null,
    compte: compte ? { id: compte.id, nom: compte.nom, maisonMere: compte.compteParent ?? null } : null,
    contact: lu.contact
      ? {
          id: lu.contact.id,
          nom: `${lu.contact.prenom} ${lu.contact.nom}`.trim(),
          fonction: lu.contact.intitulePoste,
        }
      : null,
    action: action ? { titre: action.titre, echeanceLe: action.echeanceLe } : null,
  };
}

/**
 * Mes rendez-vous business, ou ceux de mon équipe. `entree` vient de
 * l'adresse : `{ portee, statut, nombre }`, revalidée ici (règle 3).
 */
export async function lireMesRendezVous(
  contexte: Contexte,
  entree: unknown,
  maintenant = new Date(),
): Promise<MesRendezVous> {
  const { portee, statut, nombre: demande } = schemaMesRendezVous.parse(entree ?? {});
  const nombre = demande ?? LIGNES_MES_RDV_MAX;
  const vide: MesRendezVous = { portee, statut: statut ?? null, lignes: [], total: 0, nombre };
  if (!contexte.utilisateurId) return vide;

  const [auteurs, perimetre] = await Promise.all([
    portee === "equipe" ? descendanceDe(contexte.utilisateurId) : Promise.resolve([contexte.utilisateurId]),
    perimetreDe(contexte),
  ]);

  const base: Prisma.ActiviteWhereInput = {
    ...filtreArchives("actifs"),
    etapeBusiness: "P_PLUS",
    auteurId: { in: auteurs },
    etatRendezVous: statut ? statut : { not: null },
    // Lu comme sa fiche : le contact, sinon le compte (règle 17).
    OR: [
      { contact: { is: filtreContacts(perimetre) } },
      { contactId: null, compte: { is: filtreComptes(perimetre) } },
      { contactId: null, compteId: null },
    ],
  };
  // Deux ensembles à INCLURE, jamais une négation (pièges connus).
  const aVenir: Prisma.ActiviteWhereInput = { AND: [base, { etatRendezVous: "PRIS", dateActivite: { gte: maintenant } }] };
  const passe: Prisma.ActiviteWhereInput = {
    AND: [base, { OR: [{ etatRendezVous: { in: ["REALISE", "ANNULE", "NON_HONORE"] } }, { dateActivite: { lt: maintenant } }] }],
  };

  const [totalAVenir, totalPasse, prochains] = await Promise.all([
    db.activite.count({ where: aVenir }),
    db.activite.count({ where: passe }),
    db.activite.findMany({
      where: aVenir,
      orderBy: [{ dateActivite: "asc" }, { id: "asc" }],
      take: nombre,
      select: SELECTION,
    }),
  ]);
  const reste = nombre - prochains.length;
  const passes =
    reste > 0
      ? await db.activite.findMany({
          where: passe,
          orderBy: [{ dateActivite: "desc" }, { id: "asc" }],
          take: reste,
          select: SELECTION,
        })
      : [];

  return {
    ...vide,
    lignes: [...prochains, ...passes].map((lu) => enLigne(lu, maintenant)),
    total: totalAVenir + totalPasse,
  };
}
