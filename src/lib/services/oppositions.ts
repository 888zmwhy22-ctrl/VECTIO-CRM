/**
 * =============================================================================
 *  Service — la liste d'opposition qui survit à l'effacement (lot I6, règle 4)
 * =============================================================================
 *  Deux usages, et deux seulement :
 *    - LIRE la liste, pour qu'un import ou une création ne fasse pas renaître
 *      une personne opposée dont la fiche a été anonymisée
 *      (`chargerListeOpposition`) ;
 *    - y ÉCRIRE, à l'anonymisation d'un contact opposé (`preparerEmpreintes`,
 *      appelée par le seul `rgpd-contacts.ts`).
 *  Rien ne s'y supprime.
 *
 *  UNE CLÉ ABSENTE OU CHANGÉE NE REND JAMAIS LA LISTE MUETTE : tant que la
 *  table est vide, il n'y a rien à vérifier et tout passe ; dès qu'elle
 *  contient une empreinte, une clé absente ou différente de celle qui l'a
 *  calculée fait REFUSER — un import refusé se voit, une personne opposée
 *  rappelée ne se voit qu'à sa plainte.
 * =============================================================================
 */

import { db } from "@/lib/db";
import {
  cleEmpreintes,
  empreintesDe,
  identifiantDeCle,
  valeursNormalisees,
  type CoordonneesPourOpposition,
} from "@/lib/empreintes-opposition";
import { echec, reussite, type ResultatService } from "@/lib/services/contexte";
import type { NatureEmpreinte } from "@/lib/referentiels";

const VOIR_EXPLOITATION = "Voir docs/EXPLOITATION.md, « Clé des empreintes d'opposition ».";

/** Le refus quand la liste existe mais que la clé n'est pas configurée. */
export const MESSAGE_CLE_ABSENTE =
  `La liste d'opposition ne peut pas être vérifiée : la clé CLE_EMPREINTES_OPPOSITION n'est pas configurée. Rien n'a été fait. ${VOIR_EXPLOITATION}`;

/** Le refus quand la clé configurée n'est pas celle qui a calculé la liste. */
export const MESSAGE_CLE_CHANGEE =
  `La clé CLE_EMPREINTES_OPPOSITION a changé : la liste d'opposition ne reconnaîtrait plus personne. Rien n'a été fait ; remettez la clé d'origine. ${VOIR_EXPLOITATION}`;

/**
 * La clé utilisable, après avoir vérifié qu'elle est bien celle de la liste.
 * `null` quand la liste est vide et qu'on ne fait que la LIRE : il n'y a rien
 * à vérifier, et un environnement dont la clé n'est pas encore posée ne doit
 * pas voir ses imports bloqués pour une liste qui n'existe pas.
 */
async function cleCoherente(
  usage: "lire" | "ecrire",
): Promise<ResultatService<{ cle: Buffer; cleId: string } | null>> {
  const existantes = await db.oppositionDemarchage.count();
  if (existantes === 0 && usage === "lire") return reussite(null);

  let cle: Buffer | null;
  try {
    cle = cleEmpreintes();
  } catch (erreur) {
    return echec(`${erreur instanceof Error ? erreur.message : MESSAGE_CLE_ABSENTE} ${VOIR_EXPLOITATION}`);
  }
  if (!cle) return echec(MESSAGE_CLE_ABSENTE);

  const cleId = identifiantDeCle(cle);
  if (existantes > 0) {
    const autreCle = await db.oppositionDemarchage.count({ where: { cleId: { not: cleId } } });
    if (autreCle > 0) return echec(MESSAGE_CLE_CHANGEE);
  }
  return reussite({ cle, cleId });
}

export type ListeOpposition = {
  /** Vrai si l'une de ces coordonnées appartient à une personne opposée effacée. */
  estOpposee: (coordonnees: CoordonneesPourOpposition) => boolean;
};

/**
 * La liste, chargée UNE fois (un import la consulte à chaque ligne). Refuse
 * si elle existe et que la clé manque ou a changé.
 */
export async function chargerListeOpposition(): Promise<ResultatService<ListeOpposition>> {
  const etat = await cleCoherente("lire");
  if (!etat.succes) return etat;
  if (!etat.donnees) return reussite({ estOpposee: () => false });

  const { cle } = etat.donnees;
  const connues = new Set(
    (await db.oppositionDemarchage.findMany({ select: { empreinte: true } })).map((ligne) => ligne.empreinte),
  );
  return reussite({
    estOpposee: (coordonnees) => empreintesDe(cle, coordonnees).some((e) => connues.has(e.empreinte)),
  });
}

/** Le refus d'une création ou d'un import pour une personne de la liste. */
export const MESSAGE_PERSONNE_OPPOSEE =
  "Cette personne s'est opposée au démarchage et sa fiche a été effacée : elle ne peut pas être recréée (même adresse, même numéro, même profil LinkedIn, ou même nom dans la même entreprise).";

/**
 * Refus prêt à rendre si ces coordonnées sont sur la liste — ou si la liste
 * ne peut pas être vérifiée. `null` : la création peut continuer.
 */
export async function refusSiOpposee(coordonnees: CoordonneesPourOpposition) {
  const liste = await chargerListeOpposition();
  if (!liste.succes) return liste;
  return liste.donnees.estOpposee(coordonnees) ? echec(MESSAGE_PERSONNE_OPPOSEE) : null;
}

export type EmpreintesAPoser = {
  cleId: string;
  lignes: { nature: NatureEmpreinte; empreinte: string }[];
};

/**
 * Les empreintes à poser pour une personne, calculées SANS RIEN ÉCRIRE : on
 * refuse avant d'effacer quoi que ce soit si la clé fait défaut.
 */
export async function preparerEmpreintes(
  coordonnees: CoordonneesPourOpposition,
): Promise<ResultatService<EmpreintesAPoser>> {
  // Aucune coordonnée, rien à retenir : la clé n'a pas à être là.
  if (valeursNormalisees(coordonnees).length === 0) return reussite({ cleId: "", lignes: [] });

  const etat = await cleCoherente("ecrire");
  if (!etat.succes) return etat;
  if (!etat.donnees) return echec(MESSAGE_CLE_ABSENTE);
  return reussite({ cleId: etat.donnees.cleId, lignes: empreintesDe(etat.donnees.cle, coordonnees) });
}
