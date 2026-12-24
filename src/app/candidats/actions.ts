"use server";

/**
 * =============================================================================
 *  Actions serveur — Candidats
 * =============================================================================
 *  Transport uniquement : le dédoublonnage, l'opposition RGPD et les droits
 *  vivent dans `src/lib/services/candidats.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceCandidats from "@/lib/services/candidats";
import * as serviceRecrutement from "@/lib/services/recrutement";
import * as serviceDocuments from "@/lib/services/documents";
import * as serviceMailsNoGo from "@/lib/services/mails-no-go";
import * as servicePreRemplissage from "@/lib/services/pre-remplissage";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { CorrespondanceCandidat } from "@/lib/dedoublonnage";
import type { ResultatAction } from "@/lib/validations";

/**
 * Deux particularités du formulaire HTML, qui restent ici et pas dans le
 * service :
 *   - une case non cochée n'est pas envoyée : sans traduction, décocher
 *     l'opposition au démarchage n'aurait aucun effet ;
 *   - plusieurs cases de même nom (les leviers) envoient plusieurs valeurs,
 *     que la lecture simple du formulaire réduirait à la dernière.
 */
function lireFormulaireCandidat(donnees: FormData): Record<string, unknown> {
  const objet = lireFormulaire(donnees);
  objet.optOut = donnees.get("optOut") === "on" ? "true" : "false";
  objet.leviers = donnees.getAll("leviers").map(String);
  delete objet.experiences;
  return objet;
}

function rafraichir(id?: string) {
  revalidatePath("/candidats");
  revalidatePath("/tableau-de-bord");
  if (id) revalidatePath(`/candidats/${id}`);
}

/** Le CV joint à la création : un champ vide n'est pas un fichier. */
async function lireCvJoint(donnees: FormData) {
  const fichier = donnees.get("cv");
  if (!(fichier instanceof File) || fichier.size === 0) return null;
  return { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() };
}

/**
 * Le parcours lu dans le fichier et gardé à l'écran (lot « Pré-remplissage »),
 * envoyé en JSON dans un champ caché : une liste de lignes modifiables ne se
 * décrit pas en champs de formulaire plats. Illisible = aucun parcours, et le
 * service revalide chaque ligne de toute façon.
 */
function lireParcours(donnees: FormData): unknown[] {
  const brut = donnees.get("experiences");
  if (typeof brut !== "string" || brut.trim() === "") return [];
  try {
    const lu: unknown = JSON.parse(brut);
    return Array.isArray(lu) ? lu : [];
  } catch {
    return [];
  }
}

/** Lit un CV ou un export LinkedIn déposé, SANS RIEN ÉCRIRE, pour remplir le formulaire. */
export async function lireFichierCandidat(donnees: FormData) {
  const fichier = await lireCvJoint(donnees);
  if (!fichier) return { succes: false as const, message: "Aucun fichier reçu." };
  try {
    return await servicePreRemplissage.lireFichierPourCandidat(fichier, await contexteCourant());
  } catch (erreur) {
    console.error("Lecture du fichier impossible", erreur);
    return { succes: false as const, message: "Le fichier n'a pas pu être lu : saisissez les champs à la main." };
  }
}

export async function creerCandidat(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      servicePreRemplissage.creerCandidatPrerempli(
        lireFormulaireCandidat(donnees),
        lireParcours(donnees),
        await contexteCourant(),
        await lireCvJoint(donnees),
      ),
    "Le candidat n'a pas pu être enregistré. Réessayez.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(resultat.donnees.id);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierCandidat(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceCandidats.modifierCandidat(
        id,
        lireFormulaireCandidat(donnees),
        await contexteCourant(),
      ),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(id);
  return { succes: true, id };
}

