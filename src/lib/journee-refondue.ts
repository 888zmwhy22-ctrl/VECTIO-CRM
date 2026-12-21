/**
 * =============================================================================
 *  Ma journée refondue (10/12/2026)
 * =============================================================================
 *  Décision de Louis : le business d'abord et toujours visible, l'admin en
 *  bas, repliée. Ce fichier ne LIT rien et ne DÉCIDE pas qui voit quoi : il
 *  range ce que `lireMaJournee` a déjà rendu — chaque famille n'existe que si
 *  son service l'a renvoyée (permissions et visibilités inchangées).
 *
 *  Deux fonctions pures, testées sans base (`tests/journee-refondue.test.ts`) :
 *    - `regrouperPointsAValider` : les points hebdo qui m'attendent, une
 *      entrée par PERSONNE (fini la liste à plat de huit lignes) ;
 *    - `famillesDuSuivi` : les compteurs que la section repliée montre
 *      fermée, pour savoir ce qui attend sans l'ouvrir.
 * =============================================================================
 */

export type PointAValider = {
  personneId: string;
  nom: string;
  semaine: string;
  libelle: string;
  envoiAutomatique: boolean;
};

export type PointsDUnePersonne = {
  personneId: string;
  nom: string;
  /** Ses semaines à valider, de la plus ancienne à la plus récente. */
  semaines: Omit<PointAValider, "personneId" | "nom">[];
  /** Au moins une semaine envoyée automatiquement, que personne n'a relue. */
  nonRelu: boolean;
};

/**
 * Une entrée par personne, dans l'ordre alphabétique de son nom (stable : deux
 * lectures du même état montrent la même chose) ; ses semaines de la plus
 * ancienne à la plus récente — on valide dans l'ordre où elles sont dues.
 */
export function regrouperPointsAValider(points: readonly PointAValider[]): PointsDUnePersonne[] {
  const parPersonne = new Map<string, PointsDUnePersonne>();
  for (const point of points) {
    const entree = parPersonne.get(point.personneId) ?? {
      personneId: point.personneId,
      nom: point.nom,
      semaines: [],
      nonRelu: false,
    };
    entree.semaines.push({ semaine: point.semaine, libelle: point.libelle, envoiAutomatique: point.envoiAutomatique });
    entree.nonRelu ||= point.envoiAutomatique;
    parPersonne.set(point.personneId, entree);
  }
  const groupes = [...parPersonne.values()];
  for (const groupe of groupes) groupe.semaines.sort((a, b) => a.semaine.localeCompare(b.semaine));
  return groupes.sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.personneId.localeCompare(b.personneId));
}

/** Les familles de « Suivi & administration », dans l'ordre de la section ouverte. */
export const FAMILLES_SUIVI = [
  "POINTS_HEBDO",
  "BILANS",
  "DOCUMENTS",
  "QUALITE",
  "SUIVI_MISSIONS",
  "RGPD",
  "ACCES",
  "IA",
  // 21/12/2026 : les références de MES candidats qui attendent un appel.
  "REFERENCES",
  "A_COMPLETER",
] as const;
export type FamilleSuivi = (typeof FAMILLES_SUIVI)[number];

export const LIBELLES_FAMILLES_SUIVI: Record<FamilleSuivi, string> = {
  POINTS_HEBDO: "Points hebdo",
  BILANS: "Bilans",
  DOCUMENTS: "Documents",
  QUALITE: "Qualité",
  SUIVI_MISSIONS: "Suivi des missions",
  RGPD: "Information RGPD",
  ACCES: "Demandes d'accès",
  IA: "Appels à Claude",
  REFERENCES: "Références à prendre",
  A_COMPLETER: "À compléter",
};

export type CompteurFamille = {
  famille: FamilleSuivi;
  libelle: string;
  nombre: number;
  /** Une échéance dépassée, ou une obligation légale : le compteur se lit en rouge. */
  urgent: boolean;
};

/**
 * Ce que chaque service a rendu, réduit à un nombre et une urgence. Une
 * famille à zéro DISPARAÎT : une ligne « 0 » qui ne demande rien se lit une
 * fois, puis plus jamais.
 */
export function famillesDuSuivi(entree: {
  pointsHebdo: { mesPoints: number; aValider: number; enRetard: boolean } | null;
  bilans: { nombre: number; enRetard: boolean };
  documents: { nombre: number; enRetard: boolean };
  qualite: { nombre: number; enRetard: boolean };
  suiviMissions: { nombre: number; enRetard: boolean };
  rgpd: number;
  acces: number;
  /** Le plafond des appels à Claude approche (`ALERTE`) ou est atteint. */
  ia: "ALERTE" | "ATTEINT" | null;
  aCompleter: number;
  /** Les références de mes candidats « À prendre » ou « À relancer » (21/12/2026). */
  references?: number;
}): CompteurFamille[] {
  const nombres: Record<FamilleSuivi, { nombre: number; urgent: boolean }> = {
    POINTS_HEBDO: {
      nombre: entree.pointsHebdo ? entree.pointsHebdo.mesPoints + entree.pointsHebdo.aValider : 0,
      urgent: entree.pointsHebdo?.enRetard ?? false,
    },
    BILANS: { nombre: entree.bilans.nombre, urgent: entree.bilans.enRetard },
    DOCUMENTS: { nombre: entree.documents.nombre, urgent: entree.documents.enRetard },
    QUALITE: { nombre: entree.qualite.nombre, urgent: entree.qualite.enRetard },
    SUIVI_MISSIONS: { nombre: entree.suiviMissions.nombre, urgent: entree.suiviMissions.enRetard },
    // L'information RGPD en retard est une obligation légale (article 14) :
    // toujours rouge.
    RGPD: { nombre: entree.rgpd, urgent: true },
    ACCES: { nombre: entree.acces, urgent: false },
    IA: { nombre: entree.ia ? 1 : 0, urgent: entree.ia === "ATTEINT" },
    REFERENCES: { nombre: entree.references ?? 0, urgent: false },
    A_COMPLETER: { nombre: entree.aCompleter, urgent: false },
  };
  return FAMILLES_SUIVI.filter((famille) => nombres[famille].nombre > 0).map((famille) => ({
    famille,
    libelle: LIBELLES_FAMILLES_SUIVI[famille],
    nombre: nombres[famille].nombre,
    urgent: nombres[famille].urgent,
  }));
}
