/**
 * =============================================================================
 *  Rapprochement — proposer, sans jamais décider (calculs purs)
 * =============================================================================
 *  Comme `missions.ts` et `valeurs.ts` : aucune requête, aucune dépendance à
 *  Next.js. On donne à ces fonctions ce qu'un outil extérieur a écrit et ce que
 *  le CRM connaît, elles rendent des PROPOSITIONS classées.
 *
 *  ELLES NE RAPPROCHENT RIEN. C'est le même partage qu'entre `ia/extraction.ts`
 *  et les services du lot 6 : l'outil propose, une personne confirme (règle
 *  24). Un rapprochement faux est pire qu'un rapprochement manquant — il
 *  déplace du chiffre d'affaires d'un client vers un autre, et personne ne le
 *  remarque avant la fin du trimestre. Aucun seuil de confiance n'écrit donc
 *  quoi que ce soit tout seul.
 *
 *  LES CLÉS NE VALENT PAS TOUTES AUTANT, et c'est l'essentiel de ce fichier.
 *  Le SIREN identifie une société ; un nom commercial, non — « Méridien
 *  Tech » et « Méridien Technologies » peuvent être deux sociétés d'un même
 *  groupe, facturées séparément. Les propositions portent donc leur MOTIF, et
 *  l'écran le montre : on ne confirme pas de la même façon « même SIREN » et
 *  « nom approchant ».
 * =============================================================================
 */

import { normaliser } from "@/lib/utils";
import { lireSiren, sirenDuNumeroTva } from "@/lib/finance/valeurs";

/**
 * Pourquoi cette proposition est faite, du plus sûr au moins sûr. L'ordre de
 * cette liste EST l'ordre de confiance : il sert à classer.
 */
export const MOTIFS_PROPOSITION = [
  "SIREN",
  "NUMERO_TVA",
  "EMAIL",
  "NOM_EXACT",
  "NOM_APPROCHANT",
  "SEULE_MISSION",
  "CONSULTANT_NOMME",
] as const;

export type MotifProposition = (typeof MOTIFS_PROPOSITION)[number];

/** Ce que l'écran écrit en face d'une proposition. */
export const LIBELLES_MOTIF: Record<MotifProposition, string> = {
  SIREN: "Même SIREN",
  NUMERO_TVA: "Même numéro de TVA",
  EMAIL: "Même adresse email",
  NOM_EXACT: "Nom identique",
  NOM_APPROCHANT: "Nom approchant",
  SEULE_MISSION: "Seule mission du client sur la période",
  CONSULTANT_NOMME: "Consultant nommé sur la ligne",
};

export type Proposition<T> = {
  cible: T;
  motif: MotifProposition;
};

/** Classe les propositions par sûreté décroissante, et retire les doublons. */
function classer<T extends { id: string }>(
  propositions: Proposition<T>[],
): Proposition<T>[] {
  const meilleures = new Map<string, Proposition<T>>();

  for (const proposition of propositions) {
    const connue = meilleures.get(proposition.cible.id);
    if (
      !connue ||
      MOTIFS_PROPOSITION.indexOf(proposition.motif) < MOTIFS_PROPOSITION.indexOf(connue.motif)
    ) {
      meilleures.set(proposition.cible.id, proposition);
    }
  }

  return [...meilleures.values()].sort(
    (a, b) => MOTIFS_PROPOSITION.indexOf(a.motif) - MOTIFS_PROPOSITION.indexOf(b.motif),
  );
}

// -----------------------------------------------------------------------------
//  Un salarié de l'outil de paie ↔ un consultant du CRM
// -----------------------------------------------------------------------------

export type ConsultantConnu = {
  id: string;
  prenom: string;
  nom: string;
  email: string | null;
};

/**
 * À qui ce nom de salarié peut-il correspondre ?
 *
 * ON NE DISPOSE QUE DU NOM, et c'est une limite de l'outil de paie : son
 * export ne porte pas l'email du salarié. On accepte donc « Nathan Perrin »
 * comme « Perrin Nathan » — l'ordre varie d'un export à l'autre —, et rien
 * de plus approximatif : deux homonymes doivent rester deux propositions,
 * pas un choix fait à notre place.
 */
