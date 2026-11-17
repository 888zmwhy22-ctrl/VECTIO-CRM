/**
 * =============================================================================
 *  Dédoublonnage des candidats — les clés de rapprochement
 * =============================================================================
 *  Principe 6 de la vision : le dédoublonnage est fait par l'outil, jamais par
 *  l'utilisateur. Pour cela, il faut savoir reconnaître la même personne sous
 *  des écritures différentes :
 *
 *    - « 06 12 34 56 78 », « +33 6 12 34 56 78 », « 0033612345678 » et
 *      « 612345678 » (Excel mange le zéro initial) sont le même téléphone ;
 *    - « linkedin.com/in/jean-dupont/ » et
 *      « https://www.linkedin.com/in/Jean-Dupont?trk=xyz » le même profil ;
 *    - « Élodie Martin », « MARTIN Elodie » et « Martin, Élodie » le même nom.
 *
 *  Chaque fonction ramène une écriture à une CLÉ unique, stockée à part en
 *  base et indexée : la recherche de doublons est une simple égalité, rapide
 *  quel que soit le nombre de candidats.
 *
 *  Ce fichier ne dépend de rien : il sert au service, à l'import et aux tests.
 * =============================================================================
 */

import { nomComplet, normaliser } from "@/lib/utils";

/**
 * En dessous, une suite de chiffres n'identifie personne : c'est un standard,
 * un poste interne, ou une saisie incomplète. Mieux vaut pas de clé qu'une clé
 * qui ferait se rencontrer deux inconnus.
 */
const CHIFFRES_MINIMUM = 8;

/**
 * Clé d'un numéro de téléphone, au format international (« +33612345678 »),
 * ou `null` si le numéro est vide ou trop court pour être fiable.
 *
 * Les numéros français sont ramenés à +33 sous toutes leurs formes ; un
 * numéro étranger écrit en international est gardé tel quel. Un numéro
 * étranger écrit sans indicatif ne peut pas être deviné : il garde ses
 * chiffres, ce qui suffit à le reconnaître s'il est toujours écrit pareil.
 */
export function cleTelephone(valeur: string | null | undefined): string | null {
  if (!valeur) return null;

  const international = valeur.trim().startsWith("+");
  let chiffres = valeur.replace(/\D/g, "");

  // « 0033 6… » : préfixe international à l'ancienne.
  if (!international && chiffres.startsWith("00")) {
    return cleTelephone(`+${chiffres.slice(2)}`);
  }

  if (international) {
    // « +33 (0)6 12… » : le zéro entre parenthèses est une habitude d'écriture,
    // pas un chiffre du numéro.
    if (chiffres.startsWith("330") && chiffres.length === 12) chiffres = `33${chiffres.slice(3)}`;
    return chiffres.length >= CHIFFRES_MINIMUM ? `+${chiffres}` : null;
  }

  // Numéro français national : « 06 12 34 56 78 ».
  if (chiffres.length === 10 && chiffres.startsWith("0")) return `+33${chiffres.slice(1)}`;

  // Le même, dont Excel a mangé le zéro initial : « 612345678 ».
  if (chiffres.length === 9 && /^[1-79]/.test(chiffres)) return `+33${chiffres}`;

  return chiffres.length >= CHIFFRES_MINIMUM ? chiffres : null;
}

/**
 * Clé d'une adresse email : sans espaces, sans « mailto: », en minuscules.
 * `null` si ce qui reste n'a pas la forme d'une adresse.
 *
 * LA VALEUR STOCKÉE N'EST JAMAIS RÉÉCRITE (lot 10e) : la clé sert à COMPARER.
 * Le schéma Zod écrit déjà les emails en minuscules ; la clé protège des
 * écritures venues d'ailleurs (un CV, un copier-coller « Jean.Dupont@X.FR »)
 * et la comparaison en base se fait sans tenir compte de la casse.
 */
export function cleEmail(valeur: string | null | undefined): string | null {
  if (!valeur) return null;
  const nettoye = valeur
    .trim()
    .replace(/^mailto:/i, "")
    .replace(/\s+/g, "")
    .replace(/^[<(\[]+|[>)\].,;:]+$/g, "")
    .toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nettoye) ? nettoye : null;
}

