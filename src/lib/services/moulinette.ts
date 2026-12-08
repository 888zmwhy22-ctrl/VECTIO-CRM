/**
 * =============================================================================
 *  Service — La moulinette TJM (lot « Moulinette TJM »)
 * =============================================================================
 *  Ce service ne CALCULE rien : le calcul est pur (`src/lib/moulinette.ts`,
 *  sur `src/lib/cout-employeur.ts`). Il lit deux choses :
 *
 *    · les PARAMÈTRES en vigueur, pour la fenêtre ouverte depuis la bulle —
 *      l'outil est ouvert à tous (décision de Louis) : un taux de charges
 *      n'est pas une donnée personnelle ;
 *    · la BASE d'une personne, pour le panneau de sa fiche et de son
 *      positionnement : ce qu'elle coûte se calcule sur son salaire, sa
 *      proposition ou sa prétention (salarié), ou sur son TJM (freelance,
 *      portage — règle 35).
 *
 *  RÈGLE 19 : le SALAIRE d'un consultant ne sert de base qu'à qui le voit
 *  (`visibiliteFinanciere`, permission ET périmètre). Sinon on retombe sur la
 *  proposition ou la prétention — que le recrutement voit de toute façon — et
 *  on le DIT : un coût calculé sur le salaire dirait presque le salaire.
 *
 *  Interrupteur `MOULINETTE_TJM` (règle 40) : éteint, tout est introuvable.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { cleJour } from "@/lib/periodes";
import { parametresEnVigueur } from "@/lib/cout-employeur";
import type { BaseMoulinette, ParametresMoulinette } from "@/lib/moulinette";
import { remunerationDe } from "@/lib/referentiels";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { echecDroit, echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import {
  ficheFinanciereDe,
  masquerRemunerationRecrutement,
  MISSIONS_QUI_OCCUPENT,
  refusSurPersonne,
  remunerationRecrutementVisible,
  visibiliteFinanciere,
} from "@/lib/services/visibilite";
import { perimetreDe } from "@/lib/services/perimetre";
import { tracerConsultationSalaire } from "@/lib/services/journal";
import { SELECTION_FRAIS_AJOUTES, versFraisAjoutes } from "@/lib/services/parametres-financiers";

const CHAMPS_MOULINETTE = {
  dateEffet: true,
  tauxChargesCentiemes: true,
  tauxStructureCentiemes: true,
  joursFacturablesParAn: true,
  ticketsRestaurantCentimesParJour: true,
  transportCentimesParJour: true,
  mutuelleCentimesParJour: true,
  transportCentimesParMois: true,
  moisDeSalaireCentiemes: true,
  objectifMargeSalarieCentiemes: true,
  objectifMargeFreelanceCentiemes: true,
} as const;

function refusCommun(contexte: Contexte) {
  const eteinte = refusFonctionEteinte("MOULINETTE_TJM");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous pour utiliser la moulinette.");
  return null;
}

/**
 * Les paramètres en vigueur aujourd'hui, ou `null` s'il n'y en a aucun : la
 * fenêtre le dit alors, plutôt que d'inventer des taux (règle 44).
 */
export async function lireParametresMoulinette(
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ParametresMoulinette | null>> {
  const refus = refusCommun(contexte);
  if (refus) return refus;
  const lues = await db.parametresFinanciers.findMany({ select: { ...CHAMPS_MOULINETTE, frais: SELECTION_FRAIS_AJOUTES } });
  // Lot F : les frais ajoutés par Louis entrent dans le coût de la moulinette.
  const versions = lues.map(({ frais, ...version }) => ({ ...version, fraisAjoutes: versFraisAjoutes(frais) }));
  return reussite(parametresEnVigueur(versions, cleJour(maintenant)));
}

/**
 * La base de calcul d'une personne du vivier. La fiche se lit comme la fiche
 * elle-même (`refusSurPersonne`) : une personne qu'on ne voit pas n'a pas de
 * coût à montrer.
 */
export async function lireBaseMoulinette(
  candidatId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<BaseMoulinette>> {
  const refus = refusCommun(contexte);
  if (refus) return refus;

  const [candidat, perimetre, parametres] = await Promise.all([
    db.candidat.findUnique({ where: { id: candidatId }, include: { missions: MISSIONS_QUI_OCCUPENT } }),
    perimetreDe(contexte),
    lireParametresMoulinette(contexte, maintenant),
  ]);
  if (!candidat || candidat.anonymiseLe) return echecIntrouvable("Ce candidat n'existe plus.");
  const refusFiche = refusSurPersonne(contexte, perimetre, candidat);
  if (refusFiche) return refusFiche;

  const enVigueur = parametres.succes ? parametres.donnees : null;
  // Lot 15 : prétention et Propal ne servent de base qu'à qui les voit.
  const visibilite = visibiliteFinanciere(contexte, perimetre);
  const ficheFinanciere = await ficheFinanciereDe(candidat);
  const recrutement = masquerRemunerationRecrutement(
    { pretentionSalaireCentimes: candidat.pretentionSalaireCentimes, pretentionTjm: candidat.pretentionTjm, propositionSalaireCentimes: candidat.propositionSalaireCentimes, propositionTjm: candidat.propositionTjm },
    remunerationRecrutementVisible(contexte, visibilite, candidat, ficheFinanciere),
  );
  const remuneration = remunerationDe(candidat.propositionContrat ?? candidat.typeContrat);

  if (remuneration === "TJM") {
    const tjm = recrutement.propositionTjm ?? recrutement.pretentionTjm;
    return reussite({
      paiement: "TJM",
      base: tjm === null ? null : { origine: recrutement.propositionTjm !== null ? "TJM_PROPOSE" : "TJM_PRETENTION", centimes: tjm * 100 },
      salaireReserve: false,
      parametres: enVigueur,
    });
  }
  if (remuneration !== "SALAIRE") {
    return reussite({ paiement: null, base: null, salaireReserve: false, parametres: enVigueur });
  }

  const salaireVisible = visibilite.masquer(candidat.salaireAnnuelCentimes, ficheFinanciere);
  const base: BaseMoulinette["base"] =
    salaireVisible !== null
      ? { origine: "SALAIRE", centimes: salaireVisible }
      : recrutement.propositionSalaireCentimes !== null
        ? { origine: "PROPOSITION", centimes: recrutement.propositionSalaireCentimes }
        : recrutement.pretentionSalaireCentimes !== null
          ? { origine: "PRETENTION", centimes: recrutement.pretentionSalaireCentimes }
          : null;
  // Un coût calculé sur le salaire DIT presque le salaire : il laisse la même
  // trace que l'affichage du salaire sur la fiche (une ligne par jour).
  if (base?.origine === "SALAIRE") await tracerConsultationSalaire(candidat.id, contexte, maintenant);
  return reussite({
    paiement: "SALAIRE",
    base,
    salaireReserve: candidat.salaireAnnuelCentimes !== null && salaireVisible === null,
    parametres: enVigueur,
  });
}
