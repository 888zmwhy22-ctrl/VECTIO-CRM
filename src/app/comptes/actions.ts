"use server";

/**
 * =============================================================================
 *  Actions serveur — Comptes
 * =============================================================================
 *  La directive `"use server"` en tête de fichier transforme chaque fonction
 *  exportée en point d'entrée appelable depuis le navigateur. Next.js s'occupe
 *  de la sérialisation et du transport : pas d'API REST à écrire, pas de route
 *  à déclarer, pas de `fetch` côté client.
 *
 *  Ces actions ne contiennent AUCUNE règle métier : elles transmettent la
 *  saisie au service (`src/lib/services/comptes.ts`), qui valide et écrit, puis
 *  rafraîchissent les écrans concernés. Une règle ajoutée ici échapperait à
 *  l'API et au serveur MCP — elle a sa place dans le service.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceComptes from "@/lib/services/comptes";
import * as serviceContacts from "@/lib/services/contacts";
import * as serviceAnnuaire from "@/lib/services/annuaire";
import * as serviceVues from "@/lib/services/vues-contacts";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function creerCompte(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.creerCompte(lireFormulaire(donnees), await contexteCourant()),
    "Le compte n'a pas pu être enregistré. Réessayez.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  // Invalide le cache des écrans concernés pour qu'ils affichent la
  // nouveauté sans que l'utilisateur ait à rafraîchir la page.
  revalidatePath("/comptes");
  revalidatePath("/");
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierCompte(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceComptes.modifierCompte(id, lireFormulaire(donnees), await contexteCourant()),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/comptes");
  revalidatePath(`/comptes/${id}`);
  revalidatePath("/");
  return { succes: true, id };
}

/** Lot 10a : « Déjà client avant le CRM ». */
export async function declarerClientHistorique(id: string, coche: boolean): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceComptes.declarerClientHistorique(id, { dejaClientAvantCrm: coche }, await contexteCourant()),
    "La case n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath(`/comptes/${id}`);
  return { succes: true, id };
}

/** Lot E : un champ de la vue d'ensemble, modifié sur place. */
export async function modifierChampCompte(id: string, champ: string, valeur: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.modifierChampCompte(id, { champ, valeur }, await contexteCourant()),
    "La modification n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath(`/comptes/${id}`);
  revalidatePath("/comptes");
  return { succes: true, id };
}

/** Aide à l'appel : « Référence citable ». */
export async function declarerReferenceCitable(id: string, coche: boolean): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.declarerReferenceCitable(id, { referenceCitable: coche }, await contexteCourant()),
    "La case n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath(`/comptes/${id}`);
  return { succes: true, id };
}

/** Lot « Intelligence de compte » : secteur public / marchés publics, et l'exception. */
export async function changerMarchesPublics(
  id: string,
  champ: "marchesPublics" | "exceptionMarchesPublics",
  coche: boolean,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.changerMarchesPublics(id, { [champ]: coche }, await contexteCourant()),
    "La case n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath(`/comptes/${id}`);
  revalidatePath("/prospection");
  return { succes: true, id };
}

/**
 * Lot « Intelligence de compte » : la place d'une personne sur la carte. Une
 * liste n'envoie que son champ ; le service garde les autres.
 */
export async function changerInfluenceContact(
  contactId: string,
  champ: "roleInfluence" | "familleDirection" | "relationDeclaree",
  valeur: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceContacts.changerInfluenceContact(contactId, { [champ]: valeur }, await contexteCourant()),
    "Le changement n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/comptes/[id]", "page");
  revalidatePath(`/contacts/${contactId}`);
  return { succes: true, id: contactId };
}

/** Lot « Intelligence de compte » (IC5) : l'assistant, éteint tant que Louis n'a pas tranché. */
export async function archiverCompte(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.archiverCompte(id, await contexteCourant()),
    "Le compte n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichirCompte(id);
  return { succes: true, id };
}

export async function restaurerCompte(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.restaurerCompte(id, await contexteCourant()),
    "Le compte n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichirCompte(id);
  return { succes: true, id };
}

/** Un compte archivé ou restauré change les listes ET les menus déroulants. */
function rafraichirCompte(id: string) {
  revalidatePath("/comptes");
  revalidatePath(`/comptes/${id}`);
  revalidatePath("/besoins");
  revalidatePath("/");
}

/**
 * L'attribution en cascade (lot 9b) : un ou plusieurs comptes, et par défaut
 * leurs contacts, confiés à quelqu'un de son équipe.
 *
 * TRANSPORT SEULEMENT. La cascade, le périmètre et le journal vivent dans
 * `attribuerComptes` — l'API et le serveur MCP appelleront la même fonction.
 */
