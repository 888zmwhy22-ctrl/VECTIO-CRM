/**
 * =============================================================================
 *  Hors pilotage commercial (11/12/2026) — fonctions pures
 * =============================================================================
 *  Un profil NON COMMERCIAL (CFO, CTO…) n'a ni ligne dans « Mon équipe » ni
 *  objectif commercial, mais reste dans la PYRAMIDE : on masque sa ligne, on
 *  ne coupe pas la hiérarchie sous lui. Pour répartir un objectif, il est donc
 *  TRANSPARENT : ses rattachés comptent comme les n-1 de son responsable.
 * =============================================================================
 */

/**
 * Les n-1 « commerciaux » de chacun : un n-1 hors pilotage est remplacé par
 * ses propres n-1 (récursivement). La pyramide réelle ne change pas.
 */
export function n1SansHorsPilotage(
  n1Directs: ReadonlyMap<string, readonly string[]>,
  horsPilotage: ReadonlySet<string>,
): Map<string, string[]> {
  if (horsPilotage.size === 0) return new Map([...n1Directs].map(([id, n1]) => [id, [...n1]]));
  const effectifs = (id: string, vus: Set<string>): string[] =>
    (n1Directs.get(id) ?? []).flatMap((n1) => {
      if (vus.has(n1)) return [];
      vus.add(n1);
      return horsPilotage.has(n1) ? effectifs(n1, vus) : [n1];
    });
  return new Map([...n1Directs.keys()].map((id) => [id, effectifs(id, new Set([id]))]));
}

/**
 * Le responsable « commercial » d'une personne : le premier ascendant qui
 * n'est pas hors pilotage, `null` s'il n'y en a pas. Pour les « têtes » d'une
 * société : sous un CFO, un commercial reste sous le responsable du CFO.
 */
export function responsableSansHorsPilotage(
  responsableId: string | null,
  responsableDe: (id: string) => string | null,
  horsPilotage: ReadonlySet<string>,
): string | null {
  const vus = new Set<string>();
  let courant = responsableId;
  while (courant && horsPilotage.has(courant) && !vus.has(courant)) {
    vus.add(courant);
    courant = responsableDe(courant);
  }
  return courant && !horsPilotage.has(courant) ? courant : null;
}
