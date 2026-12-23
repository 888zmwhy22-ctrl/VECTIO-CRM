/**
 * =============================================================================
 *  Service — Réglages généraux (lot 10a, page renommée le 23/12/2026)
 * =============================================================================
 *  Une seule ligne de réglages, pour tout le groupe : le jour du point hebdo,
 *  l'annonce des ouvertures au Groupe, les délais de réservation d'un contact
 *  (pas de double appel, règle 54) et le plafond des appels à Claude
 *  (règle 60).
 *
 *  RETIRÉS LE 23/12/2026 (décision de Louis) : les trois seuils de la jauge
 *  de charge et leurs exceptions par personne, et les probabilités d'aboutir
 *  d'un besoin (le montant pondéré). Plus aucun écran ne les lisait. Leurs
 *  COLONNES restent en base, dormantes (migrations additives) : rien ne les
 *  lit ni ne les écrit plus.
 *
 *  Réservé à `REGLER_PILOTAGE` (le COSMIC FOUNDER au départ).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { cleDeLecture, unParRendu } from "@/lib/lecture-par-rendu";
import { schemaParametresPilotage } from "@/lib/validations";
import {
  echecDroit,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import type { ParametresPilotage } from "@/generated/prisma/client";

const ID_GENERAL = "GENERAL";

/**
 * Le réglage général. La migration l'a créé ; s'il manquait (base vidée à la
 * main), on rend les valeurs par défaut du schéma plutôt que d'échouer —
 * sans rien écrire : une lecture n'écrit pas.
 */

/**
 * La ligne des réglages du pilotage, lue UNE fois par rendu (11/12/2026) :
 * plusieurs blocs d'une page la relisaient à l'identique.
 */
export function lireLigneParametresPilotage() {
  return unParRendu(cleDeLecture("parametresPilotage", ID_GENERAL), () =>
    db.parametresPilotage.findUnique({ where: { id: ID_GENERAL } }),
  );
}

export async function lireParametresPilotage(): Promise<
  Pick<
    ParametresPilotage,
    | "jourPointHebdo"
    | "annoncerOuverturesAuGroupe"
    | "joursReservationEchange"
    | "joursReservationSansReponse"
    | "plafondIaDollarsMois"
    | "alerteIaDollarsMois"
    | "claudeDossierActif"
    | "claudeProfilsActif"
    | "claudeDocumentsActif"
  >
> {
  const parametres = await lireLigneParametresPilotage();
  return (
    parametres ?? {
      jourPointHebdo: 1,
      annoncerOuverturesAuGroupe: false,
      joursReservationEchange: 90,
      joursReservationSansReponse: 14,
      plafondIaDollarsMois: 100,
      alerteIaDollarsMois: 80,
      claudeDossierActif: false,
      claudeProfilsActif: false,
      claudeDocumentsActif: false,
    }
  );
}

/** L'écran des réglages généraux : la ligne unique, pour tout le groupe. */
export async function lireReglagesPilotage(contexte: Contexte) {
  // Une LECTURE : `aLaPermission` et non `exigerPermission`, qui refuserait
  // aussi en mode « voir comme » — regarder n'écrit rien.
  if (!aLaPermission(contexte, "REGLER_PILOTAGE")) {
    return echecDroit("Votre habilitation ne permet pas de modifier les réglages généraux.");
  }
  return reussite({ general: await lireParametresPilotage() });
}

/** Change le réglage général. Journalisé : il change la journée de tout le monde. */
export async function modifierParametresPilotage(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ParametresPilotage>> {
  const analyse = schemaParametresPilotage.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "REGLER_PILOTAGE");
  if (refus) return refus;

  const parametres = await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.parametresPilotage.findUnique({ where: { id: ID_GENERAL } })) ??
      (await transaction.parametresPilotage.create({ data: { id: ID_GENERAL } }));
    const modifie = await transaction.parametresPilotage.update({
      where: { id: ID_GENERAL },
      data: { ...analyse.data, modifieParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "PARAMETRES_PILOTAGE", ID_GENERAL, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(parametres);
}