export function proposerConsultant(
  nomExterne: string | null,
  consultants: readonly ConsultantConnu[],
): Proposition<ConsultantConnu>[] {
  if (!nomExterne) return [];
  const cherche = normaliser(nomExterne);
  if (cherche === "") return [];

  const propositions: Proposition<ConsultantConnu>[] = [];

  for (const consultant of consultants) {
    const direct = normaliser(`${consultant.prenom} ${consultant.nom}`);
    const inverse = normaliser(`${consultant.nom} ${consultant.prenom}`);

    if (cherche === direct || cherche === inverse) {
      propositions.push({ cible: consultant, motif: "NOM_EXACT" });
      continue;
    }

    // Le nom de famille seul, quand il est assez distinctif pour ne pas
    // ramener la moitié du fichier. « Li » ou « Roy » ne proposent rien : une
    // proposition qu'on doit vérifier à chaque fois ne fait pas gagner de
    // temps, elle en fait perdre.
    const nomSeul = normaliser(consultant.nom);
    if (nomSeul.length >= 4 && cherche.includes(nomSeul)) {
      propositions.push({ cible: consultant, motif: "NOM_APPROCHANT" });
    }
  }

  return classer(propositions);
}

// -----------------------------------------------------------------------------
//  Un client de l'outil de facturation ↔ un compte du CRM
// -----------------------------------------------------------------------------

export type CompteConnu = {
  id: string;
  nom: string;
  siren: string | null;
};

/**
 * Formes juridiques qu'un outil de facturation colle au nom, et que le CRM
 * n'écrit jamais.
 *
 * POURQUOI LES RETIRER : Qonto facture au nom LÉGAL — « MERIDIEN TECH SAS » —
 * là où le CRM porte le nom commercial, « Méridien Tech ». Sans ce nettoyage,
 * aucune des deux ne contient l'autre et l'écran ne propose RIEN, alors que
 * c'est le cas le plus courant de tous. Le défaut s'est vu à l'écran avant de
 * se voir dans un test.
 *
 * Elles ne sont retirées qu'en FIN de nom, et seulement si quelque chose reste
 * : « SA » au début de « SA Nord Industries » est un début de nom, et « SAS »
 * seul ne doit pas devenir une chaîne vide qui correspondrait à tout.
 */
const FORMES_JURIDIQUES = [
  "sasu",
  "sas",
  "sarl",
  "eurl",
  "snc",
  "sci",
  "scop",
  "sa",
  "se",
  "gie",
  "eirl",
  "sem",
];

