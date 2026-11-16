/**
 * =============================================================================
 *  Lot « Variable » — les postes et le poste de chacun
 * =============================================================================
 *  Un poste dit comment on est payé ; il est daté et s'empile. Ces tests
 *  vérifient que l'historique se lit au bon jour, que personne ne fixe son
 *  propre poste, qu'un poste occupé ne s'archive pas, et que tout se lit au
 *  journal.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { periodesDePoste, posteEnVigueur, POSTES_INITIAUX } from "@/lib/postes";
import {
  changerArchivagePoste,
  creerPoste,
  fixerPosteUtilisateur,
  historiquesDePostes,
  listerPostes,
  modifierPoste,
} from "@/lib/services/postes";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

async function idDuPoste(code: string) {
  return (await db.poste.findUniqueOrThrow({ where: { code } })).id;
}

describe("le poste en vigueur un jour donné", () => {
  const historique = [
    { posteId: "bm", du: "2026-01-01" },
    { posteId: "bum", du: "2026-03-01" },
    { posteId: null, du: "2026-10-01" },
  ];

  it("retient la ligne la plus récente qui précède le jour", () => {
    expect(posteEnVigueur(historique, "2025-12-31")).toBeNull();
    expect(posteEnVigueur(historique, "2026-01-01")).toBe("bm");
    expect(posteEnVigueur(historique, "2026-02-28")).toBe("bm");
    expect(posteEnVigueur(historique, "2026-03-01")).toBe("bum");
    // « Sans variable » à partir du 1er octobre.
    expect(posteEnVigueur(historique, "2026-11-15")).toBeNull();
  });

  it("découpe l'historique en périodes jointives, la veille calculée sans fuseau", () => {
    expect(periodesDePoste(historique)).toEqual([
      { posteId: "bm", du: "2026-01-01", au: "2026-02-28" },
      { posteId: "bum", du: "2026-03-01", au: "2026-09-30" },
      { posteId: null, du: "2026-10-01", au: null },
    ]);
  });
});

describe("les postes, des données", () => {
  it("la migration crée les cinq postes de départ", async () => {
    const postes = await listerPostes();
    for (const initial of POSTES_INITIAUX) {
      expect(postes.some((poste) => poste.code === initial.code)).toBe(true);
    }
  });

  it("se créent, se renomment sans changer de code, et se journalisent", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    // Un code accentué est refusé : il est recopié au journal et ne change jamais.
    attendreEchec(await creerPoste({ code: "chargé_rh", libelle: "Chargé RH" }, contexteDUn(louis)));

    const cree = attendreReussite(await creerPoste({ code: "charge_rh", libelle: "Chargé RH" }, contexteDUn(louis)));
    attendreReussite(await modifierPoste(cree.id, { libelle: "Chargé de recrutement" }, contexteDUn(louis)));
    const relu = await db.poste.findUniqueOrThrow({ where: { id: cree.id } });
    expect(relu.code).toBe("CHARGE_RH");
    expect(relu.libelle).toBe("Chargé de recrutement");

    const journal = await db.journalModification.findMany({ where: { objet: "POSTE", objetId: cree.id } });
    expect(journal.map((ligne) => ligne.action)).toEqual(expect.arrayContaining(["CREATION", "MODIFICATION"]));
  });

  it("sont refusés à qui ne porte pas « gérer les postes et les barèmes »", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(await creerPoste({ code: "TEST", libelle: "Test" }, contexteDUn(bm)));
    expect(refus.code).toBe("DROIT");
  });
});

describe("le poste de chacun, daté", () => {
  it("s'empile : passer BUM le 1er mars garde les deux mois de BM", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const bm = await creerUtilisateur("MANAGER", { responsableId: louis.id });
    const contexte = contexteDUn(louis);
    const businessManager = await idDuPoste("BUSINESS_MANAGER");
    const bum = await idDuPoste("BUSINESS_UNIT_MANAGER");

    attendreReussite(await fixerPosteUtilisateur(bm.id, { posteId: businessManager, du: "2026-01-01" }, contexte));
    attendreReussite(await fixerPosteUtilisateur(bm.id, { posteId: bum, du: "2026-03-01" }, contexte));

    const historique = (await historiquesDePostes([bm.id])).get(bm.id) ?? [];
    expect(historique.map((ligne) => [ligne.du, ligne.libelle])).toEqual([
      ["2026-01-01", "Business Manager"],
      ["2026-03-01", "Business Unit Manager"],
    ]);

    // Redonner le même jour CORRIGE la ligne, sans en ajouter une.
    attendreReussite(await fixerPosteUtilisateur(bm.id, { posteId: businessManager, du: "2026-03-01" }, contexte));
    expect(await db.posteUtilisateur.count({ where: { utilisateurId: bm.id } })).toBe(2);
    const corrections = await db.journalModification.findMany({
      where: { objet: "POSTE_UTILISATEUR", champ: "posteId", action: "MODIFICATION", ancienneValeur: bum },
    });
    expect(corrections).toHaveLength(1);
  });

  it("refuse une date qui n'existe pas", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(
      await fixerPosteUtilisateur(bm.id, { posteId: await idDuPoste("ALTERNANT"), du: "2026-04-31" }, contexteDUn(louis)),
    );
    expect(refus.code).toBe("VALIDATION");
  });

  it("personne ne fixe son propre poste, sauf le COSMIC FOUNDER", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const diane = await creerUtilisateur("FOUNDER");
    // Diane reçoit la permission par une habilitation de test : c'est le
    // geste sur SOI qui est refusé, pas l'absence de droit.
    const contexteDiane = contexteDUn(diane, {
      habilitation: { id: "h", nom: "Test", portee: "GROUPE", permissions: new Set(["GERER_VARIABLES"]) },
    });
    const directeur = await idDuPoste("DIRECTEUR");
    const refus = attendreEchec(await fixerPosteUtilisateur(diane.id, { posteId: directeur, du: "2026-01-01" }, contexteDiane));
    expect(refus.code).toBe("DROIT");

    attendreReussite(await fixerPosteUtilisateur(louis.id, { posteId: directeur, du: "2026-01-01" }, contexteDUn(louis)));
  });

  it("un poste occupé ne s'archive pas ; libre, il s'archive et se restaure", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(louis);
    const poste = attendreReussite(await creerPoste({ code: "STAGIAIRE", libelle: "Stagiaire" }, contexte));
    attendreReussite(await fixerPosteUtilisateur(bm.id, { posteId: poste.id, du: "2026-01-01" }, contexte));

    expect(attendreEchec(await changerArchivagePoste(poste.id, true, contexte)).code).toBe("ETAT");

    attendreReussite(await fixerPosteUtilisateur(bm.id, { posteId: null, du: "2026-02-01" }, contexte));
    attendreReussite(await changerArchivagePoste(poste.id, true, contexte));
    expect((await listerPostes()).some((ligne) => ligne.id === poste.id)).toBe(false);
    // Un poste archivé ne s'attribue plus.
    attendreEchec(await fixerPosteUtilisateur(bm.id, { posteId: poste.id, du: "2026-03-01" }, contexte));
    attendreReussite(await changerArchivagePoste(poste.id, false, contexte));
  });
});
