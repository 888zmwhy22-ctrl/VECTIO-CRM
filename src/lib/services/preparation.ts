/**
 * =============================================================================
 *  Service — Préparation d'un rendez-vous
 * =============================================================================
 *  Une fiche de synthèse sur un client, à la demande : ce qu'on lui a dit, ce
 *  qu'il nous a demandé, qui travaille déjà chez lui, et ce qui attend.
 *
 *  UNE LECTURE, PAS UN NOUVEAU CALCUL. Tout vient des services existants —
 *  `lireFicheCompte`, `listerPositionnementsDuCompte`, `listerMissions`,
 *  `lireAlertes` — et donc du PÉRIMÈTRE (règle 17) : une affaire suivie par
 *  une autre équipe ne se retrouve pas dans la fiche parce qu'on l'a demandée
 *  autrement. Ce qui est caché est COMPTÉ et annoncé, comme sur la fiche d'un
 *  consultant : « 2 besoins suivis par une autre équipe » vaut mieux qu'un
 *  silence qui laisse croire qu'il n'y a rien.
 *
 *  AUCUNE MARGE N'Y FIGURE, et c'est délibéré. Cette fiche est faite pour être
 *  imprimée ou ouverte sur un portable, parfois dans le hall du client. Le TJM
 *  vendu y est — c'est le prix que le client connaît —, le coût et la marge
 *  n'y sont pas. Ils se lisent sur la fiche mission, derrière leurs droits.
 *
 *  RIEN N'EST ÉCRIT, RIEN N'EST STOCKÉ. La fiche se recalcule à chaque
 *  ouverture : rien à tenir à jour, donc rien qui puisse être périmé — même
 *  raisonnement que les alertes (règle 20).
 * =============================================================================
 */

import { ACTIF } from "@/lib/archivage";
import { db } from "@/lib/db";
import { lirePortee, type Portee } from "@/lib/entite";
import { joursEntre } from "@/lib/missions";
import { lireAlertes } from "@/lib/services/alertes";
import { lireFicheCompte } from "@/lib/services/comptes";
import { listerMissions } from "@/lib/services/missions";
import { listerPositionnementsDuCompte } from "@/lib/services/positionnements";
import { reussite, type Contexte } from "@/lib/services/contexte";

/** Au-delà, un échange n'éclaire plus un rendez-vous : il fait de l'histoire. */
const ECHANGES_MONTRES = 8;

export type PointDAttention = { libelle: string; detail: string };

export type FichePreparation = Extract<
  Awaited<ReturnType<typeof preparerRendezVous>>,
  { succes: true }
>["donnees"];

/**
 * Tout ce qu'il faut savoir avant d'entrer chez un client.
 *
 * `portee` suit la règle 11 : l'entité active par défaut, le groupe sur
 * demande. Les comptes sont partagés, mais les affaires ne le sont pas.
 */
export async function preparerRendezVous(
  entree: { compteId: string; portee?: string | null },
  contexte: Contexte,
) {
  const portee: Portee = lirePortee(entree.portee, contexte.entite);

  const fiche = await lireFicheCompte(entree.compteId, {}, contexte);
  if (!fiche.succes) return fiche;
  const compte = fiche.donnees;

  const [positionnements, missions, alertes, tachesOuvertes] = await Promise.all([
    listerPositionnementsDuCompte(entree.compteId, contexte),
    listerMissions({ portee, compteId: entree.compteId, activesSeulement: true }, contexte),
    lireAlertes({ portee }, contexte),
    db.tache.count({ where: { compteId: entree.compteId, statut: "A_FAIRE", ...ACTIF } }),
  ]);

  const maintenant = new Date();
  const dernierEchange = compte.activites[0] ?? null;

  return reussite({
    compte: {
      id: compte.id,
      nom: compte.nom,
      statut: compte.statut,
      secteur: compte.secteur,
      effectif: compte.effectif,
      ville: compte.ville,
      siteWeb: compte.siteWeb,
      linkedinUrl: compte.linkedinUrl,
      proprietaire: compte.proprietaire,
      compteParent: compte.compteParent,
      filiales: compte.filiales,
    },

    // Les interlocuteurs d'abord : c'est à eux qu'on parle.
    contacts: compte.contacts,

    echanges: compte.activites.slice(0, ECHANGES_MONTRES).map((activite) => ({
      id: activite.id,
      type: activite.type,
      sens: activite.sens,
      sujet: activite.sujet,
      compteRendu: activite.compteRendu,
      dateActivite: activite.dateActivite,
      contact: activite.contact,
      auteur: activite.auteur,
    })),
    dernierEchangeIlYA: dernierEchange
      ? joursEntre(dernierEchange.dateActivite, maintenant)
      : null,

    besoins: compte.besoins,
    besoinsHorsPerimetre: compte.besoinsHorsPerimetre,

    positionnements: positionnements.map((positionnement) => ({
      id: positionnement.id,
      etape: positionnement.etape,
      tjmVendu: positionnement.tjmVendu,
      candidat: positionnement.candidat,
      besoin: positionnement.besoin,
      proprietaire: positionnement.proprietaire,
    })),

    // Le TJM vendu, oui — le client le connaît. Le coût et la marge, non :
    // cette fiche s'ouvre parfois dans le hall du client.
    missions: missions.map((mission) => ({
      id: mission.id,
      statut: mission.statut,
      tjmVendu: mission.tjmVendu,
      candidat: mission.candidat,
      besoin: mission.besoin,
      demarrageReelLe: mission.demarrageReelLe,
      demarragePrevuLe: mission.demarragePrevuLe,
      finQuiFaitFoi: mission.finQuiFaitFoi,
      proprietaire: mission.proprietaire,
    })),

    tachesOuvertes,
    pointsDAttention: pointsDAttention({ compte, alertes, maintenant }),
  });
}

