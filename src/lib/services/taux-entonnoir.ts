/**
 * =============================================================================
 *  Service — Les taux de l'entonnoir, par société (objectifs en cascade)
 * =============================================================================
 *  Un taux se SAISIT (Founders, par société), sinon il est le taux RÉEL des
 *  six derniers mois CLOS de la société, sinon la valeur par défaut
 *  (`TAUX_PAR_DEFAUT`, `src/lib/objectifs-cascade.ts`). Rien n'est stocké
 *  pour le réel : il se calcule à la lecture (règle 20), par les clauses des
 *  indicateurs (règle 21), en COMPTANT — jamais en chargeant les faits.
 *
 *  Le « groupe » (une personne rattachée au Groupe, ou à plusieurs sociétés)
 *  prend les taux réels de tout le groupe, et ne se saisit pas.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { cleDeLecture, unParRendu } from "@/lib/lecture-par-rendu";
import { PORTEE_GROUPE, type Portee } from "@/lib/entite";
import { PERIMETRE_TOTAL } from "@/lib/perimetre";
import { retenirTaux, type TauxSociete } from "@/lib/objectifs-cascade";
import { clausesIndicateurs } from "@/lib/services/indicateurs";

/** Les six derniers mois CLOS : du 1er d'il y a six mois à la fin du mois dernier. */
export function fenetreDesTauxReels(maintenant: Date): { debut: Date; fin: Date } {
  const debut = new Date(maintenant.getFullYear(), maintenant.getMonth() - 6, 1, 0, 0, 0, 0);
  const fin = new Date(maintenant.getFullYear(), maintenant.getMonth(), 0, 23, 59, 59, 999);
  return { debut, fin };
}

/** Ce qu'une société a fait sur la fenêtre, étape par étape. */
export function compterEntonnoirSociete(societe: string, fenetre: { debut: Date; fin: Date }) {
  // Une fois par rendu pour la même société et la même fenêtre (11/12/2026).
  return unParRendu(cleDeLecture("entonnoirSociete", societe, fenetre.debut, fenetre.fin), () =>
    compterEntonnoirSocieteSansMemoire(societe, fenetre),
  );
}

async function compterEntonnoirSocieteSansMemoire(societe: string, fenetre: { debut: Date; fin: Date }) {
  const clauses = clausesIndicateurs(PERIMETRE_TOTAL, { portee: societe === PORTEE_GROUPE ? null : (societe as Portee) });
  const periode = { gte: fenetre.debut, lte: fenetre.fin };
  const [COLD_CALL, P_PLUS, RDV, BESOIN, CV_ENVOYE, RT, R_PLUS] = await Promise.all([
    db.activite.count({ where: clauses.COLD_CALL(periode) }),
    db.activite.count({ where: clauses.P_PLUS(periode) }),
    db.activite.count({ where: clauses.RDV(periode) }),
    db.besoin.count({ where: clauses.BESOIN(periode) }),
    db.positionnement.count({ where: clauses.SHOOTE(periode) }),
    db.positionnement.count({ where: clauses.RT(periode) }),
    db.positionnement.count({ where: clauses.R_PLUS(periode) }),
  ]);
  return { COLD_CALL, P_PLUS, RDV, BESOIN, CV_ENVOYE, RT, R_PLUS };
}

/**
 * Les taux retenus de ces sociétés (codes, ou `groupe`). Une requête pour les
 * taux saisis, sept comptages par société pour le réel.
 */
export async function lireTauxDesSocietes(
  societes: readonly string[],
  options: { maintenant?: Date } = {},
): Promise<Map<string, TauxSociete>> {
  const uniques = [...new Set(societes)];
  if (uniques.length === 0) return new Map();
  const fenetre = fenetreDesTauxReels(options.maintenant ?? new Date());
  const codesSaisis = uniques.filter((code) => code !== PORTEE_GROUPE);
  const saisis = await unParRendu(cleDeLecture("tauxSaisis", [...codesSaisis].sort()), () =>
    db.tauxEntonnoir.findMany({
      where: { societeCode: { in: codesSaisis } },
      select: { societeCode: true, transition: true, pourMille: true },
    }),
  );
  const resultat = new Map<string, TauxSociete>();
  await Promise.all(
    uniques.map(async (code) => {
      const comptes = await compterEntonnoirSociete(code, fenetre);
      const siens = Object.fromEntries(
        saisis.filter((ligne) => ligne.societeCode === code).map((ligne) => [ligne.transition, ligne.pourMille]),
      );
      resultat.set(code, retenirTaux(siens, comptes));
    }),
  );
  return resultat;
}

/** La société dont une personne prend les taux : la sienne si elle n'en a qu'une, sinon le groupe. */
export function societeDesTaux(societes: readonly string[]): string {
  const propres = societes.filter((code) => code !== PORTEE_GROUPE);
  return propres.length === 1 ? propres[0] : PORTEE_GROUPE;
}
