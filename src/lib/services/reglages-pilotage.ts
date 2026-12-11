/**
 * =============================================================================
 *  Service — Réglages du pilotage (lot 10a)
 * =============================================================================
 *  Les seuils de la jauge de charge, le jour du point hebdo et — depuis le
 *  lot 10d — les probabilités d'aboutir d'un besoin par étape :
 *
 *    · nombre de besoins ouverts qui met la prospection EN PAUSE ;
 *    · nombre minimum de RDV planifiés sur trois semaines ;
 *    · nombre d'appels attendus par jour ;
 *    · jour du point hebdo (lundi par défaut).
 *
 *  UN RÉGLAGE GÉNÉRAL, ET DES EXCEPTIONS PAR PERSONNE. Une exception vide
 *  suit le général : le jour où celui-ci change, tous ceux qui n'ont pas
 *  d'exception changent avec lui. Recopier le général sur chaque fiche
 *  l'aurait figé.
 *
 *  Réservé à `REGLER_PILOTAGE` (le COSMIC FOUNDER au départ) : ces seuils
 *  décident de ce que « Ma journée » demande à chacun, et la personne
 *  concernée ne règle pas les siens.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { cleDeLecture, unParRendu } from "@/lib/lecture-par-rendu";
import { PONDERATIONS_PIPELINE, ponderationsDe, type Ponderations } from "@/lib/business";
import { nomComplet } from "@/lib/utils";
import { schemaParametresPilotage, schemaSeuilsPersonnels } from "@/lib/validations";
import {
  echecDroit,
  echecIntrouvable,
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
    | "seuilBesoinsPause"
    | "seuilRdvTroisSemaines"
    | "seuilAppelsParJour"
    | "jourPointHebdo"
    | "probabiliteOuvert"
    | "probabiliteShoote"
    | "probabiliteRt"
    | "probabiliteRPlus"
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
      seuilBesoinsPause: 10,
      seuilRdvTroisSemaines: 6,
      seuilAppelsParJour: 15,
      jourPointHebdo: 1,
      probabiliteOuvert: PONDERATIONS_PIPELINE.OUVERT,
      probabiliteShoote: PONDERATIONS_PIPELINE.SHOOTE,
      probabiliteRt: PONDERATIONS_PIPELINE.RT,
      probabiliteRPlus: PONDERATIONS_PIPELINE.R_PLUS,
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

/**
 * Les probabilités d'aboutir réglées (lot 10d), pour le pipeline pondéré et
 * les colonnes « RT & besoins ». Une LECTURE sans droit : tout le monde voit
 * un montant pondéré, seul le COSMIC FOUNDER le règle.
 */
export async function lirePonderations(): Promise<Ponderations> {
  return ponderationsDe(await lireParametresPilotage());
}

export type SeuilsDeCharge = {
  seuilBesoinsPause: number;
  seuilRdvTroisSemaines: number;
  seuilAppelsParJour: number;
  /** Vrai si au moins un seuil est propre à la personne. */
  personnalises: boolean;
};

/**
 * Les seuils QUI S'APPLIQUENT à une personne : les siens s'ils existent,
 * sinon le général. C'est ce que lira « Ma journée » (lot 10b).
 */
export async function seuilsDe(utilisateurId: string): Promise<SeuilsDeCharge> {
  const [general, personne] = await Promise.all([
    lireParametresPilotage(),
    db.utilisateur.findUnique({
      where: { id: utilisateurId },
      select: { seuilBesoinsPause: true, seuilRdvTroisSemaines: true, seuilAppelsParJour: true },
    }),
  ]);
  return {
    seuilBesoinsPause: personne?.seuilBesoinsPause ?? general.seuilBesoinsPause,
    seuilRdvTroisSemaines: personne?.seuilRdvTroisSemaines ?? general.seuilRdvTroisSemaines,
    seuilAppelsParJour: personne?.seuilAppelsParJour ?? general.seuilAppelsParJour,
    personnalises: Boolean(
      personne &&
        (personne.seuilBesoinsPause !== null ||
          personne.seuilRdvTroisSemaines !== null ||
          personne.seuilAppelsParJour !== null),
    ),
  };
}

/** L'écran des réglages : le général, et chaque personne active avec ses exceptions. */
export async function lireReglagesPilotage(contexte: Contexte) {
  // Une LECTURE : `aLaPermission` et non `exigerPermission`, qui refuserait
  // aussi en mode « voir comme » — regarder n'écrit rien.
  if (!aLaPermission(contexte, "REGLER_PILOTAGE")) {
    return echecDroit("Votre habilitation ne permet pas de régler la charge ni le point hebdo.");
  }

  const [general, personnes] = await Promise.all([
    lireParametresPilotage(),
    db.utilisateur.findMany({
      where: { actif: true },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: {
        id: true,
        prenom: true,
        nom: true,
        intitulePoste: true,
        seuilBesoinsPause: true,
        seuilRdvTroisSemaines: true,
        seuilAppelsParJour: true,
      },
    }),
  ]);

  return reussite({
    general,
    personnes: personnes.map((personne) => ({ ...personne, nomComplet: nomComplet(personne.prenom, personne.nom) })),
  });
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

/**
 * Les seuils PERSONNELS d'une personne. Vides, elle suit le général.
 *
 * On peut régler les siens : la permission est celle du réglage général, et
 * qui la porte règle déjà la journée de tout le monde.
 */
export async function modifierSeuilsPersonnels(
  utilisateurId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaSeuilsPersonnels.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "REGLER_PILOTAGE");
  if (refus) return refus;

  const actuel = await db.utilisateur.findUnique({ where: { id: utilisateurId } });
  if (!actuel) return echecIntrouvable("Cette personne n'existe plus.");

  await db.$transaction(async (transaction) => {
    const modifie = await transaction.utilisateur.update({
      where: { id: utilisateurId },
      data: analyse.data,
    });
    await journaliserModification(transaction, "UTILISATEUR", utilisateurId, actuel, modifie, contexte);
  });
  return reussite({ id: utilisateurId });
}
