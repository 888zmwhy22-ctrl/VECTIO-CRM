/**
 * =============================================================================
 *  L'arborescence d'une liste de personnes (décision de Louis du 10/12/2026)
 * =============================================================================
 *  « Mon équipe » range ses lignes dans l'ordre de l'organigramme (parcours en
 *  profondeur : un manager, puis toute son équipe, puis le suivant), chacune
 *  avec sa profondeur. Pour dessiner les traits de liaison, chaque ligne doit
 *  savoir trois choses, qu'on déduit de la seule suite des profondeurs :
 *
 *    - est-elle la DERNIÈRE de sa fratrie (« └ » plutôt que « ├ ») ;
 *    - pour chaque niveau au-dessus d'elle, un frère de l'ancêtre suit-il
 *      encore (le guide vertical continue) ;
 *    - a-t-elle une équipe sous elle (le manager, mis en avant).
 *
 *  Fonction pure : testée sans base ni écran (`tests/arborescence.test.ts`).
 * =============================================================================
 */

export type NoeudArborescence = {
  profondeur: number;
  /** Dernière de sa fratrie : le trait s'arrête à elle. */
  derniere: boolean;
  /**
   * Pour chaque niveau 1…profondeur-1 : le guide vertical de ce niveau
   * passe-t-il à côté de cette ligne (un frère de l'ancêtre suit encore) ?
   */
  guides: boolean[];
  /** La ligne suivante est plus profonde : c'est un manager. */
  aUneEquipe: boolean;
};

/**
 * `profondeurs` dans l'ordre d'affichage. Une profondeur qui saute un niveau
 * (donnée incohérente) est ramenée à « parent + 1 » : un trait ne doit jamais
 * pendre dans le vide.
 */
export function arborescence(profondeurs: readonly number[]): NoeudArborescence[] {
  const p: number[] = [];
  for (const brute of profondeurs) {
    const precedente = p.length > 0 ? p[p.length - 1] : -1;
    p.push(Math.max(0, Math.min(brute, precedente + 1)));
  }
  /** La ligne i a-t-elle encore un frère après elle (même profondeur, même parent) ? */
  const aUnFrereApres = (i: number) => {
    for (let j = i + 1; j < p.length; j += 1) {
      if (p[j] < p[i]) return false;
      if (p[j] === p[i]) return true;
    }
    return false;
  };
  return p.map((profondeur, i) => {
    const guides: boolean[] = [];
    // L'ancêtre de niveau k : la ligne précédente la plus proche de profondeur k.
    for (let k = 1; k < profondeur; k += 1) {
      let ancetre = i - 1;
      while (ancetre >= 0 && p[ancetre] !== k) ancetre -= 1;
      guides.push(ancetre >= 0 && aUnFrereApres(ancetre));
    }
    return {
      profondeur,
      derniere: !aUnFrereApres(i),
      guides,
      aUneEquipe: i + 1 < p.length && p[i + 1] > profondeur,
    };
  });
}
