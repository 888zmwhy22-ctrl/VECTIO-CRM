/**
 * =============================================================================
 *  L'aide à l'appel — le choix et la composition (fonctions pures)
 * =============================================================================
 *  Décisions de Louis du 02/12/2026. Le panneau « Pour accrocher » du mode
 *  appel ne dit QUE des faits du CRM, déjà lus avec le périmètre de qui
 *  regarde : aucune IA, aucun appel réseau (règle 23, même vérification que
 *  `src/lib/cv/`). Ces fonctions ne lisent rien : elles choisissent et
 *  composent, et se testent sans base.
 *
 *    · UNE RÉFÉRENCE DU SECTEUR n'est NOMMÉE que si le compte est coché
 *      « référence citable » ; sinon « un acteur de votre secteur ». Jamais
 *      un consultant, jamais un chiffre.
 *    · LE PRÉNOM D'UN CONSULTANT ne se dit que dans l'historique du compte
 *      appelé, et seulement à qui voit la mission — le service ne le passe
 *      pas autrement.
 *    · LES PHRASES viennent des modèles réglés (communs au groupe) ; une
 *      phrase dont l'appui manque n'est pas proposée. La question générique
 *      ne sort que si rien d'autre n'existe, et se dit générique.
 * =============================================================================
 */

/** Les phrases réglées dans Administration › Aide à l'appel. */
export type ModelesAccroche = {
  phraseMission: string;
  phraseRencontre: string;
  phraseSignal: string;
  phraseReference: string;
  phraseHistorique: string;
  phraseGenerique: string;
};

/** Les phrases de départ : celles que l'accroche du lot 10c disait déjà. */
export const MODELES_ACCROCHE_PAR_DEFAUT: ModelesAccroche = {
  phraseMission: "« {consultant} est chez vous comme {poste} : quels sont vos prochains chantiers ? »",
  phraseRencontre: "« J'ai récemment échangé avec {collegue} : je voulais avoir votre regard sur vos projets à venir. »",
  phraseSignal: "« J'ai vu passer : {signal}. Est-ce que cela ouvre des besoins de votre côté ? »",
  phraseReference: "« Nous accompagnons {reference} : quels sont les sujets qui vous occupent en ce moment ? »",
  phraseHistorique: "« Nous travaillons avec {compte} depuis {depuis} : quels sujets vont démarrer chez vous ce trimestre ? »",
  phraseGenerique: "« Quels sont les chantiers techniques qui vont démarrer chez vous dans les prochains mois ? »",
};

/** Les repères que chaque phrase peut porter, pour l'écran de réglage. */
export const REPERES_ACCROCHE: Record<keyof ModelesAccroche, string[]> = {
  phraseMission: ["{consultant}", "{poste}", "{compte}"],
  phraseRencontre: ["{collegue}", "{compte}"],
  phraseSignal: ["{signal}", "{date}", "{compte}"],
  phraseReference: ["{reference}", "{secteur}"],
  phraseHistorique: ["{compte}", "{depuis}"],
  phraseGenerique: ["{compte}"],
};

/** Remplace les repères connus ; un repère inconnu reste tel quel, visible. */
export function remplir(modele: string, valeurs: Record<string, string>): string {
  return modele.replace(/\{(\w+)\}/g, (repere, cle: string) => valeurs[cle] ?? repere);
}

/** Un compte client du même secteur, tel que le service l'a lu. */
export type CompteReference = { nom: string; citable: boolean; memeNaf: boolean };

export type ReferenceSecteur = {
  /** Ce qui se dit : le nom d'un client citable, sinon « un acteur de votre secteur ». */
  texte: string;
  /** Les noms citables (au plus trois) ; vide si aucun ne l'est. */
  cites: string[];
  /** Combien d'autres clients du secteur, non citables ou au-delà des trois. */
  autres: number;
  /** Sur quoi s'appuie « même secteur ». */
  appui: "NAF" | "SECTEUR";
};

/**
 * La référence du secteur. Les clients citables d'abord (même NAF avant même
 * texte de secteur), au plus trois ; aucun citable → « un acteur de votre
 * secteur ». Aucun client du tout → `null`, la rubrique disparaît.
 */
export function choisirReference(comptes: readonly CompteReference[], libelleSecteur: string | null): ReferenceSecteur | null {
  if (comptes.length === 0) return null;
  const tries = [...comptes].sort((a, b) => Number(b.memeNaf) - Number(a.memeNaf) || a.nom.localeCompare(b.nom, "fr"));
  const cites = tries.filter((c) => c.citable).slice(0, 3).map((c) => c.nom);
  const anonyme = libelleSecteur ? `un acteur de votre secteur (${libelleSecteur})` : "un acteur de votre secteur";
  return {
    texte: cites.length > 0 ? cites.join(", ") : anonyme,
    cites,
    autres: comptes.length - cites.length,
    appui: comptes.some((c) => c.memeNaf) ? "NAF" : "SECTEUR",
  };
}

