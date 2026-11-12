/**
 * =============================================================================
 *  L'accroche suggérée avant un appel (lot 10c)
 * =============================================================================
 *  PAS D'IA, ET C'EST UNE DÉCISION (choix de Louis, 12/11/2026). Une accroche
 *  utile parle d'un consultant en mission chez le client, d'un rendez-vous
 *  récent avec un collègue, de ce qu'on s'était noté : envoyer cela à un
 *  service d'IA ferait sortir des missions et des contacts, ce que la règle 23
 *  interdit (« jamais un besoin, un contact ou un chiffre au cas où »).
 *
 *  L'accroche se compose donc à partir de FAITS déjà lus par l'écran, par
 *  ordre de force : un consultant chez eux vaut mieux qu'un collègue
 *  rencontré, qui vaut mieux qu'une note. Sans aucun fait, on ne l'invente
 *  pas — l'encart propose une question d'ouverture générique, présentée comme
 *  telle.
 *
 *  Fonction pure : testée sans base, et appelable depuis le mode appel comme
 *  depuis la base de prospection.
 * =============================================================================
 */

export type FaitsAccroche = {
  /** Un consultant en mission chez ce compte (prénom, et le poste vendu). */
  consultant?: { prenom: string; poste: string | null } | null;
  /** Un collègue du prospect rencontré récemment (prénom nom, poste). */
  collegueRencontre?: { nom: string; poste: string | null } | null;
  /** Ce qu'on s'était noté sur le contact (la colonne « Information »). */
  information?: string | null;
  /** Le compte est client. */
  client: boolean;
  /** Le métier évoqué par son poste, en clair (« Data & IA »). */
  metier?: string | null;
};

export type Accroche = {
  texte: string;
  /** D'où vient la phrase : l'écran le dit, pour qu'on sache sur quoi s'appuyer. */
  appui: "CONSULTANT" | "COLLEGUE" | "INFORMATION" | "GENERIQUE";
};

/** Une information trop longue n'est pas une accroche : on n'en garde que le début. */
function extrait(texte: string): string {
  const net = texte.replace(/\s+/g, " ").trim();
  const phrase = net.split(/(?<=[.!?])\s/)[0] ?? net;
  return phrase.length > 140 ? `${phrase.slice(0, 137).trimEnd()}…` : phrase;
}

export function suggererAccroche(faits: FaitsAccroche): Accroche {
  if (faits.consultant) {
    const sujet = faits.metier ? ` sur la partie ${faits.metier}` : "";
    return {
      appui: "CONSULTANT",
      texte: `« ${faits.consultant.prenom} est chez vous${faits.consultant.poste ? ` comme ${faits.consultant.poste}` : ""} : quels sont vos prochains chantiers${sujet} ? »`,
    };
  }
  if (faits.collegueRencontre) {
    return {
      appui: "COLLEGUE",
      texte: `« J'ai récemment échangé avec ${faits.collegueRencontre.nom}${faits.collegueRencontre.poste ? ` (${faits.collegueRencontre.poste})` : ""} : je voulais avoir votre regard sur vos projets à venir. »`,
    };
  }
  if (faits.information?.trim()) {
    return { appui: "INFORMATION", texte: `À reprendre : ${extrait(faits.information)}` };
  }
  return {
    appui: "GENERIQUE",
    texte: faits.client
      ? "« Nous travaillons déjà ensemble : quels sont les sujets qui vont démarrer chez vous ce trimestre ? »"
      : "« Quels sont les chantiers techniques qui vont démarrer chez vous dans les prochains mois ? »",
  };
}