/** Le nom, sans sa forme juridique finale ni sa ponctuation. */
export function nomCommercial(nom: string): string {
  // Les POINTS disparaissent sans laisser d'espace, les autres signes en
  // laissent un : « S.A.S. » doit devenir « sas » pour être reconnu, alors que
  // « Machin (Europe) » doit rester deux mots.
  let nettoye = normaliser(nom)
    .replace(/\./g, "")
    .replace(/[,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Une seule passe : « Machin SARL SAS » n'existe pas, et deux passes
  // risqueraient de manger un vrai mot.
  for (const forme of FORMES_JURIDIQUES) {
    if (nettoye.endsWith(` ${forme}`)) {
      nettoye = nettoye.slice(0, -(forme.length + 1)).trim();
      break;
    }
  }

  return nettoye;
}

/** Ce qu'une facture dit de son client. */
export type IdentiteTiers = {
  nom: string | null;
  numeroTva: string | null;
  identifiantFiscal: string | null;
  email: string | null;
};

export type ContactConnu = { compteId: string | null; email: string | null };

/**
 * À quel compte du CRM ce client peut-il correspondre ?
 *
 * LE SIREN D'ABORD, ET DE LOIN. Il identifie une personne morale ; le nom
 * commercial, non. « Méridien Tech » et « Méridien Technologies » peuvent être
 * la filiale et la maison-mère, facturées séparément — les confondre
 * attribuerait le chiffre d'affaires de l'une à l'autre, et l'erreur
 * survivrait à tous les tableaux de bord.
 *
 * Il arrive par deux chemins : le champ SIREN de l'outil, ou les neuf derniers
 * chiffres d'un numéro de TVA FRANÇAIS (`sirenDuNumeroTva`, qui refuse les
 * numéros étrangers). Les deux donnent la même certitude ; on garde le motif
 * distinct parce qu'un numéro de TVA mal saisi chez le fournisseur se corrige
 * ailleurs qu'un SIREN mal saisi.
 */
export function proposerCompte(
  tiers: IdentiteTiers,
  comptes: readonly CompteConnu[],
  /** Les contacts connus, pour reconnaître une adresse de facturation. */
  contacts: readonly ContactConnu[] = [],
): Proposition<CompteConnu>[] {
  const propositions: Proposition<CompteConnu>[] = [];

  const sirenDeclare = lireSiren(tiers.identifiantFiscal);
  const sirenDeLaTva = sirenDuNumeroTva(tiers.numeroTva);
  // Les deux côtés passent par `nomCommercial` : l'outil écrit le nom légal,
  // le CRM le nom commercial, et c'est la comparaison la plus fréquente.
  const cherche = tiers.nom ? nomCommercial(tiers.nom) : "";
  const email = tiers.email ? normaliser(tiers.email) : "";

  const comptesDeLEmail = new Set(
    email === ""
      ? []
      : contacts
          .filter((contact) => contact.email && normaliser(contact.email) === email)
          .map((contact) => contact.compteId)
          .filter((compteId): compteId is string => compteId !== null),
  );

  for (const compte of comptes) {
    if (compte.siren && sirenDeclare && compte.siren === sirenDeclare) {
      propositions.push({ cible: compte, motif: "SIREN" });
      continue;
    }

    if (compte.siren && sirenDeLaTva && compte.siren === sirenDeLaTva) {
      propositions.push({ cible: compte, motif: "NUMERO_TVA" });
      continue;
    }

    if (comptesDeLEmail.has(compte.id)) {
      propositions.push({ cible: compte, motif: "EMAIL" });
      continue;
    }

    if (cherche === "") continue;
    const nomDuCompte = nomCommercial(compte.nom);

    if (cherche === nomDuCompte) {
      propositions.push({ cible: compte, motif: "NOM_EXACT" });
      continue;
    }

    // L'un contient l'autre : « Méridien » contre « Méridien Tech ». Le seuil
    // de longueur évite qu'un nom de trois lettres ramène tout le portefeuille.
    const assezLong = Math.min(cherche.length, nomDuCompte.length) >= 5;
    if (assezLong && (cherche.includes(nomDuCompte) || nomDuCompte.includes(cherche))) {
      propositions.push({ cible: compte, motif: "NOM_APPROCHANT" });
    }
  }

  return classer(propositions);
}

// -----------------------------------------------------------------------------
//  Une facture ou une ligne ↔ une mission
// -----------------------------------------------------------------------------

export type MissionConnue = {
  id: string;
  compteId: string;
  /** Pour reconnaître le consultant nommé sur une ligne de facture. */
  consultant: { prenom: string; nom: string };
  debut: Date;
  /** `null` pour une mission sans fin connue : elle couvre tout ce qui suit. */
  fin: Date | null;
};

/**
 * Quelle mission cette facture règle-t-elle ?
 *
 * AUCUNE RÉFÉRENCE N'EST ANALYSÉE, et il faut le dire parce qu'on s'attendrait
 * au contraire : le bon de commande d'une facture porte la référence du
 * CLIENT, pas la nôtre. Chercher « MIS-0042 » dedans ne trouverait rien, et
 * une correspondance de hasard serait la pire des deux issues. La référence
 * sert à MÉMORISER un rapprochement une fois qu'il est fait, pas à le
 * proposer.
 *
 * La proposition vient donc de ce que le CRM sait déjà : les missions de ce
 * client qui couvraient la période facturée. S'il n'y en a qu'une, c'est
 * elle. S'il y en a plusieurs, on cherche un nom de consultant dans
 * l'intitulé de la ligne — « Prestation Data Engineer — Nathan Perrin » —, et
 * à défaut on ne propose rien : plusieurs missions actives chez un même
 * client, c'est exactement le cas où se tromper coûte cher.
 */
export function proposerMission(
  facture: {
    compteId: string | null;
    /** Période facturée, à défaut la date d'émission. */
    du: Date | null;
    au: Date | null;
    emiseLe: Date;
    /** Intitulé et description de la ligne, concaténés par l'appelant. */
    intitule: string | null;
  },
  missions: readonly MissionConnue[],
): Proposition<MissionConnue>[] {
  // Sans compte rapproché, il n'y a pas de mission candidate : c'est le
  // rapprochement du client qui doit être fait d'abord, et l'écran le dit.
  if (!facture.compteId) return [];

  const du = facture.du ?? facture.emiseLe;
  const au = facture.au ?? facture.emiseLe;

  const candidates = missions.filter(
    (mission) =>
      mission.compteId === facture.compteId &&
      // Chevauchement de périodes, bornes incluses : une mission qui a couvert
      // ne serait-ce qu'un jour de la période facturée reste candidate.
      mission.debut <= au &&
      (mission.fin === null || mission.fin >= du),
  );

  if (candidates.length === 0) return [];
  if (candidates.length === 1) {
    return [{ cible: candidates[0], motif: "SEULE_MISSION" }];
  }

  const intitule = facture.intitule ? normaliser(facture.intitule) : "";
  if (intitule === "") return [];

  const nommees = candidates.filter((mission) => {
    // Le NOM DE FAMILLE, et assez distinctif pour que le trouver veuille dire
    // quelque chose. Le prénom seul ne suffirait jamais : deux consultants
    // peuvent s'appeler Nathan, et proposer la mission du mauvais serait
    // exactement l'erreur qu'on cherche à éviter.
    const nom = normaliser(mission.consultant.nom);
    return nom.length >= 4 && intitule.includes(nom);
  });

  return classer(nommees.map((mission) => ({ cible: mission, motif: "CONSULTANT_NOMME" })));
}
