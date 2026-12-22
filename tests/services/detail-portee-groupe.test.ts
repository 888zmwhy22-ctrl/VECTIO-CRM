/**
 * =============================================================================
 *  Le détail d'une case suit la portée « groupe », comme le tableau
 *  (correctif du 22/12/2026, règles 63 et 73)
 * =============================================================================
 *  Le défaut : un Founder en portée « groupe » voyait dans « Mon équipe » et
 *  dans la grille une personne d'un AUTRE arbre (Gaëtan, sous Sophie), mais
 *  la case de la grille « Détail par semaine » répondait « Cette personne
 *  n'est pas dans votre équipe » — elle ne lisait que la cascade directe.
 *  Dans les deux sens :
 *    - le Founder ouvre la case de la grille ET la case de « Mon équipe » de
 *      Gaëtan ;
 *    - une personne que la vue ne montre pas (désactivée) reste refusée ;
 *    - un manager sans portée « groupe » reste refusé hors de sa cascade.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clePeriode } from "@/lib/periodes";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerUtilisateur } from "../outils";

/** Un jeudi de novembre 2026. */
const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const SEMAINE = clePeriode(MAINTENANT, "SEMAINE");
const DANS_LA_SEMAINE = new Date(2026, 10, 10, 10);

/** Deux arbres : Fanny → Camille ; Sophie → Gaëtan (et un désactivé sous Sophie). */
async function deuxArbres() {
  const fanny = await creerUtilisateur("FOUNDER", { prenom: "Fanny" });
  const camille = await creerUtilisateur("MANAGER", { responsableId: fanny.id, prenom: "Camille" });
  const sophie = await creerUtilisateur("FOUNDER", { prenom: "Sophie" });
  const gaetan = await creerUtilisateur("MANAGER", { responsableId: sophie.id, prenom: "Gaëtan" });
  const parti = await creerUtilisateur("MANAGER", { responsableId: sophie.id, prenom: "Paul" });
  await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });
  const compte = await creerCompte(`Client ${Math.random()}`);
  for (const auteurId of [gaetan.id, parti.id]) {
    await db.activite.create({
      data: { type: "APPEL", sujet: "Cold call", dateActivite: DANS_LA_SEMAINE, etapeBusiness: "COLD_CALL", auteurId, compteId: compte.id },
    });
    await db.activite.create({
      data: {
        type: "RDV",
        sujet: "Premier rendez-vous",
        dateActivite: DANS_LA_SEMAINE,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "PRIS",
        rendezVousPrisLe: DANS_LA_SEMAINE,
        natureCompte: "PROSPECT",
        auteurId,
        compteId: compte.id,
      },
    });
  }
  return { fanny, camille, sophie, gaetan, parti };
}

const caseGrille = (lecteur: { id: string; code: string }, personneId: string) =>
  tableauDeBord.lireCaseTableauDeBord({ personneId, indicateur: "COLD_CALL", semaine: SEMAINE }, contexteDUn(lecteur), MAINTENANT);

const caseMonEquipe = (lecteur: { id: string; code: string }, personneId: string) =>
  tableauDeBord.lireDetailTableau(
    { periodicite: "SEMAINE", debutPeriode: SEMAINE, bloc: "BUSINESS", indicateur: "P_PLUS", personneId },
    contexteDUn(lecteur),
    MAINTENANT,
  );

describe("un Founder en portée « groupe » ouvre le détail de toute personne que la vue montre", () => {
  it("Gaëtan, d'un autre arbre : la grille le montre, sa case et sa case de « Mon équipe » s'ouvrent", async () => {
    const { fanny, gaetan } = await deuxArbres();

    // Le tableau le montre : dans « Mon équipe », et dans la grille quand on le regarde.
    const tableau = attendreReussite(
      await tableauDeBord.lireTableauDeBord({ periodicite: "SEMAINE", debutPeriode: SEMAINE }, contexteDUn(fanny), MAINTENANT),
    )!;
    expect(JSON.stringify(tableau)).toContain(gaetan.id);
    attendreReussite(
      await tableauDeBord.lireTableauDeBord(
        { periodicite: "SEMAINE", debutPeriode: SEMAINE, equipe: gaetan.id },
        contexteDUn(fanny),
        MAINTENANT,
      ),
    );

    const grille = attendreReussite(await caseGrille(fanny, gaetan.id))!;
    expect(grille.lignes).toHaveLength(1);
    const equipe = attendreReussite(await caseMonEquipe(fanny, gaetan.id))!;
    expect(equipe.total).toBe(1);
  });

  it("une personne que la vue ne montre pas (désactivée) reste refusée", async () => {
    const { fanny, parti } = await deuxArbres();
    expect(attendreEchec(await caseGrille(fanny, parti.id)).code).toBe("DROIT");
    expect(attendreEchec(await caseMonEquipe(fanny, parti.id)).code).toBe("DROIT");
  });

  it("un manager sans portée « groupe » reste refusé hors de sa cascade, et ouvre la sienne", async () => {
    const { fanny, camille, gaetan } = await deuxArbres();
    expect(attendreEchec(await caseGrille(camille, gaetan.id)).code).toBe("DROIT");
    expect(attendreEchec(await caseMonEquipe(camille, gaetan.id)).code).toBe("DROIT");
    // Fanny est au-dessus de Camille : pas dans sa cascade non plus.
    expect(attendreEchec(await caseGrille(camille, fanny.id)).code).toBe("DROIT");
    attendreReussite(await caseGrille(camille, camille.id));
  });
});