/**
 * POURQUOI « UN ACTEUR DE VOTRE SECTEUR » RESTE VIDE (recette du 04/12/2026) :
 * la rubrique ne disparaît plus en silence, elle dit quelle donnée manque.
 * `null` quand une référence a été trouvée et qu'elle peut être nommée.
 */
export function referenceManquante(faits: {
  aUnCompte: boolean;
  naf: string | null;
  secteur: string | null;
  reference: ReferenceSecteur | null;
}): string | null {
  if (!faits.aUnCompte) return "Ce contact n'est rattaché à aucun compte : rien à comparer.";
  if (!faits.naf && !faits.secteur) {
    return "Le compte appelé n'a ni code NAF ni secteur : renseignez son code NAF sur sa fiche (ou proposez-le depuis l'Annuaire des entreprises, par son SIRET).";
  }
  if (!faits.reference) {
    return faits.naf
      ? "Aucun client du CRM n'a le même code NAF ni le même secteur. Un client sans code NAF ne se compare que par son secteur saisi."
      : "Aucun client du CRM n'a le même secteur saisi, et le compte appelé n'a pas de code NAF : renseignez-le, la comparaison sera plus juste.";
  }
  if (faits.reference.cites.length === 0) {
    return "Aucun de ces clients n'est une référence citable : son nom reste masqué. Le porteur du client coche « Référence citable » sur sa vue d'ensemble.";
  }
  return null;
}

/** Une phrase proposée, et ce sur quoi elle s'appuie (l'écran le dit). */
export type PhraseAccroche = { texte: string; appui: string };

export type FaitsPhrases = {
  compte: string | null;
  /** Le prénom du consultant en mission chez CE compte, s'il est visible. */
  consultant: { prenom: string; poste: string | null } | null;
  collegue: { nom: string; poste: string | null } | null;
  signal: { texte: string; le: string } | null;
  reference: ReferenceSecteur | null;
  /** Le secteur du compte appelé, en clair, s'il est connu. */
  secteur: string | null;
  /** Client depuis… (« mars 2025 »), sur le compte ou son groupe. */
  clientDepuis: string | null;
  /** Ce qu'on s'était noté sur le contact. */
  note: string | null;
};

function extrait(texte: string): string {
  const net = texte.replace(/\s+/g, " ").trim();
  const phrase = net.split(/(?<=[.!?])\s/)[0] ?? net;
  return phrase.length > 140 ? `${phrase.slice(0, 137).trimEnd()}…` : phrase;
}

/**
 * Deux ou trois phrases, par ordre de force : la mission en cours, le
 * collègue rencontré, le signal, la référence, l'historique, la note. La
 * question générique seulement si aucune autre n'a d'appui.
 */
export function composerPhrases(modeles: ModelesAccroche, faits: FaitsPhrases, maximum = 3): PhraseAccroche[] {
  const compte = faits.compte ?? "votre société";
  const phrases: PhraseAccroche[] = [];
  if (faits.consultant) {
    phrases.push({
      texte: remplir(modeles.phraseMission, { consultant: faits.consultant.prenom, poste: faits.consultant.poste ?? "consultant", compte }),
      appui: "La mission en cours chez eux",
    });
  }
  if (faits.collegue) {
    const collegue = faits.collegue.poste ? `${faits.collegue.nom} (${faits.collegue.poste})` : faits.collegue.nom;
    phrases.push({ texte: remplir(modeles.phraseRencontre, { collegue, compte }), appui: "Un rendez-vous récent avec un collègue" });
  }
  if (faits.signal) {
    phrases.push({
      texte: remplir(modeles.phraseSignal, { signal: faits.signal.texte, date: faits.signal.le, compte }),
      appui: `Le signal du ${faits.signal.le}`,
    });
  }
  if (faits.reference) {
    phrases.push({
      texte: remplir(modeles.phraseReference, { reference: faits.reference.texte, secteur: faits.secteur ?? "votre secteur" }),
      appui: faits.reference.cites.length > 0 ? "Un client du même secteur, référence citable" : "Un client du même secteur, non nommé",
    });
  }
  if (faits.clientDepuis) {
    phrases.push({ texte: remplir(modeles.phraseHistorique, { compte, depuis: faits.clientDepuis }), appui: "L'historique du compte" });
  }
  if (faits.note?.trim()) {
    phrases.push({ texte: `À reprendre : ${extrait(faits.note)}`, appui: "Ce que vous aviez noté" });
  }
  if (phrases.length === 0) {
    return [{ texte: remplir(modeles.phraseGenerique, { compte }), appui: "Question d'ouverture générique, faute d'élément sur ce compte" }];
  }
  return phrases.slice(0, maximum);
}

/** « 62.02A » et « 6202A » sont le même code. */
export function cleNaf(code: string | null | undefined): string | null {
  const net = code?.replace(/[\s.]/g, "").toUpperCase();
  return net && /^\d{4}[A-Z]$/.test(net) ? net : null;
}

/** Le texte libre de secteur, comparable : sans accents, casse ni ponctuation. */
export function cleSecteur(secteur: string | null | undefined): string | null {
  const net = secteur
    ?.normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return net ? net : null;
}