export async function changerStatutCandidat(id: string, statut: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.changerStatutCandidat(id, { statut }, await contexteCourant()),
    "Le statut n'a pas pu être modifié.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

/**
 * 24/12/2026 : ouvrir le mail de no go pose la trace « ouvert le … » tout seul
 * et rend le lien ; « Écarter et répondre » écarte d'abord, par le chemin
 * ordinaire. Le CRM n'envoie rien (règle 25).
 */
export async function ouvrirMailNoGo(id: string, modeleId: string): Promise<ResultatAction & { lien?: string }> {
  const resultat = await appelerService(
    async () => serviceMailsNoGo.tracerMailNoGoOuvert(id, modeleId, await contexteCourant()),
    "Le mail n'a pas pu être ouvert.",
  );
  if (!resultat.succes) return resultat;
  rafraichir(id);
  return { succes: true, id, lien: resultat.donnees.lien };
}

export async function ecarterEtRepondre(id: string, modeleId: string): Promise<ResultatAction & { lien?: string }> {
  const resultat = await appelerService(
    async () => serviceMailsNoGo.ecarterEtRepondre(id, modeleId, await contexteCourant()),
    "Le candidat n'a pas pu être écarté.",
  );
  if (!resultat.succes) return resultat;
  rafraichir(id);
  return { succes: true, id, lien: resultat.donnees.lien };
}

/** Lot E : le statut de la personne (CDI, CDD, freelance, porté, externe), d'un clic. */
export async function changerStatutPersonne(id: string, statut: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.changerStatutPersonne(id, { statut }, await contexteCourant()),
    "Le statut n'a pas pu être modifié.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

/**
 * Lot « Débloquer en un clic » : un champ complété depuis la fenêtre d'un
 * blocage. Le service n'écrit que ce qui arrive rempli.
 */
export async function completerCandidat(id: string, champs: Record<string, unknown>): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.completerCandidat(id, champs, await contexteCourant()),
    "La fiche n'a pas pu être complétée.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

/** Lot « Débloquer en un clic » : « Remettre en process », confirmé à l'écran. */
export async function remettreEnProcess(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceRecrutement.remettreEnProcess(id, await contexteCourant()),
    "Le candidat n'a pas pu être remis en process.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

export async function archiverCandidat(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.archiverCandidat(id, await contexteCourant()),
    "Le candidat n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

export async function restaurerCandidat(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.restaurerCandidat(id, await contexteCourant()),
    "Le candidat n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

/** Modifier la Propal d'un candidat qui y est déjà : statut et montant proposés. */
export async function modifierPropal(
  id: string,
  proposition: { propositionContrat?: string; propositionSalaireCentimes?: string; propositionTjm?: string },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceRecrutement.modifierPropal(id, proposition, await contexteCourant()),
    "La Propal n'a pas pu être modifiée.",
  );
  if (!resultat.succes) return resultat;
  rafraichir(id);
  return { succes: true, id };
}

/**
 * Passage à une étape du processus. Les règles (CV, autorisation de travail,
 * avis go…) sont vérifiées par le service, qui dit ce qui manque.
 */
export async function changerEtapeCandidat(
  id: string,
  etape: string,
  proposition?: { propositionContrat?: string; propositionSalaireCentimes?: string; propositionTjm?: string },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceRecrutement.changerEtapeCandidat(
        id,
        { etape, ...proposition },
        await contexteCourant(),
      ),
    "L'étape n'a pas pu être modifiée.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  revalidatePath("/candidats");
  return { succes: true, id };
}

export async function enregistrerEntretien(
  candidatId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceRecrutement.enregistrerEntretien(
        candidatId,
        lireFormulaire(donnees),
        await contexteCourant(),
      ),
    "L'entretien n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(candidatId);
  revalidatePath("/candidats");
  return { succes: true, id: resultat.donnees.id };
}

/** Corriger un EC enregistré (21/12/2026) : le service décide de tout. */
export async function modifierEntretien(
  candidatId: string,
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceRecrutement.modifierEntretien(id, lireFormulaire(donnees), await contexteCourant()),
    "L'entretien n'a pas pu être modifié.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(candidatId);
  revalidatePath("/candidats");
  return { succes: true, id };
}

export async function archiverEntretien(candidatId: string, id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceRecrutement.archiverEntretien(id, await contexteCourant()),
    "L'entretien n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(candidatId);
  return { succes: true, id };
}

export async function deposerDocument(
  candidatId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File)) return { succes: false, message: "Aucun fichier sélectionné." };

  const resultat = await appelerService(
    async () =>
      serviceDocuments.deposerDocument(
        { candidatId, type: donnees.get("type") },
        { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
        await contexteCourant(),
      ),
    "Le document n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(candidatId);
  return { succes: true, id: resultat.donnees.id };
}

export async function archiverDocument(candidatId: string, id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceDocuments.archiverDocument(id, await contexteCourant()),
    "Le document n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(candidatId);
  return { succes: true, id };
}

/**
 * Appelée par le formulaire pendant la saisie. Rien n'est écrit : on renvoie
 * les fiches qui ressemblent, pour que l'alerte s'affiche AVANT
 * l'enregistrement, pas après.
 */
export async function verifierDoublonsCandidat(criteres: {
  email?: string;
  telephone?: string;
  linkedinUrl?: string;
  prenom?: string;
  nom?: string;
  idExclu?: string;
}): Promise<CorrespondanceCandidat[]> {
  const resultat = await appelerService(
    async () => serviceCandidats.chercherDoublonsCandidat(criteres, await contexteCourant()),
    "La vérification des doublons a échoué.",
  );
  // Une vérification en échec ne doit pas bloquer la saisie : le service
  // refusera de toute façon un vrai doublon à l'enregistrement.
  return resultat.succes ? resultat.donnees : [];
}

/** Édition sur place d'un candidat (10/12/2026) : un champ, par le service. */
export async function modifierChampCandidatSurPlace(id: string, champ: string, valeur: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.modifierChampCandidat(id, { champ, valeur }, await contexteCourant()),
    "La modification n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/candidats");
  revalidatePath(`/candidats/${id}`);
  revalidatePath("/consultants");
  revalidatePath(`/consultants/${id}`);
  return { succes: true, id };
}

/** « Noter » un échange depuis la liste des candidats : le service du sourcing éclair. */
export async function noterEchangeCandidat(id: string, typeEchange: string, note: string) {
  const { noterEchangeSourcing } = await import("@/lib/services/sourcing");
  const resultat = await appelerService(
    async () => noterEchangeSourcing(id, { typeEchange, note }, await contexteCourant()),
    "L'échange n'a pas pu être noté.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/candidats");
  revalidatePath(`/candidats/${id}`);
  return { succes: true as const };
}
