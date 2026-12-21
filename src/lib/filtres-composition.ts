/**
 * =============================================================================
 *  Composer une liste : le CRM ne refuse rien tout seul (décision de Louis du
 *  18/12/2026, lot « Flunter & composition de liste »)
 * =============================================================================
 *  Une liste composée depuis le Mode appel ou l'onglet Contacts reçoit TOUT ce
 *  que la sélection montre. Un seul blocage dur, et il ne se décoche pas :
 *  l'OPPOSITION AU DÉMARCHAGE (règle 4 — démarcher un opposé est illégal). Une
 *  fiche archivée n'entre pas non plus : plus personne ne la suit.
 *
 *  Le reste est une CASE que l'utilisateur coche ou décoche :
 *    · exclure les clients ;
 *    · exclure les contacts qui ont un rendez-vous à venir ;
 *    · exclure les contacts appelés ces `JOURS_APPEL_RECENT` derniers jours ;
 *    · exclure les contacts réservés par un collègue (règle 54).
 *    · exclure ceux déjà dans une autre campagne Flunter (21/12/2026) ;
 *    · exclure les zones réservées à un autre BM (21/12/2026, règle 96).
 *  DEUX BLOCAGES DURS depuis le 21/12/2026 : l'opposition, et les contacts
 *  DÉJÀ RENCONTRÉS (membres d'une liste « Déjà rencontré », règle 79) — sauf
 *  pour remplir une liste « Déjà rencontré » elle-même (la relance voulue).
 *  Les réservés et les autres campagnes sont cochés par défaut : deux BM ne doivent pas appeler le
 *  même prospect PAR ACCIDENT, mais l'utilisateur garde le dernier mot — un
 *  réservé écarté est NOMMÉ (« réservé par X ») et s'ajoute d'un clic.
 *
 *  Ce fichier ne lit pas la base : il décide, pour un contact dont on connaît
 *  les faits, s'il entre et sinon pourquoi. `services/listes-selection.ts`
 *  assemble les faits. Testé sans base (`tests/filtres-composition.test.ts`).
 * =============================================================================
 */

import { z } from "zod";

/** « Appelé récemment » : un appel consigné, par n'importe qui, depuis ce nombre de jours. */
export const JOURS_APPEL_RECENT = 14;

export type FiltresComposition = {
  exclureClients: boolean;
  exclureRdvAVenir: boolean;
  exclureAppelesRecemment: boolean;
  exclureReservesCollegue: boolean;
  /** Un contact déjà dans la campagne Flunter d'une autre liste (21/12/2026). */
  exclureDansAutreCampagne: boolean;
  /** Un contact dans la zone réservée à un autre BM (21/12/2026, règle 96). */
  exclureTerritoiresAutres: boolean;
};

/** Le défaut : tout entre, sauf les réservés d'un collègue (protection, décochable). */
export const FILTRES_COMPOSITION_PAR_DEFAUT: FiltresComposition = {
  exclureClients: false,
  exclureRdvAVenir: false,
  exclureAppelesRecemment: false,
  exclureReservesCollegue: true,
  exclureDansAutreCampagne: true,
  exclureTerritoiresAutres: true,
};

/** Aucune case cochée : ce que « Ajouter quand même » applique aux écartés nommés. */
export const AUCUN_FILTRE_COMPOSITION: FiltresComposition = {
  exclureClients: false,
  exclureRdvAVenir: false,
  exclureAppelesRecemment: false,
  exclureReservesCollegue: false,
  exclureDansAutreCampagne: false,
  exclureTerritoiresAutres: false,
};

/** Un filtre absent prend sa valeur par défaut — une entrée d'API minimale reste valable. */
export const schemaFiltresComposition = z
  .object({
    exclureClients: z.boolean().optional(),
    exclureRdvAVenir: z.boolean().optional(),
    exclureAppelesRecemment: z.boolean().optional(),
    exclureReservesCollegue: z.boolean().optional(),
    exclureDansAutreCampagne: z.boolean().optional(),
    exclureTerritoiresAutres: z.boolean().optional(),
  })
  .optional()
  .transform(
    (lus): FiltresComposition => ({
      exclureClients: lus?.exclureClients ?? FILTRES_COMPOSITION_PAR_DEFAUT.exclureClients,
      exclureRdvAVenir: lus?.exclureRdvAVenir ?? FILTRES_COMPOSITION_PAR_DEFAUT.exclureRdvAVenir,
      exclureAppelesRecemment: lus?.exclureAppelesRecemment ?? FILTRES_COMPOSITION_PAR_DEFAUT.exclureAppelesRecemment,
      exclureReservesCollegue: lus?.exclureReservesCollegue ?? FILTRES_COMPOSITION_PAR_DEFAUT.exclureReservesCollegue,
      exclureDansAutreCampagne: lus?.exclureDansAutreCampagne ?? FILTRES_COMPOSITION_PAR_DEFAUT.exclureDansAutreCampagne,
      exclureTerritoiresAutres: lus?.exclureTerritoiresAutres ?? FILTRES_COMPOSITION_PAR_DEFAUT.exclureTerritoiresAutres,
    }),
  );

