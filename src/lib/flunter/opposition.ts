/**
 * =============================================================================
 *  Flunter — un résultat d'appel qui DIT une opposition au démarchage
 * =============================================================================
 *  Lot « Listes par BM » 3 (décision de Louis du 16/12/2026) : quand le
 *  résultat d'un appel est « ne plus appeler » ou un équivalent, l'opposition
 *  s'applique TOUT DE SUITE au contact, sans attendre que l'auteur de l'appel
 *  soit confirmé. C'est la seule opposition que le CRM déduise d'un libellé
 *  Flunter : il faut qu'il le DISE sans ambiguïté. « Pas intéressé » ou « ne
 *  pas rappeler » (qui veut dire « pas besoin de rappeler ») n'en sont pas.
 *
 *  Fonction PURE, sans base ni réseau.
 * =============================================================================
 */

const sansAccents = (texte: string) =>
  texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const MOTIFS = [
  /\bne (plus|jamais) (l |m |me |nous |la |le )?(appeler|contacter|demarcher|solliciter)\b/,
  /\bne pas (l |m |me |nous |la |le )?(appeler|contacter|demarcher|solliciter)\b/,
  /\bdo ?n ?o?t call\b/,
  /\bdont call\b/,
  /\bdnc\b/,
  /\bopposition\b/,
  /\boppose(e)? au demarchage\b/,
  /\bbloctel\b/,
  /\bstop demarchage\b/,
];

export function libelleDitOpposition(libelle: string | null | undefined): boolean {
  if (!libelle) return false;
  const texte = sansAccents(libelle);
  return MOTIFS.some((motif) => motif.test(texte));
}
