/**
 * Vider les coordonnées d'un contact (18/12/2026) — l'outil. QUAND le faire se
 * décide en un seul endroit : `coordonnees-contacts.ts` (21/12/2026, règle 97).
 */

/**
 * Les COORDONNÉES d'un contact qu'on montre sans l'ouvrir (18/12/2026) : vidées
 * dans le service, pour que ni l'écran, ni l'API, ni un export ne les portent.
 * Le nom, le poste et l'entreprise restent : c'est ce qui dit « déjà suivi ».
 */
export function masquerCoordonnees<T extends object>(contact: T): T {
  return {
    ...contact,
    ...("email" in contact ? { email: null } : {}),
    ...("emailPerso" in contact ? { emailPerso: null } : {}),
    ...("telephone" in contact ? { telephone: null } : {}),
    ...("mobile" in contact ? { mobile: null } : {}),
    ...("mobilePerso" in contact ? { mobilePerso: null } : {}),
    ...("linkedinUrl" in contact ? { linkedinUrl: null } : {}),
    ...("notes" in contact ? { notes: null } : {}),
    ...("cleTelephone" in contact ? { cleTelephone: null } : {}),
    ...("cleLinkedin" in contact ? { cleLinkedin: null } : {}),
    // La colonne GÉNÉRÉE de recherche recopie l'email (règle 2) : vidée aussi,
    // sinon l'adresse part dans le JSON de l'API (trouvé par le test, 21/12/2026).
    ...("rechercheSansAccents" in contact ? { rechercheSansAccents: null } : {}),
  };
}
