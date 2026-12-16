/**
 * =============================================================================
 *  Flunter — ce que le CRM y écrit (décisions de Louis du 08/12/2026)
 * =============================================================================
 *  QUATRE GESTES, ET PAS UN DE PLUS (le quatrième depuis le 10/12/2026 :
 *  remplir les champs « Contexte CRM » d'un contact envoyé, `preferences.ts`) : créer un contact (pour pouvoir l'appeler),
 *  créer une campagne et y ajouter ou retirer des contacts (une liste de
 *  prospection devient une liste d'appel), et poser « ne pas appeler » sur un
 *  contact opposé au démarchage (règle 4). Aucun appel, aucune issue, aucune
 *  note n'est écrit chez Flunter : c'est là-bas qu'on appelle, ici qu'on
 *  consigne.
 *
 *  Les formes viennent de la spécification publique
 *  (`api.flunter.com/v1/doc.json`, relue le 08/12/2026) :
 *    · `POST /v1/contacts` → `{ data: ContactItem }` ; le téléphone (E.164) est
 *      obligatoire, et un contact au même numéro est MIS À JOUR, pas doublé ;
 *    · `PUT /v1/contacts/{uuid}` accepte `doNotCall` (la création, non) ;
 *    · `POST /v1/campaigns` → `{ data: { campaign: { uuid }, importSummary } }` ;
 *    · `POST` et `DELETE /v1/campaigns/{uuid}/contacts/{contactUuid}`, sans corps.
 *  Limites : dix requêtes par seconde, 2 500 par heure et par clé. Chaque
 *  écriture est donc espacée (`PAUSE_ENTRE_ECRITURES`), et un envoi est plafonné.
 *
 *  ⚠️ ÉCRIT SANS CLÉ RÉELLE : les formes sont celles de la spécification, et
 *  les tests rejouent des réponses écrites d'après elle. La première vraie
 *  clé se vérifie en recette, sur une petite liste (`docs/EXPLOITATION.md`).
 * =============================================================================
 */

import { ADRESSE_FLUNTER, lireContactFlunter, type EchecFlunter, type LecteurFlunter } from "@/lib/flunter/appels";

/** 10 requêtes par seconde au plus : une toutes les 120 ms laisse de la marge. */
export const PAUSE_ENTRE_ECRITURES = 120;

type Brut = Record<string, unknown>;
const objet = (v: unknown): Brut | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Brut) : null);
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

export type Ecrit<T> = { succes: true; donnees: T } | EchecFlunter;

/** Une panne qui arrête tout l'envoi (clé refusée, limite atteinte, Flunter muet). */
export const estBloquant = (echec: EchecFlunter) => echec.statut === null || echec.statut === 401 || echec.statut === 403 || echec.statut === 429 || (echec.statut ?? 0) >= 500;