export async function attribuerComptes(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceComptes.attribuerComptes(
        {
          // `getAll` et non `get` : la sélection multiple envoie autant de
          // champs `compteIds` que de lignes cochées, et `lireFormulaire` n'en
          // garderait que la dernière.
          compteIds: donnees.getAll("compteIds"),
          proprietaireId: donnees.get("proprietaireId"),
          avecContacts: donnees.get("avecContacts"),
        },
        await contexteCourant(),
      ),
    "L'attribution n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/comptes");
  for (const compteId of donnees.getAll("compteIds")) {
    revalidatePath(`/comptes/${String(compteId)}`);
  }
  // Les contacts changent de main avec leurs comptes : leurs écrans aussi.
  revalidatePath("/comptes");
  revalidatePath("/listes");

  const { comptes, contacts, contactsHorsPerimetre, versQui } = resultat.donnees;
  const detail = [
    `${comptes} compte${comptes > 1 ? "s" : ""}`,
    contacts > 0 ? `${contacts} contact${contacts > 1 ? "s" : ""}` : null,
  ]
    .filter(Boolean)
    .join(" et ");
  const reste =
    contactsHorsPerimetre > 0
      ? ` ${contactsHorsPerimetre} contact${contactsHorsPerimetre > 1 ? "s sont restés" : " est resté"} chez leur porteur actuel, hors de votre périmètre.`
      : "";

  return { succes: true, message: `${detail} attribué(s) à ${versQui}.${reste}` };
}

// -----------------------------------------------------------------------------
//  L'Annuaire des entreprises (corrections terrain V1, point 10)
// -----------------------------------------------------------------------------

/** La proposition de l'Annuaire. Rien n'est écrit. */
export async function consulterAnnuaire(compteId: string) {
  return appelerService(
    async () => serviceAnnuaire.consulterAnnuaire(compteId, await contexteCourant()),
    "L'Annuaire des entreprises n'a pas pu être consulté.",
  );
}

/** Écrit ce qui a été coché, dans les seuls champs vides. */
export async function appliquerAnnuaire(compteId: string, valeurs: Record<string, string>): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceAnnuaire.appliquerAnnuaire(compteId, valeurs, await contexteCourant()),
    "Le compte n'a pas pu être complété.",
  );
  if (!resultat.succes) return resultat;
  rafraichirCompte(compteId);
  return { succes: true, id: compteId };
}

// -----------------------------------------------------------------------------
//  Vues partagées de l'onglet Contacts (14/12/2026)
// -----------------------------------------------------------------------------
//  Le service décide tout (`GERER_VUES_CONTACTS`, rien en « voir comme »,
//  journal) : ces actions ne font que transmettre et rafraîchir.

export async function creerVueContacts(nom: string, parametres: string) {
  const resultat = await appelerService(
    async () => serviceVues.creerVueContacts({ nom, parametres }, await contexteCourant()),
    "La vue n'a pas pu être créée.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/comptes");
  return { succes: true as const, id: resultat.donnees.id };
}

export async function renommerVueContacts(id: string, nom: string) {
  const resultat = await appelerService(
    async () => serviceVues.renommerVueContacts(id, { nom }, await contexteCourant()),
    "La vue n'a pas pu être renommée.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/comptes");
  return { succes: true as const };
}

export async function archiverVueContacts(id: string) {
  const resultat = await appelerService(
    async () => serviceVues.archiverVueContacts(id, await contexteCourant()),
    "La vue n'a pas pu être archivée.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/comptes");
  return { succes: true as const };
}

export async function restaurerVueContacts(id: string) {
  const resultat = await appelerService(
    async () => serviceVues.restaurerVueContacts(id, await contexteCourant()),
    "La vue n'a pas pu être restaurée.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/comptes");
  return { succes: true as const };
}

/* Porteurs des comptes et réattribution en masse (16/12/2026) : transport seulement. */
export async function apercuReattributionComptes(entree: unknown) {
  const service = await import("@/lib/services/reattribution-comptes");
  return appelerService(async () => service.apercuReattribution(entree, await contexteCourant()), "L'aperçu n'a pas abouti.");
}

/* Libérer en masse (18/12/2026) : transport seulement. */
export async function apercuLiberationComptes(entree: unknown) {
  const service = await import("@/lib/services/reattribution-comptes");
  return appelerService(async () => service.apercuLiberation(entree, await contexteCourant()), "L'aperçu n'a pas abouti.");
}

export async function executerLiberationComptes(entree: unknown) {
  const service = await import("@/lib/services/reattribution-comptes");
  const resultat = await appelerService(
    async () => service.executerLiberation(entree, await contexteCourant()),
    "La libération n'a pas abouti.",
  );
  if (resultat.succes) {
    revalidatePath("/comptes");
    revalidatePath("/comptes/porteurs");
  }
  return resultat;
}

export async function executerReattributionComptes(entree: unknown) {
  const service = await import("@/lib/services/reattribution-comptes");
  const resultat = await appelerService(
    async () => service.executerReattribution(entree, await contexteCourant()),
    "La réattribution n'a pas abouti.",
  );
  if (resultat.succes) {
    revalidatePath("/comptes");
    revalidatePath("/comptes/porteurs");
  }
  return resultat;
}
