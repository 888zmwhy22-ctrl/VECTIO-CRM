/**
 * =============================================================================
 *  Un seul taux d'intercontrat (19/12/2026, règle 21)
 * =============================================================================
 *  La tuile « Intercontrat » du tableau de bord (`lireChiffres`) et la carte
 *  « Toi » de la page Consultants (`lireTauxIntercontrat`) disent le MÊME
 *  taux, pour la même personne et le même périmètre. Définition unique :
 *  SALARIÉS seulement, et tout salarié sans mission EN COURS aujourd'hui est
 *  en intercontrat — une mission « à démarrer » signée ne l'en sort pas.
 *
 *  Décor : un Business Manager MISTRAL qui suit
 *    - un salarié en mission (D+ fait)       → pas en intercontrat ;
 *    - un salarié « à démarrer »             → en intercontrat ;
 *    - un salarié sans mission               → en intercontrat ;
 *    - un freelance sans mission (au TJM)    → hors du calcul.
 *  Soit 2 sur 3 salariés : 67 %.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { PORTEE_GROUPE } from "@/lib/entite";
import { tonDuTauxIntercontrat } from "@/lib/intercontrat";
import { lireTauxIntercontrat } from "@/lib/services/consultants";
import { lireChiffres } from "@/lib/services/pilotage";
import { contexteDUn, creerBesoinEnBase, creerUtilisateur, rattacherA, societesDe } from "../outils";

const MAINTENANT = new Date("2026-12-10T12:00:00");

async function decor() {
  const bm = await creerUtilisateur("MANAGER", { prenom: "Bastien" });
  await rattacherA(bm.id, "mistral");
  const compte = await db.compte.create({ data: { nom: "Boréa", entite: "mistral", proprietaireId: bm.id } });

  let rang = 0;
  const consultant = async (typeContrat = "SALARIE") => {
    rang += 1;
    return db.candidat.create({
      data: {
        prenom: "C",
        nom: `N${rang}`,
        cleNom: `c-n${rang}`,
        statut: "CONSULTANT",
        typeContrat,
        entite: "mistral",
        proprietaireId: bm.id,
        consultantDepuisLe: new Date("2026-01-05T00:00:00"),
      },
    });
  };
  const mission = async (candidatId: string, statut: "EN_COURS" | "A_DEMARRER") => {
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id, entite: "mistral" });
    await db.mission.create({
      data: {
        candidatId,
        compteId: compte.id,
        besoinId: besoin.id,
        proprietaireId: bm.id,
        entite: "mistral",
        statut,
        tjmVendu: 650,
        coutJournalier: 420,
        demarragePrevuLe: statut === "EN_COURS" ? new Date("2026-02-02T00:00:00") : new Date("2027-01-11T00:00:00"),
        demarrageReelLe: statut === "EN_COURS" ? new Date("2026-02-02T00:00:00") : null,
        finPrevueLe: new Date("2027-12-31T00:00:00"),
      },
    });
  };

  await mission((await consultant()).id, "EN_COURS");
  await mission((await consultant()).id, "A_DEMARRER");
  await consultant(); // salarié sans mission
  await consultant("FREELANCE"); // au TJM, sans mission

  return contexteDUn(bm, { societes: societesDe("mistral"), entite: "mistral" });
}

describe("un seul taux d'intercontrat", () => {
  it("la tuile du tableau de bord et la carte Consultants disent le même taux", async () => {
    const contexte = await decor();
    const carte = (await lireTauxIntercontrat(contexte, MAINTENANT))?.soi;
    for (const portee of [PORTEE_GROUPE, "mistral"] as const) {
      const tuile = await lireChiffres({ portee }, contexte, MAINTENANT);
      expect({ salaries: tuile.salaries, enIntercontrat: tuile.enIntercontrat, tauxIntercontrat: tuile.tauxIntercontrat }, portee).toEqual({
        salaries: carte?.salaries,
        enIntercontrat: carte?.enIntercontrat,
        tauxIntercontrat: carte?.tauxIntercontrat,
      });
    }
    expect(carte).toMatchObject({ salaries: 3, enIntercontrat: 2, tauxIntercontrat: 67 });
  });

  it("un freelance sans mission n'entre pas dans le calcul ; un salarié « à démarrer » compte", async () => {
    const contexte = await decor();
    const tuile = await lireChiffres({ portee: PORTEE_GROUPE }, contexte, MAINTENANT);
    // 4 consultants suivis, 3 salariés : le freelance n'est pas au dénominateur…
    expect(tuile.consultants).toBe(4);
    expect(tuile.salaries).toBe(3);
    // … et l'« à démarrer » est au numérateur avec le salarié sans mission.
    expect(tuile.enIntercontrat).toBe(2);
  });

  it("seuil de 15 % : au-delà, danger", async () => {
    const contexte = await decor();
    const tuile = await lireChiffres({ portee: PORTEE_GROUPE }, contexte, MAINTENANT);
    expect(tonDuTauxIntercontrat(tuile.tauxIntercontrat)).toBe("danger");
    expect(tonDuTauxIntercontrat(15)).toBe("neutre");
    expect(tonDuTauxIntercontrat(16)).toBe("danger");
  });
});
