/**
 * =============================================================================
 *  Service — la liste d'opposition qui survit à l'effacement (lot I6, règle 4)
 * =============================================================================
 *  Deux usages :
 *    - LIRE la liste, pour qu'un import ou une création ne fasse pas renaître
 *      une personne opposée dont la fiche a été anonymisée
 *      (`chargerListeOpposition`) ;
 *    - y ÉCRIRE, à l'anonymisation d'un contact opposé (`preparerEmpreintes`,
 *      appelée par le seul `rgpd-contacts.ts`) — toutes ses coordonnées
 *      connues, profil LinkedIn compris.
 *  Et depuis le lot « Pré-remplissage », AVERTIR qu'un candidat s'est opposé
 *  au démarchage commercial (`oppositionCommercialeDe`), sans rien refuser.
 *  Rien ne s'y supprime.
 *
 *  UNE CLÉ ABSENTE OU CHANGÉE NE REND JAMAIS LA LISTE MUETTE : tant que la
 *  table est vide, il n'y a rien à vérifier et tout passe ; dès qu'elle
 *  contient une empreinte, une clé absente ou différente de celle qui l'a
 *  calculée fait REFUSER — un import refusé se voit, une personne opposée
 *  rappelée ne se voit qu'à sa plainte.
 * =============================================================================
 */

import { db } from "@/lib/db";
import {
  cleEmpreintes,
  empreintesDe,
  identifiantDeCle,
  valeursNormalisees,
  type CoordonneesPourOpposition,
} from "@/lib/empreintes-opposition";
import {
  echec,
  echecDroit,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission } from "@/lib/services/droits";
import type { NatureEmpreinte } from "@/lib/referentiels";
import { cleEmail, cleLinkedin } from "@/lib/dedoublonnage";
import { contientTexte } from "@/lib/utils";

const VOIR_EXPLOITATION = "Voir docs/EXPLOITATION.md, « Clé des empreintes d'opposition ».";

/** Le refus quand la liste existe mais que la clé n'est pas configurée. */
export const MESSAGE_CLE_ABSENTE =
  `La liste d'opposition ne peut pas être vérifiée : la clé CLE_EMPREINTES_OPPOSITION n'est pas configurée. Rien n'a été fait. ${VOIR_EXPLOITATION}`;

/** Le refus quand la clé configurée n'est pas celle qui a calculé la liste. */
export const MESSAGE_CLE_CHANGEE =
  `La clé CLE_EMPREINTES_OPPOSITION a changé : la liste d'opposition ne reconnaîtrait plus personne. Rien n'a été fait ; remettez la clé d'origine. ${VOIR_EXPLOITATION}`;

/**
 * La clé utilisable, après avoir vérifié qu'elle est bien celle de la liste.
 * `null` quand la liste est vide et qu'on ne fait que la LIRE : il n'y a rien
 * à vérifier, et un environnement dont la clé n'est pas encore posée ne doit
 * pas voir ses imports bloqués pour une liste qui n'existe pas.
 */
async function cleCoherente(
  usage: "lire" | "ecrire",
): Promise<ResultatService<{ cle: Buffer; cleId: string } | null>> {
  const existantes = await db.oppositionDemarchage.count();
  if (existantes === 0 && usage === "lire") return reussite(null);

  let cle: Buffer | null;
  try {
    cle = cleEmpreintes();
  } catch (erreur) {
    return echec(`${erreur instanceof Error ? erreur.message : MESSAGE_CLE_ABSENTE} ${VOIR_EXPLOITATION}`);
  }
  if (!cle) return echec(MESSAGE_CLE_ABSENTE);

  const cleId = identifiantDeCle(cle);
  if (existantes > 0) {
    const autreCle = await db.oppositionDemarchage.count({ where: { cleId: { not: cleId } } });
    if (autreCle > 0) return echec(MESSAGE_CLE_CHANGEE);
  }
  return reussite({ cle, cleId });
}

export type ListeOpposition = {
  /** Vrai si l'une de ces coordonnées appartient à une personne opposée effacée. */
  estOpposee: (coordonnees: CoordonneesPourOpposition) => boolean;
  /** Les natures reconnues : un nom seul peut être celui d'un homonyme. */
  correspondances: (coordonnees: CoordonneesPourOpposition) => NatureEmpreinte[];
};

/**
 * La liste, chargée UNE fois (un import la consulte à chaque ligne). Refuse
 * si elle existe et que la clé manque ou a changé.
 */
export async function chargerListeOpposition(): Promise<ResultatService<ListeOpposition>> {
  const etat = await cleCoherente("lire");
  if (!etat.succes) return etat;
  if (!etat.donnees) return reussite({ estOpposee: () => false, correspondances: () => [] });

  const { cle } = etat.donnees;
  const connues = new Set(
    (await db.oppositionDemarchage.findMany({ select: { empreinte: true } })).map((ligne) => ligne.empreinte),
  );
  return reussite({
    estOpposee: (coordonnees) => empreintesDe(cle, coordonnees).some((e) => connues.has(e.empreinte)),
    correspondances: (coordonnees) => [
      ...new Set(empreintesDe(cle, coordonnees).filter((e) => connues.has(e.empreinte)).map((e) => e.nature)),
    ],
  });
}

/** Le refus d'une création ou d'un import pour une personne de la liste. */
export const MESSAGE_PERSONNE_OPPOSEE =
  "Cette personne s'est opposée au démarchage et sa fiche a été effacée : elle ne peut pas être recréée (même adresse, même numéro, même profil LinkedIn, ou même nom dans la même entreprise).";

/**
 * Une personne de CE NOM, dans CETTE entreprise, a été effacée et s'était
 * opposée — mais rien d'autre ne correspond : ce peut être un homonyme.
 */
