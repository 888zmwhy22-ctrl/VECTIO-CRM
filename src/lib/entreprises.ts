/**
 * =============================================================================
 *  Le nom d'une entreprise, comparé à ceux des comptes (lot « Intelligence de
 *  compte »)
 * =============================================================================
 *  UNE SEULE CLÉ POUR TOUT LE CRM : la création d'un compte (refus d'un
 *  doublon) et le rapprochement d'une expérience de candidat (« j'ai
 *  travaillé chez GROUPE MERIDIEN SAS ») passent par `cleEntreprise`.
 *  Écrite deux fois, la tolérance aurait divergé, et un candidat aurait été
 *  rattaché à un compte que la création, elle, n'aurait pas reconnu.
 *
 *  CE QUE LA CLÉ OUBLIE : les accents, la casse, la ponctuation, la forme
 *  juridique FINALE (`nomCommercial`, déjà éprouvée par le rapprochement des
 *  factures — on l'importe, on ne la recopie pas) et le mot « groupe ».
 *  « Groupe Méridien », « GROUPE MERIDIEN SAS » et « Méridien S.A.S. » ont la
 *  même clé.
 *
 *  DEUX NIVEAUX DE RESSEMBLANCE, ET ILS NE SE TRAITENT PAS PAREIL (décision
 *  de Louis du 25/11/2026) :
 *    - même clé : c'est la même entreprise. La création est REFUSÉE (« Ouvrir
 *      la fiche existante ») et une expérience s'y rattache d'office ;
 *    - un nom contenu dans l'autre, mot pour mot (« Méridien » dans
 *      « Méridien Tech »), ou une filiale connue : c'est PEUT-ÊTRE la même
 *      maison. On AVERTIT, jamais on ne refuse : une personne choisit entre
 *      « Rattacher comme filiale » et « C'est une entité distincte ».
 *
 *  Fonctions PURES : elles reçoivent la liste des comptes, elles ne lisent
 *  pas la base — elles se testent sans elle, et le service décide de ce
 *  qu'il leur montre.
 * =============================================================================
 */

import { nomCommercial } from "@/lib/finance/rapprochement";

/** Les mots qui disent « groupe » sans rien dire de l'entreprise. */
const MOTS_GROUPE = new Set(["groupe", "group", "groupement"]);

/**
 * La clé de comparaison d'un nom d'entreprise.
 *
 * « Groupe » n'est retiré que s'il reste autre chose : une entreprise qui
 * s'appellerait « Groupe » tout court ne doit pas devenir une clé vide, qui
 * ressemblerait à tout.
 */
