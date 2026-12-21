/**
 * =============================================================================
 *  « Mon équipe » : l'ordre et la profondeur de chaque ligne (21/12/2026)
 * =============================================================================
 *  Le LECTEUR est la racine (profondeur 0), puis toute sa chaîne en cascade
 *  dessous ; pour une portée « groupe », les autres arbres du groupe suivent.
 *
 *  LA PROFONDEUR SE CALCULE SUR CE QUI EST AFFICHÉ, jamais sur l'organigramme
 *  brut : c'est le nombre d'ancêtres AFFICHÉS AVANT la ligne. Avant ce
 *  correctif, les profondeurs étaient celles de l'organigramme et la ligne du
 *  lecteur était retirée : ses n-1 commençaient à 1, le dessin ramenait la
 *  première à 0 et nichait ses frères sous elle (Mathys et Alexis sous
 *  Gaëtan, tous trois rattachés à Sophie). Un ancêtre masqué (autre société,
 *  hors pilotage) ne décale donc plus personne.
 *
 *  INVARIANT : deux lignes de même responsable ont la même profondeur (le
 *  lecteur excepté, toujours racine). Fonction pure (`tests/mon-equipe.test.ts`).
 * =============================================================================
 */

export type LigneRangee = { id: string; profondeur: number; estMoi: boolean };

export function rangerMonEquipe(p: {
  moi: string;
  /** Le lecteur a-t-il sa ligne (un hors pilotage n'en a pas) ? */
  moiAffiche: boolean;
  /** Les racines des autres arbres à montrer après le sien (portée « groupe »). */
  autresRacines: readonly string[];
  /** Les n-1 commerciaux de chacun, dans l'ordre d'affichage. */
  n1Directs: ReadonlyMap<string, readonly string[]>;
  /** Une personne a-t-elle sa ligne (société choisie, hors pilotage) ? */
  affiche: (id: string) => boolean;
}): LigneRangee[] {
  const lignes: LigneRangee[] = [];
  const vus = new Set<string>();
  /**
   * Parcours en profondeur : `profondeurParent` est la profondeur du plus
   * proche ancêtre AFFICHÉ (-1 s'il n'y en a pas). Une personne masquée laisse
   * passer la profondeur de son parent à ses enfants.
   */
  const parcourir = (id: string, profondeurParent: number) => {
    if (vus.has(id)) return;
    vus.add(id);
    const estMoi = id === p.moi;
    const visible = estMoi ? p.moiAffiche : p.affiche(id);
    const profondeur = estMoi ? 0 : profondeurParent + 1;
    if (visible) lignes.push({ id, profondeur, estMoi });
    const pourLesEnfants = visible ? profondeur : profondeurParent;
    for (const enfant of p.n1Directs.get(id) ?? []) parcourir(enfant, pourLesEnfants);
  };
  parcourir(p.moi, -1);
  for (const racine of p.autresRacines) parcourir(racine, -1);
  return lignes;
}
