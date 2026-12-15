"use server";

/**
 * =============================================================================
 *  Actions serveur — Administration des utilisateurs
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir l'écran.
 *  Le contrôle du droit (ADMIN seulement) est dans le service, pas ici — une
 *  action serveur est une simple requête POST, atteignable sans passer par
 *  l'écran (règle 15).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import {
  changerHorsPilotage,
  corrigerAdresseUtilisateur,
  inviterCommeCollegue,
  inviterUtilisateur,
  modifierUtilisateur,
} from "@/lib/services/utilisateurs";
import { organiserDepart, supprimerUtilisateur } from "@/lib/services/depart-utilisateur";
import { anonymiserUtilisateur } from "@/lib/services/rgpd-utilisateurs";
import { rattacherAuxSocietes } from "@/lib/services/societes";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

/**
 * Invite une personne : c'est le seul chemin d'entrée dans le CRM (lot 8).
 *
 * UN SEUL APPEL DE SERVICE (lot 10·0) : la fiche et ses sociétés naissent
 * ensemble ou pas du tout. Les sociétés arrivent en liste — `lireFormulaire`
 * ne garderait que la dernière valeur d'un champ répété.
 *
 * Pas de `revalidatePath("/", "layout")` ici : une invitation ne change les
 * droits de personne d'autre, et surtout pas ceux de qui l'envoie.
 */
export async function inviter(donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      inviterUtilisateur(
        {
          ...lireFormulaire(donnees),
          societes: donnees.getAll("societes").map(String).filter(Boolean),
        },
        await contexteCourant(),
      ),
    "Rien n'a été créé : l'invitation n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/administration/utilisateurs");
  return { succes: true, id: resultat.donnees.id };
}

/** « Inviter comme… » un collègue (audit « moins de clics », ligne 14). */
export async function inviterCommeCollegueAction(
  modeleId: string,
  saisie: { prenom: string; nom: string; email: string; habilitationId: string },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => inviterCommeCollegue(modeleId, saisie, await contexteCourant()),
    "Rien n'a été créé : l'invitation n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/administration/utilisateurs");
  return { succes: true, id: resultat.donnees.id };
}

/** Ses sociétés : une case par société retenue (règle 32). */
export async function enregistrerSocietes(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      rattacherAuxSocietes(id, { codes: donnees.getAll("codes").map(String) }, await contexteCourant()),
    "Les sociétés n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/", "layout");
  return { succes: true, id };
}

export async function enregistrerUtilisateur(
  id: string,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      modifierUtilisateur(
        id,
        {
          ...lireFormulaire(donnees),
          // Une case à cocher absente du FormData signifie « décochée » :
          // sans cette traduction, désactiver quelqu'un serait impossible.
          actif: donnees.get("actif") === "on",
        },
        await contexteCourant(),
      ),
    "Cet utilisateur n'a pas pu être modifié.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/administration/utilisateurs");
  // La navigation affiche le rôle de la personne connectée : si elle vient de
  // changer le sien, tout l'écran doit suivre.
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.id };
}

// -----------------------------------------------------------------------------
//  Le départ d'un utilisateur
// -----------------------------------------------------------------------------
//  Trois gestes qu'on ne défait pas. Le nom retapé voyage dans le formulaire,
//  et c'est le SERVICE qui le compare : une case cochée à l'écran ne prouverait
//  rien à qui enverrait la requête sans passer par lui.

/**
 * Après un départ, le périmètre du repreneur a changé — ses fiches, son
 * équipe — et la navigation de chacun peut en dépendre : on rafraîchit tout.
 */
function rafraichirApresDepart() {
  revalidatePath("/administration/utilisateurs");
  revalidatePath("/administration/organigramme");
  revalidatePath("/", "layout");
}

export async function supprimer(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => supprimerUtilisateur(id, lireFormulaire(donnees), await contexteCourant()),
    "Cet utilisateur n'a pas pu être supprimé.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirApresDepart();
  return { succes: true, id };
}

export async function organiserLeDepart(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => organiserDepart(id, lireFormulaire(donnees), await contexteCourant()),
    "Ce départ n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirApresDepart();
  return { succes: true, id };
}

export async function anonymiser(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => anonymiserUtilisateur(id, lireFormulaire(donnees), await contexteCourant()),
    "Cet utilisateur n'a pas pu être anonymisé.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirApresDepart();
  return { succes: true, id };
}

/** Hors pilotage commercial (11/12/2026) : un CFO, un CTO sort de « Mon équipe ». */
export async function enregistrerHorsPilotage(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      changerHorsPilotage(
        id,
        {
          horsPilotageCommercial: donnees.get("horsPilotageCommercial") === "on",
          profilNonCommercial: String(donnees.get("profilNonCommercial") ?? ""),
        },
        await contexteCourant(),
      ),
    "Le réglage n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/administration/utilisateurs");
  revalidatePath("/administration/organigramme");
  revalidatePath("/tableau-de-bord");
  revalidatePath("/objectifs");
  return { succes: true, id };
}

/**
 * Corriger l'adresse e-mail (15/12/2026) : une faute de frappe à l'invitation
 * bloquait la connexion et Flunter. Le service décide de tout (règle 15) ;
 * l'erreur revient nommée sur le champ `email` (règle 68).
 */
export async function corrigerAdresse(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => corrigerAdresseUtilisateur(id, lireFormulaire(donnees), await contexteCourant()),
    "L'adresse n'a pas pu être corrigée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/utilisateurs");
  revalidatePath("/administration/organigramme");
  return { succes: true, id };
}
