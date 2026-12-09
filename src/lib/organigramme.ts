/**
 * =============================================================================
 *  L'organigramme dessiné (décision de Louis du 10/12/2026)
 * =============================================================================
 *  Une fonction PURE : des personnes (actives), leurs sociétés et leur
 *  responsable → un arbre par société, du haut vers les N-1. Aucune
 *  requête : la page relit `lireOrganigramme` et passe ce qu'elle a.
 *
 *  - Une personne paraît dans CHAQUE société où elle est rattachée.
 *  - La RACINE d'un arbre est quelqu'un de la société dont le responsable
 *    n'y est pas (ou n'existe pas) : un directeur au Groupe qui dirige une
 *    équipe Mistral ouvre l'arbre de Mistral par ses N-1.
 *  - Le COSMIC FOUNDER est toujours au Groupe (règle 32), qu'une ligne le
 *    dise ou non.
 *  - Une boucle ne peut pas exister (`verifierResponsable` la refuse) ; si
 *    l'une se glissait dans les données, une personne déjà dessinée ne l'est
 *    pas deux fois dans le même arbre — l'écran ne tourne jamais en rond.
 *  - « Du haut (moi) » : la branche de qui regarde passe en premier.
 *
 *  Une personne qui n'a aucune société paraît dans « Sans société » : elle
 *  ne voit rien (règle 32), et l'écran doit le montrer.
 * =============================================================================
 */

export type PersonneOrganigramme = {
  id: string;
  responsableId: string | null;
  societes: string[];
  /** Habilitation verrouillée (COSMIC FOUNDER) : au Groupe d'office. */
  auGroupeDOffice: boolean;
};

export type SocieteOrganigramme = { code: string; nom: string; couvreLeGroupe: boolean };

export type Noeud = { id: string; enfants: Noeud[]; taille: number };

export type ArbreSociete = { code: string; nom: string; racines: Noeud[]; effectif: number };

export const SANS_SOCIETE = "__SANS_SOCIETE__";

export function arbresParSociete(
  personnes: PersonneOrganigramme[],
  societes: SocieteOrganigramme[],
  moiId: string | null,
): ArbreSociete[] {
  const groupe = societes.find((s) => s.couvreLeGroupe)?.code ?? null;
  const membresDe = (p: PersonneOrganigramme) => {
    const codes = new Set(p.societes);
    if (p.auGroupeDOffice && groupe) codes.add(groupe);
    return codes;
  };
  const appartenances = new Map(personnes.map((p) => [p.id, membresDe(p)]));
  const ordreSocietes = [
    ...societes.filter((s) => s.couvreLeGroupe),
    ...societes.filter((s) => !s.couvreLeGroupe),
  ];
  const arbres: ArbreSociete[] = [];
  const sections: { code: string; nom: string }[] = [...ordreSocietes, { code: SANS_SOCIETE, nom: "Sans société" }];

  for (const section of sections) {
    const membres = personnes.filter((p) =>
      section.code === SANS_SOCIETE ? (appartenances.get(p.id)?.size ?? 0) === 0 : appartenances.get(p.id)?.has(section.code),
    );
    if (membres.length === 0) continue;
    const ids = new Set(membres.map((p) => p.id));
    const enfantsDe = new Map<string, PersonneOrganigramme[]>();
    for (const p of membres) {
      if (p.responsableId && ids.has(p.responsableId) && p.responsableId !== p.id) {
        enfantsDe.set(p.responsableId, [...(enfantsDe.get(p.responsableId) ?? []), p]);
      }
    }
    const dessines = new Set<string>();
    const construire = (p: PersonneOrganigramme): Noeud => {
      dessines.add(p.id);
      const enfants = (enfantsDe.get(p.id) ?? []).filter((e) => !dessines.has(e.id)).map(construire);
      return { id: p.id, enfants, taille: enfants.reduce((n, e) => n + 1 + e.taille, 0) };
    };
    const racinesBrutes = membres.filter((p) => !p.responsableId || !ids.has(p.responsableId) || p.responsableId === p.id);
    const racines = racinesBrutes.map(construire);
    // Une boucle sans racine (A → B → A) : ce qui reste se dessine à part.
    for (const p of membres) if (!dessines.has(p.id)) racines.push(construire(p));
    // Ma branche d'abord, puis les plus grandes équipes.
    const contient = (n: Noeud, id: string): boolean => n.id === id || n.enfants.some((e) => contient(e, id));
    racines.sort((a, b) => {
      const moiA = moiId && contient(a, moiId) ? 1 : 0;
      const moiB = moiId && contient(b, moiId) ? 1 : 0;
      return moiB - moiA || b.taille - a.taille;
    });
    arbres.push({ code: section.code, nom: section.nom, racines, effectif: membres.length });
  }
  return arbres;
}

/** Une équipe plus grande que ce seuil s'ouvre repliée : l'écran reste lisible. */
export const SEUIL_REPLI = 6;
