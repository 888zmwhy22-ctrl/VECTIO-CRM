/**
 * =============================================================================
 *  Délit de marchandage et prêt de main-d'œuvre illicite — règles PURES
 * =============================================================================
 *  Décision de Louis du 09/12/2026 (docs/GUIDE_DOCUMENTS.md). Une PTF, un
 *  ordre de mission ou un suivi décrivent une PRESTATION DE SERVICE :
 *  objectifs, livrables, jalons, résultats. VECTIO encadre son personnel et
 *  en reste seul responsable (articles L8231-1 et L8241-1 du Code du
 *  travail : le délit de marchandage et le prêt de main-d'œuvre illicite).
 *
 *  CE FICHIER NE CORRIGE RIEN. Il TROUVE, dans un texte qui va partir dans
 *  un document, les formulations qui laissent entendre une subordination au
 *  client, et le service REFUSE :
 *    · la rédaction de Claude (PTF, ordre de mission) qui en contient une ;
 *    · la génération d'un document dont un champ REMPLI AUTOMATIQUEMENT
 *      (description d'un besoin, compte rendu d'un point de suivi…) en
 *      contient une — l'écran nomme le champ, on corrige la fiche source.
 *  Le texte des MODÈLES, lui, n'est jamais touché : il se signale au dépôt
 *  (`VOCABULAIRE_A_RISQUE`, `documents-mission.ts`) et se fait relire par un
 *  avocat.
 *
 *  Comparé sans accents ni casse, mot entier : « renforcer la sécurité » n'est
 *  pas « un renfort ».
 * =============================================================================
 */

export type FormulationInterdite = { expression: string; motif: RegExp; pourquoi: string };

/**
 * Sans accents, en minuscules, apostrophes droites : la forme comparée.
 * CARACTÈRE PAR CARACTÈRE, pour garder la longueur du texte : l'extrait
 * montré à l'écran se lit alors aux mêmes positions dans l'original.
 */
export function texteCompare(texte: string): string {
  return texte
    .split("")
    .map((c) => {
      const simple = c.normalize("NFD").replace(/[̀-ͯ]/g, "");
      const ramene = simple.length === 1 ? simple : c;
      if (ramene === "’" || ramene === "‘" || ramene === "`") return "'";
      if (ramene === " ") return " ";
      const minuscule = ramene.toLocaleLowerCase("fr-FR");
      return minuscule.length === 1 ? minuscule : ramene;
    })
    .join("");
}

const mot = (corps: string) => new RegExp(`(^|[^a-z0-9])${corps}($|[^a-z0-9])`);

/**
 * LES FORMULATIONS INTERDITES (liste de Louis, complétée de leurs variantes).
 * Une nouvelle s'ajoute ICI : Claude, la génération et les tests la lisent.
 */