/**
 * Clé d'un profil LinkedIn : l'identifiant qui suit `/in/`, en minuscules et
 * décodé (« jean-dupont-1a2b3c »). `null` si l'adresse n'est pas celle d'un
 * profil public — une page d'entreprise ou un lien Sales Navigator
 * (`/sales/lead/…`) ne désignent pas une personne de façon stable.
 */
export function cleLinkedin(valeur: string | null | undefined): string | null {
  if (!valeur) return null;

  const trouve = /linkedin\.com\/in\/([^/?#\s]+)/i.exec(valeur);
  if (!trouve) return null;

  let identifiant = trouve[1];
  try {
    // « %C3%A9lodie » et « élodie » sont le même profil.
    identifiant = decodeURIComponent(identifiant);
  } catch {
    // Encodage cassé : on garde la forme brute plutôt que de perdre la clé.
  }

  identifiant = identifiant.trim().toLowerCase();
  return identifiant === "" ? null : identifiant;
}

/**
 * Clé d'un nom complet : les mots du prénom et du nom, sans accents ni
 * majuscules, triés. L'ordre est neutralisé exprès : les fichiers mélangent
 * « Prénom Nom » et « NOM Prénom », et une virgule ou un trait d'union ne
 * doivent pas faire deux personnes de « Jean-Pierre » et « Jean Pierre ».
 *
 * Contrairement aux deux autres, cette clé n'est PAS unique : deux homonymes
 * existent. Elle ne fait qu'avertir, jamais bloquer ni fusionner.
 */
export function cleNom(prenom: string | null | undefined, nom: string | null | undefined): string {
  return normaliser(`${prenom ?? ""} ${nom ?? ""}`.replace(/[-'’,.]/g, " "))
    .split(" ")
    .filter(Boolean)
    .sort()
    .join(" ");
}

/** Les trois clés d'un candidat, prêtes à être écrites avec sa fiche. */
export function clesDeDedoublonnage(candidat: {
  prenom: string;
  nom: string;
  telephone?: string | null;
  linkedinUrl?: string | null;
}) {
  return {
    cleTelephone: cleTelephone(candidat.telephone),
    cleLinkedin: cleLinkedin(candidat.linkedinUrl),
    cleNom: cleNom(candidat.prenom, candidat.nom),
  };
}

// -----------------------------------------------------------------------------
//  Ce qu'on dit d'une fiche qui ressemble
// -----------------------------------------------------------------------------

/** Ce par quoi deux fiches se ressemblent. */
export type MotifRapprochement = "EMAIL" | "TELEPHONE" | "LINKEDIN" | "NOM";

export const LIBELLES_MOTIFS: Record<MotifRapprochement, string> = {
  EMAIL: "même email",
  TELEPHONE: "même téléphone",
  LINKEDIN: "même profil LinkedIn",
  NOM: "même prénom et nom",
};

/**
 * Seul le nom peut se partager entre deux personnes. Les autres clés désignent
 * une personne et une seule : les retrouver sur une autre fiche, c'est un
 * doublon, et la saisie est refusée.
 */
export function motifBloquant(motif: MotifRapprochement): boolean {
  return motif !== "NOM";
}

/**
 * Une fiche existante qui ressemble à celle qu'on saisit, et que l'on a le
 * droit de voir : le vivier disponible, ou une personne de son périmètre.
 */
export type CorrespondanceVisible = {
  visible: true;
  id: string;
  prenom: string;
  nom: string;
  motifs: MotifRapprochement[];
  /** Vrai si la ressemblance porte sur une clé qui n'appartient qu'à une personne. */
  bloquant: boolean;
  archive: boolean;
  optOut: boolean;
  /** Dernier échange réel avec la personne, et qui l'a eu. */
  dernierEchange: { le: Date; par: string | null } | null;
  /**
   * Date du dernier contact portée par la fiche. Elle peut exister sans
   * échange consigné : un candidat repris d'un fichier de suivi arrive avec
   * la date du fichier, sans l'appel qui va avec.
   */
  dernierContactLe: Date | null;
  creeLe: Date;
  responsable: string | null;
};

/**
 * Une fiche qui ressemble, mais que l'on NE VOIT PAS — une personne en
 * mission hors de son périmètre (audit du 16/11/2026, point I3).
 *
 * LE DÉDOUBLONNAGE RESTE GLOBAL (règle 17) : sans lui, on recréerait la
 * fiche et on rappellerait la personne. Mais il ne dit que ce que dit le
 * vivier : « elle existe, suivie par X ». Ni nom, ni identifiant, ni dates,
 * ni échanges — taper un email suffisait, avant, pour savoir qui était cette
 * personne, quand on l'avait appelée et par qui.
 */
export type CorrespondanceMasquee = {
  visible: false;
  motifs: MotifRapprochement[];
  bloquant: boolean;
  responsable: string | null;
};

export type CorrespondanceCandidat = CorrespondanceVisible | CorrespondanceMasquee;

function date(valeur: Date): string {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "short" }).format(valeur);
}

/**
 * La phrase que lit l'utilisateur : « déjà contacté le 12/09/2026 par Camille
 * Moreau », ou, à défaut d'échange, depuis quand la fiche existe. C'est elle
 * qui évite qu'un candidat soit appelé deux fois par deux personnes du groupe.
 */
export function phraseDernierContact(correspondance: CorrespondanceVisible): string {
  const { dernierEchange, dernierContactLe, creeLe, responsable } = correspondance;

  if (dernierEchange) {
    return dernierEchange.par
      ? `déjà contacté le ${date(dernierEchange.le)} par ${dernierEchange.par}`
      : `déjà contacté le ${date(dernierEchange.le)}`;
  }

  // « Jamais contacté » serait faux : la date vient d'un import, sans échange.
  if (dernierContactLe) {
    return responsable
      ? `déjà contacté le ${date(dernierContactLe)}, suivi par ${responsable}`
      : `déjà contacté le ${date(dernierContactLe)}`;
  }

  return responsable
    ? `fiche créée le ${date(creeLe)}, suivie par ${responsable}, jamais contacté`
    : `fiche créée le ${date(creeLe)}, jamais contacté`;
}

/** Ce qu'on dit d'une fiche qu'on ne voit pas : qu'elle existe, et à qui s'adresser. */
export function phraseFicheMasquee(correspondance: CorrespondanceMasquee): string {
  return correspondance.responsable
    ? `en mission hors de votre périmètre, suivie par ${correspondance.responsable} : adressez-vous à cette personne`
    : "en mission hors de votre périmètre : adressez-vous à la direction";
}

/**
 * Le refus d'enregistrer un doublon, écrit une fois pour la fiche candidat et
 * le sourcing. Il nomme la personne et son dernier contact quand on la voit,
 * seulement qui la suit sinon.
 */
export function messageDoublon(correspondance: CorrespondanceCandidat): string {
  const motifs = correspondance.motifs
    .filter(motifBloquant)
    .map((motif) => LIBELLES_MOTIFS[motif])
    .join(", ");
  if (!correspondance.visible) {
    return `Ce candidat existe déjà (${motifs}), ${phraseFicheMasquee(correspondance)}.`;
  }
  const archive = correspondance.archive
    ? " Sa fiche est archivée : restaurez-la plutôt que d'en créer une autre."
    : "";
  return `Ce candidat existe déjà : ${nomComplet(correspondance.prenom, correspondance.nom)} (${motifs}), ${phraseDernierContact(
    correspondance,
  )}.${archive}`;
}

/** Sous le champ en double : qui le porte déjà, ou seulement qui suit cette fiche. */
export function messageChampEnDouble(correspondance: CorrespondanceCandidat): string {
  if (correspondance.visible) return `Déjà utilisé par ${nomComplet(correspondance.prenom, correspondance.nom)}.`;
  return correspondance.responsable
    ? `Déjà utilisé par une fiche suivie par ${correspondance.responsable}.`
    : "Déjà utilisé par une autre fiche.";
}