async function ecrire(
  lire: LecteurFlunter,
  cle: string,
  method: "POST" | "PUT" | "DELETE",
  chemin: string,
  corps?: Brut,
): Promise<Ecrit<Brut | null>> {
  let reponse: Awaited<ReturnType<LecteurFlunter>>;
  try {
    reponse = await lire(`${ADRESSE_FLUNTER}${chemin}`, {
      method,
      headers: { "x-api-key": cle, Accept: "application/json", ...(corps ? { "Content-Type": "application/json" } : {}) },
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
  } catch {
    return { succes: false, statut: null, message: "Flunter ne répond pas : réessayez plus tard, rien n'est perdu." };
  }
  if (reponse.status === 401) return { succes: false, statut: 401, message: "Flunter refuse la clé d'API (expirée ou révoquée : à renouveler au coffre)." };
  if (reponse.status === 403) return { succes: false, statut: 403, message: "La clé d'API Flunter n'a pas le droit d'écrire (contacts, campagnes)." };
  if (reponse.status === 429) return { succes: false, statut: 429, message: "Flunter limite les appels : renvoyez dans quelques minutes, ce qui est parti est gardé." };
  if (reponse.status === 422) return { succes: false, statut: 422, message: "Flunter refuse ce contact (numéro non appelable ?)." };
  if (reponse.status === 404) return { succes: false, statut: 404, message: "Flunter ne connaît plus cet élément." };
  if (!reponse.ok) return { succes: false, statut: reponse.status, message: `Flunter a répondu ${reponse.status}.` };
  if (reponse.status === 204) return { succes: true, donnees: null };
  try {
    return { succes: true, donnees: objet(await reponse.json()) };
  } catch {
    // Un ajout ou un retrait peut répondre sans corps : il a réussi quand même.
    return { succes: true, donnees: null };
  }
}

export type ContactAEnvoyer = {
  prenom: string;
  nom: string;
  /** Au format E.164 (« +33612345678 »), déjà vérifié. */
  telephone: string;
  email: string | null;
  societe: string | null;
  poste: string | null;
  /** Les champs personnalisés du CRM (`CHAMPS_CRM`), déjà composés. */
  champs?: Record<string, string>;
};

/** Crée (ou retrouve, par son numéro) le contact chez Flunter ; rend son identifiant. */
export async function creerContactFlunter(lire: LecteurFlunter, cle: string, contact: ContactAEnvoyer): Promise<Ecrit<string>> {
  const corps: Brut = { firstName: contact.prenom, lastName: contact.nom, phone: contact.telephone };
  if (contact.email) corps.email = contact.email;
  if (contact.societe) corps.company = contact.societe;
  if (contact.poste) corps.jobTitle = contact.poste;
  if (contact.champs && Object.keys(contact.champs).length > 0) corps.customFields = contact.champs;
  const ecrit = await ecrire(lire, cle, "POST", "/contacts", corps);
  if (!ecrit.succes) return ecrit;
  const uuid = texte(objet(ecrit.donnees?.data)?.uuid);
  return uuid ? { succes: true, donnees: uuid } : { succes: false, statut: null, message: "Réponse de Flunter illisible (contact sans identifiant)." };
}

/** Crée une campagne vide, au nom de l'appelant ; rend son identifiant. */
export async function creerCampagneFlunter(lire: LecteurFlunter, cle: string, nom: string, appelantUuid: string): Promise<Ecrit<string>> {
  const ecrit = await ecrire(lire, cle, "POST", "/campaigns", { name: nom, owner: { uuid: appelantUuid } });
  if (!ecrit.succes) return ecrit;
  const uuid = texte(objet(objet(ecrit.donnees?.data)?.campaign)?.uuid);
  return uuid ? { succes: true, donnees: uuid } : { succes: false, statut: null, message: "Réponse de Flunter illisible (campagne sans identifiant)." };
}

/**
 * Lot « Listes par BM » 2 (16/12/2026) : confier une campagne à un autre
 * appelant (le BM de la liste). `PUT /v1/campaigns/{uuid}` n'accepte que le
 * nom et le propriétaire, et ne change que ce qu'on lui donne : on envoie les
 * DEUX, le nom tel qu'il est, pour ne rien laisser au hasard. Flunter IGNORE
 * le propriétaire, sans erreur, si la clé n'est pas celle d'un manager : seule
 * une relecture (`lireCampagneFlunter`) dit si c'est fait.
 */
export async function changerProprietaireCampagne(
  lire: LecteurFlunter,
  cle: string,
  campagne: string,
  nom: string,
  proprietaireUuid: string,
): Promise<Ecrit<null>> {
  const ecrit = await ecrire(lire, cle, "PUT", `/campaigns/${encodeURIComponent(campagne)}`, { name: nom, owner: { uuid: proprietaireUuid } });
  return ecrit.succes ? { succes: true, donnees: null } : ecrit;
}

const cheminMembre = (campagne: string, contact: string) =>
  `/campaigns/${encodeURIComponent(campagne)}/contacts/${encodeURIComponent(contact)}`;

export async function ajouterALaCampagne(lire: LecteurFlunter, cle: string, campagne: string, contact: string): Promise<Ecrit<null>> {
  const ecrit = await ecrire(lire, cle, "POST", cheminMembre(campagne, contact));
  return ecrit.succes ? { succes: true, donnees: null } : ecrit;
}

/** Retirer quelqu'un qui n'y est plus n'est pas une erreur : le but est atteint. */
export async function retirerDeLaCampagne(lire: LecteurFlunter, cle: string, campagne: string, contact: string): Promise<Ecrit<null>> {
  const ecrit = await ecrire(lire, cle, "DELETE", cheminMembre(campagne, contact));
  return ecrit.succes || ecrit.statut === 404 ? { succes: true, donnees: null } : ecrit;
}

/** « Ne pas appeler » : Flunter refusera alors de composer ce numéro. */
export async function poserNePasAppeler(lire: LecteurFlunter, cle: string, contact: string): Promise<Ecrit<null>> {
  const ecrit = await ecrire(lire, cle, "PUT", `/contacts/${encodeURIComponent(contact)}`, { doNotCall: true });
  return ecrit.succes ? { succes: true, donnees: null } : ecrit;
}

/**
 * Met à jour les champs du CRM sur un contact que Flunter connaît déjà. Un
 * `PUT` REMPLACE tous les champs personnalisés : on relit d'abord ceux du
 * contact et on n'écrase que les nôtres. Si la relecture échoue, on n'écrit
 * RIEN — mieux vaut un contexte périmé qu'un champ de Louis effacé.
 */
export async function mettreAJourChampsFlunter(
  lire: LecteurFlunter,
  cle: string,
  contact: string,
  champs: Record<string, string>,
): Promise<Ecrit<boolean>> {
  if (Object.keys(champs).length === 0) return { succes: true, donnees: false };
  const lu = await lireContactFlunter(lire, cle, contact);
  // Contact illisible : on n'écrit rien. Lisible sans champs (`customFields`
  // nul) : il n'en a aucun, rien à garder.
  if (!lu) return { succes: true, donnees: false };
  const actuels = lu.champs ?? {};
  if (Object.entries(champs).every(([nom, valeur]) => actuels[nom] === valeur)) return { succes: true, donnees: false };
  const fusion = { ...actuels, ...champs };
  const ecrit = await ecrire(lire, cle, "PUT", `/contacts/${encodeURIComponent(contact)}`, { customFields: fusion });
  return ecrit.succes ? { succes: true, donnees: true } : ecrit;
}