export const MESSAGE_HOMONYME_POSSIBLE =
  "Une personne de ce nom, dans cette entreprise, s'est opposée au démarchage et sa fiche a été effacée. S'il s'agit d'un homonyme, un administrateur RGPD peut créer la fiche en indiquant pourquoi (motif journalisé).";

/** Longueur minimale d'un motif d'homonymie : une phrase, pas « ok ». */
export const MOTIF_HOMONYME_MIN = 10;

/**
 * Vérifie une création de contact contre la liste. Refuse si une adresse, un
 * numéro ou un profil correspond — c'est la même personne, sans recours. Si
 * SEUL le nom dans l'entreprise correspond, un administrateur RGPD peut
 * passer outre avec un motif (décision de Louis du 26/11/2026) : le résultat
 * dit alors quel motif journaliser avec la fiche.
 */
export async function verifierOpposition(
  coordonnees: CoordonneesPourOpposition,
  contexte: Contexte,
  homonymeMotif?: string | null,
): Promise<{ refus: EchecService } | { homonymeAccepte: string | null }> {
  const liste = await chargerListeOpposition();
  if (!liste.succes) return { refus: liste };

  const natures = liste.donnees.correspondances(coordonnees);
  if (natures.length === 0) return { homonymeAccepte: null };
  if (natures.some((nature) => nature !== "NOM_COMPTE")) return { refus: echec(MESSAGE_PERSONNE_OPPOSEE) };

  const motif = homonymeMotif?.trim() ?? "";
  const administrateur = aLaPermission(contexte, "GERER_RGPD");
  if (!motif) {
    return {
      refus: echec(
        MESSAGE_HOMONYME_POSSIBLE,
        administrateur ? { homonymeMotif: ["S'il s'agit d'un homonyme, dites ce qui le distingue."] } : undefined,
      ),
    };
  }
  if (!administrateur) {
    return { refus: echecDroit("Seul un administrateur RGPD peut créer la fiche d'un homonyme.") };
  }
  if (motif.length < MOTIF_HOMONYME_MIN) {
    return {
      refus: echec(MESSAGE_HOMONYME_POSSIBLE, {
        homonymeMotif: ["Expliquez en une phrase ce qui distingue cette personne."],
      }),
    };
  }
  return { homonymeAccepte: motif };
}

export type EmpreintesAPoser = {
  cleId: string;
  lignes: { nature: NatureEmpreinte; empreinte: string }[];
};

/**
 * Les empreintes à poser pour une personne, calculées SANS RIEN ÉCRIRE : on
 * refuse avant d'effacer quoi que ce soit si la clé fait défaut.
 */
export async function preparerEmpreintes(
  coordonnees: CoordonneesPourOpposition,
): Promise<ResultatService<EmpreintesAPoser>> {
  // Aucune coordonnée, rien à retenir : la clé n'a pas à être là.
  if (valeursNormalisees(coordonnees).length === 0) return reussite({ cleId: "", lignes: [] });

  const etat = await cleCoherente("ecrire");
  if (!etat.succes) return etat;
  if (!etat.donnees) return echec(MESSAGE_CLE_ABSENTE);
  return reussite({ cleId: etat.donnees.cleId, lignes: empreintesDe(etat.donnees.cle, coordonnees) });
}

/**
 * UN CANDIDAT N'EST PAS REFUSÉ, IL EST SIGNALÉ (décision de Louis du
 * 02/12/2026) : une opposition au démarchage vise la prospection
 * commerciale, pas une candidature. Le refus reste réservé aux contacts.
 *
 * On regarde les deux endroits où vit une opposition : les EMPREINTES d'un
 * contact opposé puis effacé (le nom seul n'y compte pas — sans entreprise,
 * il ne désigne personne), et les contacts ENCORE EN BASE qui se sont
 * opposés, par leur email ou leur profil LinkedIn. Toute la base, périmètre
 * non compris (règle 17) : savoir qu'on ne doit pas démarcher n'est pas une
 * information commerciale.
 *
 * « INCONNU » quand la liste existe mais ne se lit pas (clé absente ou
 * changée) : on ne bloque rien, mais on ne prétend pas avoir vérifié.
 */
export async function oppositionCommercialeDe(
  coordonnees: Pick<CoordonneesPourOpposition, "email" | "telephone" | "linkedinUrl">,
): Promise<"OUI" | "NON" | "INCONNU"> {
  const email = cleEmail(coordonnees.email);
  const profil = cleLinkedin(coordonnees.linkedinUrl);

  if (email || profil) {
    const opposes = await db.contact.findMany({
      where: {
        optOut: true,
        OR: [
          ...(email ? [{ email }, { emailPerso: email }] : []),
          ...(profil ? [{ linkedinUrl: contientTexte(profil) }] : []),
        ],
      },
      select: { email: true, emailPerso: true, linkedinUrl: true },
    });
    const meme = opposes.some(
      (contact) =>
        (email && (contact.email === email || contact.emailPerso === email)) ||
        (profil && cleLinkedin(contact.linkedinUrl) === profil),
    );
    if (meme) return "OUI";
  }

  const liste = await chargerListeOpposition();
  if (!liste.succes) return "INCONNU";
  const natures = liste.donnees.correspondances({
    email: coordonnees.email,
    telephone: coordonnees.telephone,
    linkedinUrl: coordonnees.linkedinUrl,
  });
  return natures.length > 0 ? "OUI" : "NON";
}

/** Ce que l'écran affiche d'un candidat opposé : un avertissement, jamais un refus. */
export const AVERTISSEMENT_OPPOSITION_CANDIDAT =
  "Cette personne s'est opposée au démarchage commercial. Cela n'empêche pas sa candidature : ne la sollicitez pas pour de la prospection.";