/**
 * Ce qu'il ne faut pas oublier de dire, ou de demander.
 *
 * Ce sont des FAITS déjà calculés ailleurs, rassemblés en tête de fiche : rien
 * n'est inventé, et rien n'est pondéré. Une liste vide est une bonne nouvelle,
 * pas un écran raté.
 */
function pointsDAttention({
  compte,
  alertes,
  maintenant,
}: {
  compte: Extract<Awaited<ReturnType<typeof lireFicheCompte>>, { succes: true }>["donnees"];
  alertes: Awaited<ReturnType<typeof lireAlertes>>;
  maintenant: Date;
}): PointDAttention[] {
  const points: PointDAttention[] = [];

  const finsChezLui = alertes.finsProches.filter((ligne) => ligne.compteId === compte.id);
  for (const fin of finsChezLui) {
    points.push({
      libelle: fin.depassee ? "Mission terminée sans clôture" : "Fin de mission proche",
      detail: `${fin.candidat.prenom} ${fin.candidat.nom} : ${
        fin.depassee
          ? "la date de fin est passée"
          : `fin dans ${fin.joursRestants} jour(s)`
      }. Le renouvellement se négocie maintenant.`,
    });
  }

  const retardsChezLui = alertes.demarragesEnRetard.filter(
    (ligne) => ligne.compteId === compte.id,
  );
  for (const retard of retardsChezLui) {
    points.push({
      libelle: "Démarrage en retard",
      detail: `${retard.candidat.prenom} ${retard.candidat.nom} devait démarrer il y a ${retard.joursDeRetard} jour(s). Le client l'attend, ou le D+ n'a pas été enregistré.`,
    });
  }

  const dernier = compte.activites[0];
  if (!dernier) {
    points.push({
      libelle: "Aucun échange consigné",
      detail: "Rien n'est enregistré sur ce compte : le rendez-vous part d'une page blanche.",
    });
  } else {
    const jours = joursEntre(dernier.dateActivite, maintenant);
    if (jours > 90) {
      points.push({
        libelle: "Compte dormant",
        detail: `Dernier échange il y a ${jours} jours. Prévoyez de reprendre le fil plutôt que de poursuivre une conversation que le client a oubliée.`,
      });
    }
  }

  // Le COMPTE, pas la liste visible : un interlocuteur opposé qui serait suivi
  // par une autre équipe doit quand même faire reculer (voir `lireFicheCompte`).
  if (compte.contactsOpposes > 0) {
    points.push({
      libelle: "Opposition au démarchage",
      detail: `${compte.contactsOpposes} interlocuteur(s) de cette entreprise se sont opposés au démarchage : ils ne doivent recevoir aucune sollicitation commerciale.`,
    });
  }

  if (compte.besoinsHorsPerimetre > 0) {
    points.push({
      libelle: "Affaires suivies ailleurs",
      detail: `${compte.besoinsHorsPerimetre} besoin(s) de ce compte sont suivis par une autre équipe et ne figurent pas ici. Rapprochez-vous d'elle avant d'y aller.`,
    });
  }

  return points;
}
