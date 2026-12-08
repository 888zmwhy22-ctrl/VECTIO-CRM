/**
 * La moulinette TJM, côté service : la BASE du calcul suit la règle 19 — le
 * salaire d'un consultant ne sert qu'à qui le voit, les autres calculent sur
 * la proposition ou la prétention, et on le leur dit.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { lireBaseMoulinette, lireParametresMoulinette } from "@/lib/services/moulinette";
import { attendreEchec, attendreReussite, contexteDUn, contexteDuCodeAvec, creerCandidatEnBase, creerUtilisateur, porteLeNombre } from "../outils";

async function parametres() {
  await db.parametresFinanciers.deleteMany();
  await db.parametresFinanciers.create({
    data: {
      dateEffet: "2026-01-01",
      tauxChargesCentiemes: 5_000,
      tauxStructureCentiemes: 2_000,
      joursFacturablesParAn: 216,
      ticketsRestaurantCentimesParJour: 720,
      transportCentimesParMois: 9_080,
    },
  });
}

describe("les paramètres de la moulinette", () => {
  it("sont ceux en vigueur, avec les objectifs de marge de Louis par défaut", async () => {
    await parametres();
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const lus = attendreReussite(await lireParametresMoulinette(contexteDUn(recruteur), new Date(2026, 11, 3)));
    expect(lus).toMatchObject({
      transportCentimesParMois: 9_080,
      moisDeSalaireCentiemes: 1_200,
      objectifMargeSalarieCentiemes: 4_000,
      objectifMargeFreelanceCentiemes: 2_500,
    });
  });
});

describe("la base de calcul d'une personne", () => {
  it("le salaire d'un consultant pour qui le voit, tracé comme une consultation de salaire", async () => {
    await parametres();
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const consultant = await creerCandidatEnBase({ proprietaireId: founder.id });
    await db.candidat.update({
      where: { id: consultant.id },
      data: { typeContrat: "SALARIE", salaireAnnuelCentimes: 5_000_000, pretentionSalaireCentimes: 4_500_000 },
    });

    const base = attendreReussite(await lireBaseMoulinette(consultant.id, contexteDUn(founder)));
    expect(base).toMatchObject({ paiement: "SALAIRE", base: { origine: "SALAIRE", centimes: 5_000_000 }, salaireReserve: false });
    const traces = await db.journalModification.count({
      where: { objetId: consultant.id, action: "CONSULTATION_SALAIRE", auteurId: founder.id },
    });
    expect(traces).toBe(1);
  });

  it("la prétention pour qui ne voit pas les coûts, en le disant", async () => {
    await parametres();
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const recruteur = await creerUtilisateur("RECRUTEUR", { responsableId: founder.id });
    const consultant = await creerCandidatEnBase({ proprietaireId: recruteur.id });
    await db.candidat.update({
      where: { id: consultant.id },
      data: { typeContrat: "SALARIE", salaireAnnuelCentimes: 5_000_000, pretentionSalaireCentimes: 4_500_000 },
    });

    // Lot 15 : la prétention d'un candidat EN RECRUTEMENT se lit avec
    // « Voir les rémunérations en recrutement ».
    const base = attendreReussite(
      await lireBaseMoulinette(
        consultant.id,
        contexteDUn(recruteur, contexteDuCodeAvec("RECRUTEUR", "VOIR_REMUNERATIONS_RECRUTEMENT")),
      ),
    );
    expect(base).toMatchObject({ base: { origine: "PRETENTION", centimes: 4_500_000 }, salaireReserve: true });
    expect(porteLeNombre(base, 5_000_000)).toBe(false);

    // Sans cette case, ni salaire ni prétention : aucune base, et rien ne fuit.
    const sansCase = attendreReussite(await lireBaseMoulinette(consultant.id, contexteDUn(recruteur)));
    expect(sansCase).toMatchObject({ base: null });
    expect(porteLeNombre(sansCase, 4_500_000)).toBe(false);
  });

  it("le TJM proposé d'un freelance, sinon sa prétention", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const freelance = await creerCandidatEnBase({ proprietaireId: founder.id });
    await db.candidat.update({ where: { id: freelance.id }, data: { typeContrat: "FREELANCE", pretentionTjm: 520 } });
    const avant = attendreReussite(await lireBaseMoulinette(freelance.id, contexteDUn(founder)));
    expect(avant).toMatchObject({ paiement: "TJM", base: { origine: "TJM_PRETENTION", centimes: 52_000 } });

    await db.candidat.update({ where: { id: freelance.id }, data: { propositionContrat: "FREELANCE", propositionTjm: 550 } });
    const apres = attendreReussite(await lireBaseMoulinette(freelance.id, contexteDUn(founder)));
    expect(apres).toMatchObject({ base: { origine: "TJM_PROPOSE", centimes: 55_000 } });
  });

  it("une fiche qui n'existe pas est introuvable", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    expect(attendreEchec(await lireBaseMoulinette("inexistant", contexteDUn(founder))).code).toBe("INTROUVABLE");
  });
});