/** Les cases, dans l'ordre de l'écran, avec leur libellé (règle 14 : le libellé appartient au métier). */
export const CASES_COMPOSITION: readonly { cle: keyof FiltresComposition; libelle: string }[] = [
  { cle: "exclureReservesCollegue", libelle: "Exclure les contacts réservés par un collègue" },
  { cle: "exclureDansAutreCampagne", libelle: "Exclure ceux déjà dans une autre campagne Flunter" },
  { cle: "exclureTerritoiresAutres", libelle: "Exclure les zones réservées à un autre Business Manager" },
  { cle: "exclureClients", libelle: "Exclure les clients" },
  { cle: "exclureRdvAVenir", libelle: "Exclure ceux qui ont un rendez-vous à venir" },
  { cle: "exclureAppelesRecemment", libelle: `Exclure ceux appelés ces ${JOURS_APPEL_RECENT} derniers jours` },
];

/** Pourquoi un contact n'est pas entré : la raison, et la case qui l'a écarté (aucune pour un blocage dur). */
export type MotifComposition = {
  raison: string;
  /** La case décochable qui l'a écarté ; `null` = blocage dur (opposition, archive). */
  filtre: keyof FiltresComposition | null;
};

/** Ce que l'on sait d'un contact pour décider. */
export type FaitsComposition = {
  optOut: boolean;
  archive: boolean;
  /** Le contact est chez un client : qui le gère (ou `null` si personne de nommé). */
  client: { gerePar: string | null } | null;
  /** Le prochain rendez-vous pris à venir, s'il y en a un. */
  rdvAVenirLe: Date | null;
  /** Le dernier appel consigné dans la fenêtre, s'il y en a un. */
  appeleLe: Date | null;
  /** La réservation d'un COLLÈGUE (jamais la sienne), s'il y en a une. */
  reserve: { parNom: string; jusquAu: Date } | null;
  /**
   * Déjà rencontré (membre d'une liste « Déjà rencontré ») : qui l'a rencontré.
   * `null` aussi quand la liste visée est elle-même « Déjà rencontré ».
   */
  dejaRencontrePar?: string | null;
  /** La campagne Flunter d'une AUTRE liste qui le porte déjà. */
  campagneAilleurs?: { bm: string; listeNom: string } | null;
  /** La zone d'un AUTRE BM (règle 96) qui le réserve : « Réservé à Alexis — Occitanie ». */
  territoire?: string | null;
};

const jourMois = (date: Date) =>
  date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });

/**
 * La décision, pure : `null` = le contact entre. L'opposition passe d'abord et
 * ne se décoche JAMAIS ; puis l'archive ; puis les cases, dans un ordre fixe,
 * la réservation d'un collègue en tête (c'est elle qu'on inclut d'un clic).
 */
export function motifDeComposition(faits: FaitsComposition, filtres: FiltresComposition): MotifComposition | null {
  if (faits.optOut) {
    return { raison: "Opposé(e) au démarchage (RGPD) : ne peut jamais entrer dans une liste.", filtre: null };
  }
  if (faits.archive) return { raison: "Fiche archivée : ne peut pas entrer dans une liste.", filtre: null };
  if (faits.dejaRencontrePar) {
    return {
      raison: `Déjà rencontré (par ${faits.dejaRencontrePar}) : toujours exclu d'une liste de prospection — il se relance depuis la liste « Déjà rencontré ».`,
      filtre: null,
    };
  }
  if (filtres.exclureDansAutreCampagne && faits.campagneAilleurs) {
    return {
      raison: `Déjà dans la campagne Flunter de ${faits.campagneAilleurs.bm} (liste « ${faits.campagneAilleurs.listeNom} ») (filtre « autre campagne Flunter »).`,
      filtre: "exclureDansAutreCampagne",
    };
  }
  if (filtres.exclureTerritoiresAutres && faits.territoire) {
    return { raison: `${faits.territoire} (filtre « zones d'un autre BM »).`, filtre: "exclureTerritoiresAutres" };
  }
  if (filtres.exclureReservesCollegue && faits.reserve) {
    return {
      raison: `Réservé par ${faits.reserve.parNom} jusqu'au ${jourMois(faits.reserve.jusquAu)} (filtre « réservés par un collègue »).`,
      filtre: "exclureReservesCollegue",
    };
  }
  if (filtres.exclureClients && faits.client) {
    const qui = faits.client.gerePar ? `géré par ${faits.client.gerePar}` : "géré par le porteur du compte";
    return { raison: `Client — ${qui} (filtre « clients »).`, filtre: "exclureClients" };
  }
  if (filtres.exclureRdvAVenir && faits.rdvAVenirLe) {
    return { raison: `Rendez-vous prévu le ${jourMois(faits.rdvAVenirLe)} (filtre « rendez-vous à venir »).`, filtre: "exclureRdvAVenir" };
  }
  if (filtres.exclureAppelesRecemment && faits.appeleLe) {
    return { raison: `Appelé le ${jourMois(faits.appeleLe)} (filtre « appelés récemment »).`, filtre: "exclureAppelesRecemment" };
  }
  return null;
}