export function cleEntreprise(nom: string): string {
  const mots = nomCommercial(nom)
    // Un trait d'union ou une apostrophe séparent deux mots : « Saint-Gobain »
    // et « Saint Gobain » sont la même entreprise.
    .replace(/[-'’/&+]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const utiles = mots.filter((mot) => !MOTS_GROUPE.has(mot));
  return (utiles.length > 0 ? utiles : mots).join(" ");
}

/**
 * Le compte qui porte DÉJÀ la clé de ce nom, parmi ceux proposés (15/12/2026,
 * « Nouveau contact » en saisie manuelle) : « Ipsen SA » tapé face à « Ipsen »
 * fait choisir « Ipsen » plutôt que créer un doublon. Même `cleEntreprise`
 * que la création, qui refuserait de toute façon (règle 43) ; un nom vide n'a
 * pas de compte.
 */
export function compteDeMemeCle<C extends { readonly id: string; readonly libelle: string }>(
  nom: string,
  comptes: readonly C[],
): C | null {
  const cle = cleEntreprise(nom);
  if (!cle) return null;
  return comptes.find((compte) => cleEntreprise(compte.libelle) === cle) ?? null;
}

/**
 * Vrai si les mots de `courte` apparaissent, D'UN SEUL TENANT, dans `longue`.
 * Mot pour mot et pas en sous-chaîne : « Axa » ne doit pas ressembler à
 * « Praxair ».
 */
function contenuMotAMot(courte: string, longue: string): boolean {
  if (courte === "" || courte === longue) return false;
  return ` ${longue} `.includes(` ${courte} `);
}

/** Ce qu'il faut savoir d'un compte pour le comparer. */
export type CompteComparable = {
  id: string;
  nom: string;
  siren?: string | null;
  compteParentId: string | null;
};

export type MotifRessemblance =
  /** Même SIREN : la même personne morale, sans discussion. */
  | "SIREN"
  /** Même clé : le même nom, à l'orthographe près. */
  | "MEME_NOM"
  /** L'entité ou la filiale citée est une filiale connue de ce compte. */
  | "FILIALE_CONNUE"
  /** Un nom est contenu dans l'autre, mot pour mot. */
  | "NOM_CONTENU";

export type Ressemblance<C extends CompteComparable = CompteComparable> = {
  compte: C;
  motif: MotifRessemblance;
};

/** Les motifs qui désignent la MÊME entreprise ; les autres ne font qu'avertir. */
export function motifCertain(motif: MotifRessemblance): boolean {
  return motif === "SIREN" || motif === "MEME_NOM";
}

const ORDRE: Record<MotifRessemblance, number> = {
  SIREN: 0,
  MEME_NOM: 1,
  FILIALE_CONNUE: 2,
  NOM_CONTENU: 3,
};

/**
 * Les comptes qui ressemblent à un nom d'entreprise, du plus sûr au moins
 * sûr. Un compte n'apparaît qu'une fois, sous son motif le plus sûr.
 *
 * `entite` est l'entité ou la filiale citée en plus du nom (« Société
 * Générale », entité « SG CIB ») : si elle correspond à une FILIALE d'un
 * compte qui ressemble au nom, c'est cette filiale qu'on propose d'abord.
 */
export function comptesRessemblants<C extends CompteComparable>(
  cite: { nom: string; siren?: string | null; entite?: string | null },
  comptes: readonly C[],
): Ressemblance<C>[] {
  const cle = cleEntreprise(cite.nom);
  if (cle === "") return [];
  const cleEntite = cite.entite ? cleEntreprise(cite.entite) : "";

  const trouves = new Map<string, Ressemblance<C>>();
  const retenir = (compte: C, motif: MotifRessemblance) => {
    const deja = trouves.get(compte.id);
    if (!deja || ORDRE[motif] < ORDRE[deja.motif]) trouves.set(compte.id, { compte, motif });
  };

  for (const compte of comptes) {
    if (cite.siren && compte.siren && compte.siren === cite.siren) {
      retenir(compte, "SIREN");
      continue;
    }
    const cleCompte = cleEntreprise(compte.nom);
    if (cleCompte === cle) retenir(compte, "MEME_NOM");
    else if (contenuMotAMot(cleCompte, cle) || contenuMotAMot(cle, cleCompte)) retenir(compte, "NOM_CONTENU");
  }

  // LES FILIALES CONNUES : une filiale d'un compte qui ressemble au nom, et
  // qui porte le nom de l'entité citée — ou qui le contient.
  const parents = new Set([...trouves.values()].map((r) => r.compte.id));
  if (cleEntite !== "" && parents.size > 0) {
    for (const compte of comptes) {
      if (!compte.compteParentId || !parents.has(compte.compteParentId)) continue;
      const cleFiliale = cleEntreprise(compte.nom);
      if (cleFiliale === cleEntite || contenuMotAMot(cleEntite, cleFiliale) || contenuMotAMot(cleFiliale, cleEntite)) {
        retenir(compte, "FILIALE_CONNUE");
      }
    }
  }

  return [...trouves.values()].sort(
    (a, b) => ORDRE[a.motif] - ORDRE[b.motif] || a.compte.nom.localeCompare(b.compte.nom, "fr"),
  );
}

/**
 * Le compte auquel une expérience se rattache D'OFFICE : une filiale connue
 * de l'entité citée si elle existe, sinon le seul compte de même nom ou de
 * même SIREN. Deux comptes au même nom : on ne choisit pas, on propose.
 */
export function rattachementCertain<C extends CompteComparable>(
  ressemblances: readonly Ressemblance<C>[],
): C | null {
  const certains = ressemblances.filter((r) => motifCertain(r.motif));
  if (certains.length !== 1) return null;
  const filiale = ressemblances.filter((r) => r.motif === "FILIALE_CONNUE" && r.compte.compteParentId === certains[0].compte.id);
  if (filiale.length === 1) return filiale[0].compte;
  return certains[0].compte;
}
