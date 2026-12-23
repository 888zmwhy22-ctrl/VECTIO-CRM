/**
 * =============================================================================
 *  Mail de réponse négative (no go) — composition pure (23/12/2026)
 * =============================================================================
 *  LE CRM N'ENVOIE RIEN (règle 25) : il compose un lien `mailto:` que la
 *  messagerie de qui clique ouvre, pré-rempli. Les variables d'un modèle :
 *  {prénom}, {poste}, {entreprise} — écrites avec ou sans accent, en
 *  majuscules ou non. Une variable inconnue reste telle quelle : on la voit
 *  dans le brouillon, on ne l'invente pas.
 * =============================================================================
 */

export const VARIABLES_MAIL_NO_GO = ["{prénom}", "{poste}", "{entreprise}"] as const;

export type ValeursMailNoGo = { prenom: string; poste: string; entreprise: string };

/** Remplace les variables d'un texte par leurs valeurs. */
export function remplirVariables(texte: string, valeurs: ValeursMailNoGo): string {
  return texte.replace(/\{\s*(pr[ée]nom|poste|entreprise)\s*\}/giu, (_tout, nom: string) => {
    const cle = nom.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (cle === "prenom") return valeurs.prenom;
    if (cle === "poste") return valeurs.poste;
    return valeurs.entreprise;
  });
}

/**
 * Le lien `mailto:` pré-rempli : destinataire, objet et corps encodés (RFC
 * 6068 : `%20` pour une espace, `%0D%0A` pour un retour à la ligne).
 */
export function lienMailNoGo(
  email: string,
  modele: { objet: string; corps: string },
  valeurs: ValeursMailNoGo,
): string {
  const objet = remplirVariables(modele.objet, valeurs);
  const corps = remplirVariables(modele.corps, valeurs).replace(/\r?\n/g, "\r\n");
  return `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`;
}