export const FORMULATIONS_INTERDITES: readonly FormulationInterdite[] = [
  { expression: "mise à disposition", motif: mot("(mise?s?|mettre|met|mettra|mettent) a (la )?disposition"), pourquoi: "une mise à disposition de personnel est un prêt de main-d'œuvre" },
  { expression: "renfort", motif: mot("renforts?"), pourquoi: "« renfort » décrit du personnel prêté, pas une prestation" },
  { expression: "sous la direction", motif: mot("sous (la )?direction"), pourquoi: "le collaborateur ne travaille que sous la direction de VECTIO" },
  { expression: "sous l'autorité", motif: mot("sous (l'|l |la )?autorite"), pourquoi: "l'autorité sur le collaborateur reste à VECTIO" },
  { expression: "sous la responsabilité du client", motif: mot("sous la responsabilite (du|de la|des) (client|cliente|clients)"), pourquoi: "le personnel reste sous la responsabilité de VECTIO" },
  { expression: "intégré à l'équipe", motif: mot("integre(e|s|es)? (a|au sein de|dans) (l'|l |les |la )?equipes?"), pourquoi: "un collaborateur intégré à l'équipe du client est un salarié prêté" },
  { expression: "horaires fixés par le client", motif: mot("horaires? (fixes?|definis?|imposes?|decides?) par"), pourquoi: "les horaires relèvent de l'employeur" },
  { expression: "horaires du client", motif: mot("horaires? (du|de la|des) (client|cliente|clients)"), pourquoi: "les horaires relèvent de l'employeur" },
  { expression: "congés fixés par le client", motif: mot("conges? (fixes?|definis?|imposes?|decides?|valides?) par"), pourquoi: "les congés relèvent de l'employeur" },
  { expression: "congés du client", motif: mot("conges? (du|de la|des) (client|cliente|clients)"), pourquoi: "les congés relèvent de l'employeur" },
  { expression: "manager du client", motif: mot("(managers?|manageurs?|chefs? d'equipe|responsables? hierarchiques?) (du|de la|des|chez le|cote) (client|cliente|clients)"), pourquoi: "un manager du client qui encadre le collaborateur" },
  { expression: "manager client", motif: mot("(managers?|chefs? d'equipe) clients?"), pourquoi: "un manager du client qui encadre le collaborateur" },
  { expression: "hiérarchie du client", motif: mot("hierarchie (du|de la|des) (client|cliente|clients)"), pourquoi: "la hiérarchie du collaborateur est chez VECTIO" },
  { expression: "ordres du client", motif: mot("(ordres?|instructions|directives) (du|de la|des) (client|cliente|clients)"), pourquoi: "le client ne donne pas d'ordres au collaborateur" },
  { expression: "rend compte au client", motif: mot("rend(ra|re|ent)? compte (au|a la|aux) (client|cliente|clients)"), pourquoi: "le collaborateur rend compte à VECTIO" },
  { expression: "lien de subordination", motif: mot("(lien de )?subordination"), pourquoi: "aucune subordination au client ne s'écrit" },
  { expression: "régie", motif: mot("regie"), pourquoi: "la régie décrit du temps vendu, pas un résultat" },
  { expression: "prêt de personnel", motif: mot("pret (de personnel|de main)"), pourquoi: "un prêt de personnel à but lucratif est interdit" },
];

export type Trouvaille = { expression: string; pourquoi: string; extrait: string };

/** Les formulations interdites d'un texte, chacune une fois, avec où elle se trouve. */
export function formulationsInterditesDans(texte: string | null | undefined): Trouvaille[] {
  if (!texte) return [];
  const compare = texteCompare(texte);
  const trouvees: Trouvaille[] = [];
  for (const { expression, motif, pourquoi } of FORMULATIONS_INTERDITES) {
    const correspondance = motif.exec(compare);
    if (!correspondance) continue;
    // La forme comparée garde la longueur du texte : l'extrait se lit dans l'original.
    const debut = Math.max(0, correspondance.index - 30);
    const fin = Math.min(texte.length, correspondance.index + correspondance[0].length + 30);
    const extrait = `${debut > 0 ? "…" : ""}${texte.slice(debut, fin).replace(/\s+/g, " ").trim()}${fin < texte.length ? "…" : ""}`;
    trouvees.push({ expression, pourquoi, extrait });
  }
  return trouvees;
}

/**
 * LES CHAMPS D'UN DOCUMENT qui portent une formulation interdite : une ligne
 * par champ et par formulation, avec le libellé du champ pour que l'écran
 * dise QUOI corriger, et où.
 */
export function champsEnMarchandage(
  valeurs: Readonly<Record<string, string | readonly string[] | null>>,
  libelles: ReadonlyMap<string, string>,
): string[] {
  const lignes: string[] = [];
  for (const [nom, valeur] of Object.entries(valeurs)) {
    const texte = Array.isArray(valeur) ? valeur.join("\n") : (valeur as string | null);
    for (const trouvee of formulationsInterditesDans(texte)) {
      lignes.push(`${libelles.get(nom) ?? nom} : « ${trouvee.expression} » (${trouvee.pourquoi}) — « ${trouvee.extrait} »`);
    }
  }
  return lignes;
}
