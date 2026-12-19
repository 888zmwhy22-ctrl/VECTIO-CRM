/**
 * Tableau de bord du recrutement : entonnoir cumulé et taux de passage,
 * portée d'entité sur les positionnements, alertes (titre de séjour, besoins
 * sans candidat, disponibles sous 30 jours).
 */

import { describe, expect, it } from "vitest";
import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { calculerEntonnoir, lireTableauRecrutement } from "@/lib/services/tableau-recrutement";
import { ETAPES_RECRUTEMENT } from "@/lib/referentiels";
import { creerCandidatEnBase, creerCompte } from "../outils";

describe("entonnoir", () => {
  it("compte chaque candidat à toutes les étapes qu'il a franchies", () => {
    const entonnoir = calculerEntonnoir({ SOURCING: 6, EC1: 2, EC2: 1, PROPAL: 1 });

    expect(entonnoir.map((marche) => [marche.etape, marche.atteinte, marche.tauxDePassage])).toEqual([
      ["SOURCING", 10, null],
      ["EC1", 4, 40],
      ["EC2", 2, 50],
      // Rapportée à l'EC1, dernière marche obligatoire : l'EC2 est facultatif.
      ["PROPAL", 1, 25],
      ["RH_PLUS", 0, 0],
    ]);
  });

  it("ne compte pas l'EC2 d'un candidat passé d'EC1 directement en Propal", () => {
    const entonnoir = calculerEntonnoir({ EC1: 2, PROPAL: 2 }, undefined, { EC2: 1 });

    expect(entonnoir.map((marche) => [marche.etape, marche.atteinte, marche.tauxDePassage])).toEqual([
      ["SOURCING", 4, null],
      ["EC1", 4, 100],
      ["EC2", 1, 25],
      ["PROPAL", 2, 50],
      ["RH_PLUS", 0, 0],
    ]);
  });

  it("range à l'étape précédente un candidat resté en EC3 quand on n'en fait plus que deux", () => {
    const deuxNiveaux = ETAPES_RECRUTEMENT.filter((etape) => etape.valeur !== "EC3");
    const entonnoir = calculerEntonnoir({ EC3: 1 }, deuxNiveaux);

    expect(entonnoir.find((marche) => marche.etape === "EC2")?.atteinte).toBe(1);
    expect(entonnoir.find((marche) => marche.etape === "PROPAL")?.atteinte).toBe(0);
  });
});

describe("tableau de bord", () => {
  it("suit la portée pour les RT, et signale besoins sans candidat et titres de séjour", async () => {
    const maintenant = new Date();
    const compte = await creerCompte();
    const besoinMistral = await db.besoin.create({
      data: { titre: "Data Engineer", compteId: compte.id, entite: "mistral" },
    });
    const besoinConsulting = await db.besoin.create({
      data: { titre: "Chef de projet", compteId: compte.id, entite: "consulting" },
    });
    const candidat = await creerCandidatEnBase({
      autorisationTravail: "TITRE_SEJOUR",
      titreSejourJusquau: addDays(maintenant, 20),
      disponibleLe: addDays(maintenant, 10),
      statut: "EN_PROCESS",
    });
    await db.positionnement.create({ data: { besoinId: besoinMistral.id, candidatId: candidat.id } });

    const mistral = await lireTableauRecrutement({ portee: "mistral", maintenant });
    const consulting = await lireTableauRecrutement({ portee: "consulting", maintenant });
    const groupe = await lireTableauRecrutement({ portee: "groupe", maintenant });

    expect(mistral.indicateurs.rtEnCours).toBe(1);
    expect(consulting.indicateurs.rtEnCours).toBe(0);
    expect(groupe.indicateurs.rtEnCours).toBe(1);

    expect(mistral.besoinsSansCandidat.map((besoin) => besoin.id)).toEqual([]);
    expect(consulting.besoinsSansCandidat.map((besoin) => besoin.id)).toEqual([besoinConsulting.id]);

    // Plus d'alerte de titre de séjour (19/12/2026, retours de Sophie).
    expect(groupe).not.toHaveProperty("titresSejour");
    expect(groupe.disponibles.map((ligne) => ligne.id)).toEqual([candidat.id]);
  });

  it("ne propose pas un candidat opposé au démarchage parmi les disponibles", async () => {
    await creerCandidatEnBase({ optOut: true, disponibleLe: new Date(), statut: "EN_PROCESS" });

    const tableau = await lireTableauRecrutement({ portee: "groupe" });
    expect(tableau.disponibles).toEqual([]);
  });

  it("compte les motifs de no go", async () => {
    const candidat = await creerCandidatEnBase();
    await db.entretien.createMany({
      data: [
        { candidatId: candidat.id, niveau: 1, dateEntretien: new Date(), compteRendu: "—", avis: "NO_GO", motifNoGo: "PRETENTION" },
        { candidatId: candidat.id, niveau: 1, dateEntretien: new Date(), compteRendu: "—", avis: "NO_GO", motifNoGo: "PRETENTION" },
        { candidatId: candidat.id, niveau: 2, dateEntretien: new Date(), compteRendu: "—", avis: "NO_GO", motifNoGo: "TECHNIQUE" },
        { candidatId: candidat.id, niveau: 1, dateEntretien: new Date(), compteRendu: "—", avis: "GO" },
      ],
    });

    const tableau = await lireTableauRecrutement({ portee: "groupe" });
    expect(tableau.totalNoGo).toBe(3);
    expect(tableau.motifsNoGo.map((motif) => [motif.valeur, motif.nombre, motif.part])).toEqual([
      ["PRETENTION", 2, 67],
      ["TECHNIQUE", 1, 33],
    ]);
  });
});
