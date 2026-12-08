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

describe("lot J : le poste suit l'habilitation", () => {
  const AUJOURDHUI = new Date("2026-12-08T10:00:00");

  it("passer en Business Manager donne le variable du BM à partir du jour même ; le passé ne bouge pas", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const sabine = await creerUtilisateur("FOUNDER");
    // Un ancien poste, comme en recette : Directeur depuis janvier.
    await db.posteUtilisateur.create({ data: { utilisateurId: sabine.id, posteId: await idDuPoste("DIRECTEUR"), du: "2026-01-01" } });
    const bm = await db.habilitation.findUniqueOrThrow({ where: { code: "MANAGER" } });
    const { modifierUtilisateur } = await import("@/lib/services/utilisateurs");
    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: sabine.id } });

    attendreReussite(
      await modifierUtilisateur(
        sabine.id,
        { prenom: fiche.prenom, nom: fiche.nom, email: fiche.email, habilitationId: bm.id, actif: true },
        contexteDUn(louis),
        AUJOURDHUI,
      ),
    );
    const historique = (await historiquesDePostes([sabine.id])).get(sabine.id) ?? [];
    expect(historique.map((l) => [l.du, l.libelle])).toEqual([
      ["2026-01-01", "Directeur"],
      ["2026-12-08", "Business Manager"],
    ]);
    expect(posteEnVigueur(historique, "2026-11-30")).toBe(await idDuPoste("DIRECTEUR"));
    expect(await db.journalModification.count({ where: { objet: "POSTE_UTILISATEUR", objetId: historique[1].id } })).toBeGreaterThan(0);
  });

  it("redevenir Founder retire le variable ; garder la même habilitation n'écrit rien", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const inès = await creerUtilisateur("MANAGER");
    await db.posteUtilisateur.create({ data: { utilisateurId: inès.id, posteId: await idDuPoste("BUSINESS_MANAGER"), du: "2026-01-01" } });
    const { modifierUtilisateur } = await import("@/lib/services/utilisateurs");
    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: inès.id } });
    const base = { prenom: fiche.prenom, nom: fiche.nom, email: fiche.email, actif: true };

    attendreReussite(await modifierUtilisateur(inès.id, { ...base, habilitationId: fiche.habilitationId, intitulePoste: "BM senior" }, contexteDUn(louis), AUJOURDHUI));
    expect(await db.posteUtilisateur.count({ where: { utilisateurId: inès.id } })).toBe(1);

    const founder = await db.habilitation.findUniqueOrThrow({ where: { code: "FOUNDER" } });
    attendreReussite(await modifierUtilisateur(inès.id, { ...base, habilitationId: founder.id }, contexteDUn(louis), AUJOURDHUI));
    const historique = (await historiquesDePostes([inès.id])).get(inès.id) ?? [];
    expect(historique.at(-1)).toMatchObject({ du: "2026-12-08", posteId: null });
  });

  it("une invitation en Business Manager naît avec son poste ; un Founder sans", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER");
    const { inviterUtilisateur } = await import("@/lib/services/utilisateurs");
    const bm = await db.habilitation.findUniqueOrThrow({ where: { code: "MANAGER" } });
    const founder = await db.habilitation.findUniqueOrThrow({ where: { code: "FOUNDER" } });
    const invite = attendreReussite(
      await inviterUtilisateur({ email: `bm-${Date.now()}@vectio.test`, prenom: "Nour", nom: "B", habilitationId: bm.id, societes: ["mistral"] }, contexteDUn(louis), AUJOURDHUI),
    );
    expect((await historiquesDePostes([invite.id])).get(invite.id)?.map((l) => l.libelle)).toEqual(["Business Manager"]);
    const autre = attendreReussite(
      await inviterUtilisateur({ email: `f-${Date.now()}@vectio.test`, prenom: "Sabine", nom: "R", habilitationId: founder.id, societes: ["mistral"] }, contexteDUn(louis), AUJOURDHUI),
    );
    expect((await historiquesDePostes([autre.id])).get(autre.id) ?? []).toEqual([]);
  });
});
