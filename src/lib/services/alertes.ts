/**
 * =============================================================================
 *  Service — Les alertes du placement
 * =============================================================================
 *  Trois choses à surveiller sur des missions (section 6 du lot 5) :
 *
 *    1. UNE MISSION « À DÉMARRER » DONT LA DATE EST PASSÉE sans D+ — un
 *       consultant que le client attend, ou un D+ que personne n'a
 *       enregistré. Dans les deux cas, du chiffre d'affaires qui ne tourne pas.
 *    2. UN CONSULTANT EN INTERCONTRAT — de la marge qui ne rentre pas.
 *    3. UNE FIN QUI APPROCHE — le renouvellement se négocie maintenant.
 *
 *  TOUT SE CALCULE À L'AFFICHAGE, rien ne s'écrit (règle 16) : l'outil
 *  signale, l'humain décide. La seule chose que le CRM écrit vraiment, ce sont
 *  les trois tâches de renouvellement, et elles naissent d'une action humaine
 *  — le D+ (voir `synchroniserAlertesDeFin` dans `missions.ts`).
 *
 *  POURQUOI UN SERVICE À PART plutôt que trois requêtes dans trois écrans :
 *  les mêmes alertes alimenteront l'accueil, les tableaux de bord et, au lot
 *  6, l'assistant IA. Comptées deux fois, elles finiraient par différer.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import {
  calculerIntercontrats,
  estOccupeLe,
  finQuiFaitFoi,
  joursAvant,
  PALIERS_ALERTE_FIN,
} from "@/lib/missions";
import { filtrePerimetre } from "@/lib/perimetre";
import type { Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";

/** Au-delà de ce délai, une fin de mission n'appelle pas encore d'action. */
export const PREAVIS_FIN_JOURS = Math.max(...PALIERS_ALERTE_FIN);

/** Statuts de mission qui occupent un consultant (voir `consultants.ts`). */
const STATUTS_OCCUPANTS: readonly string[] = ["A_DEMARRER", "EN_COURS", "TERMINEE"];

export type AlertesPlacement = Awaited<ReturnType<typeof lireAlertes>>;

/**
 * Les alertes du périmètre, pour la portée demandée.
 *
 * Cloisonnées comme les missions (règle 17) : on n'alerte personne sur
 * l'affaire d'une autre équipe, qui ne pourrait rien en faire.
 */
export async function lireAlertes(
  { portee }: { portee: Portee },
  contexte: Contexte,
  maintenant = new Date(),
) {
  const perimetre = await perimetreDe(contexte);
  const dansLePerimetre = {
    ...ACTIF,
    ...filtreBesoinsParPortee(portee),
    ...filtrePerimetre(perimetre),
  };

  const [aDemarrer, enCours] = await Promise.all([
    db.mission.findMany({
      where: { ...dansLePerimetre, statut: "A_DEMARRER" },
      orderBy: { demarragePrevuLe: "asc" },
      include: {
        candidat: { select: { id: true, prenom: true, nom: true } },
        compte: { select: { id: true, nom: true } },
        proprietaire: { select: { id: true, prenom: true, nom: true } },
      },
    }),
    db.mission.findMany({
      where: { ...dansLePerimetre, statut: "EN_COURS" },
      include: {
        candidat: { select: { id: true, prenom: true, nom: true } },
        compte: { select: { id: true, nom: true } },
        proprietaire: { select: { id: true, prenom: true, nom: true } },
        renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
      },
    }),
  ]);

  // 1. Démarrages en retard.
  const demarragesEnRetard = aDemarrer
    .filter((mission) => mission.demarrageReelLe === null && mission.demarragePrevuLe < maintenant)
    .map((mission) => ({
      ...mission,
      joursDeRetard: -joursAvant(mission.demarragePrevuLe, maintenant),
    }));

  // 2. Fins proches, du plus urgent au moins urgent.
  const finsProches = enCours
    .map((mission) => ({ mission, fin: finQuiFaitFoi(mission) }))
    .filter(
      (ligne): ligne is { mission: (typeof enCours)[number]; fin: Date } =>
        ligne.fin !== null && joursAvant(ligne.fin, maintenant) <= PREAVIS_FIN_JOURS,
    )
    .map(({ mission, fin }) => ({
      ...mission,
      fin,
      joursRestants: joursAvant(fin, maintenant),
      /**
       * Une mission déjà finie mais toujours « En cours » : la date est
       * passée et personne ne l'a close. À signaler, pas à masquer.
       */
      depassee: fin < maintenant,
    }))
    .sort((a, b) => a.joursRestants - b.joursRestants);

  // 3. Intercontrats.
  //
  // CALCULÉS SUR TOUTES LES MISSIONS, hors périmètre comprises (règle 19) :
  // l'intercontrat est une information RH, qui ne doit pas dépendre de qui
  // regarde. En revanche, on ne signale que les consultants du périmètre —
  // alerter sur quelqu'un qu'une autre équipe suit ne servirait à rien.
  const consultants = await db.candidat.findMany({
    where: {
      ...ACTIF,
      anonymiseLe: null,
      statut: "CONSULTANT",
      missions: { some: { ...ACTIF, ...filtrePerimetre(perimetre) } },
    },
    select: {
      id: true,
      prenom: true,
      nom: true,
      titre: true,
      missions: {
        where: { ...ACTIF, statut: { in: [...STATUTS_OCCUPANTS] } },
        select: {
          demarragePrevuLe: true,
          demarrageReelLe: true,
          finPrevueLe: true,
          finReelleLe: true,
          renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
        },
      },
    },
  });

  const intercontrats = consultants
    .map(({ missions, ...consultant }) => {
      const occupations = missions.map((mission) => ({
        debut: mission.demarrageReelLe ?? mission.demarragePrevuLe,
        fin: mission.finReelleLe ?? finQuiFaitFoi(mission),
      }));
      if (estOccupeLe(occupations, maintenant)) return null;

      const enCoursPeriode =
        calculerIntercontrats(occupations, maintenant).find((periode) => periode.fin === null) ??
        null;
      return { ...consultant, depuis: enCoursPeriode?.debut ?? null, jours: enCoursPeriode?.jours ?? null };
    })
    .filter((ligne): ligne is NonNullable<typeof ligne> => ligne !== null)
    .sort((a, b) => (b.jours ?? 0) - (a.jours ?? 0));

  return {
    demarragesEnRetard,
    finsProches,
    intercontrats,
    /** Pour afficher une pastille sans parcourir les trois listes. */
    total: demarragesEnRetard.length + finsProches.length + intercontrats.length,
  };
}
