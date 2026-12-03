/**
 * Corrections terrain V1, point 4 : les paramètres financiers et le coût
 * journalier qu'on en tire.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  coutJournalierDe,
  coutJournalierSalarie,
  parametresEnVigueur,
  parametresPourLeMois,
  type ParametresCout,
} from "@/lib/cout-employeur";
import {
  enregistrerParametresFinanciers,
  listerParametresFinanciers,
  parametresFinanciersAu,
} from "@/lib/services/parametres-financiers";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

const PARAMETRES: ParametresCout = {
  dateEffet: "2026-01-01",
  tauxChargesCentiemes: 4500,
  tauxStructureCentiemes: 1000,
  joursFacturablesParAn: 226,
  ticketsRestaurantCentimesParJour: 600,
  transportCentimesParJour: 400,
  mutuelleCentimesParJour: 0,
  transportCentimesParMois: 0,
};

describe("le coût journalier, pur", () => {
  it("salaire chargé, structure, jours facturables, puis frais par jour", () => {
    const cout = coutJournalierSalarie(4_500_000, PARAMETRES);
    expect(cout).toMatchObject({
      connu: true,
      origine: "SALAIRE",
      centimes: 32_759,
      detail: { coutChargeCentimes: 6_525_000, coutCompletCentimes: 7_177_500, joursFacturables: 226, fraisParJourCentimes: 1000 },
    });
  });

  it("dit pourquoi il ne sait pas, plutôt que de compter zéro", () => {
    expect(coutJournalierSalarie(null, PARAMETRES)).toEqual({ connu: false, raison: "SALAIRE_INCONNU" });
    expect(coutJournalierSalarie(4_500_000, null)).toEqual({ connu: false, raison: "PARAMETRES_ABSENTS" });
  });

  it("un freelance coûte son TJM d'achat, un salarié son salaire", () => {
    const personne = { typeContrat: null, salaireAnnuelCentimes: 4_500_000, propositionTjm: 500 };
    expect(coutJournalierDe({ ...personne, propositionContrat: "FREELANCE" }, PARAMETRES)).toEqual({
      connu: true,
      origine: "TJM_ACHAT",
      centimes: 50_000,
    });
    expect(coutJournalierDe({ ...personne, propositionContrat: "SALARIE" }, PARAMETRES)).toMatchObject({ centimes: 32_759 });
  });

  it("pour le variable, la PREMIÈRE version vaut aussi pour les mois qui la précèdent (02/12/2026)", () => {
    const versions = [{ ...PARAMETRES, dateEffet: "2026-12-02" }, { ...PARAMETRES, dateEffet: "2027-03-01", tauxChargesCentiemes: 4700 }];
    // Novembre précède toute version : il prend la première.
    expect(parametresPourLeMois(versions, "2026-11-01")?.dateEffet).toBe("2026-12-02");
    // Une version suivante ne remonte jamais avant sa date.
    expect(parametresPourLeMois(versions, "2027-02-01")?.dateEffet).toBe("2026-12-02");
    expect(parametresPourLeMois(versions, "2027-03-01")?.tauxChargesCentiemes).toBe(4700);
    // Aujourd'hui, en revanche, une version de demain n'est pas « en vigueur ».
    expect(parametresEnVigueur(versions, "2026-11-01")).toBeNull();
    expect(parametresPourLeMois([], "2026-11-01")).toBeNull();
  });

  it("prend la version en vigueur à une date, jamais une version à venir", () => {
    const versions = [PARAMETRES, { ...PARAMETRES, dateEffet: "2027-01-01", tauxChargesCentiemes: 4600 }];
    expect(parametresEnVigueur(versions, "2026-12-31")?.tauxChargesCentiemes).toBe(4500);
    expect(parametresEnVigueur(versions, "2027-01-01")?.tauxChargesCentiemes).toBe(4600);
    expect(parametresEnVigueur(versions, "2025-12-31")).toBeNull();
  });
});

describe("les versions des paramètres", () => {
  const SAISIE = {
    dateEffet: "2026-12-01",
    tauxCharges: "45",
    tauxStructure: "10",
    joursFacturablesParAn: "226",
    ticketsRestaurant: "6",
    transport: "4",
    mutuelle: "",
  };
  const maintenant = new Date("2026-11-26T10:00:00");

  it("sont réservées aux Founders", async () => {
    const manager = await creerUtilisateur("MANAGER");
    expect(attendreEchec(await enregistrerParametresFinanciers(SAISIE, contexteDUn(manager), maintenant)).code).toBe("DROIT");
    expect(attendreEchec(await listerParametresFinanciers(contexteDUn(manager), maintenant)).code).toBe("DROIT");

    const founder = await creerUtilisateur("FOUNDER");
    const version = attendreReussite(await enregistrerParametresFinanciers(SAISIE, contexteDUn(founder), maintenant));
    expect([version.tauxChargesCentiemes, version.ticketsRestaurantCentimesParJour, version.mutuelleCentimesParJour]).toEqual([
      4500, 600, 0,
    ]);
  });

  // Décision de Louis du 03/12/2026 : les jours facturables se SAISISSENT,
  // ils ne se déduisent plus des jours ouvrés moins les congés et RTT.
  it("prennent les jours facturables tels qu'ils sont saisis", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const version = attendreReussite(
      await enregistrerParametresFinanciers({ ...SAISIE, joursFacturablesParAn: "209" }, contexteDUn(founder), maintenant),
    );
    expect(version.joursFacturablesParAn).toBe(209);
    expect(version.joursOuvresParAn).toBeNull();
    expect(version.joursCongesParAn).toBeNull();
    const cout = coutJournalierSalarie(4_500_000, version);
    expect(cout.connu && cout.origine === "SALAIRE" && cout.detail.joursFacturables).toBe(209);

    for (const valeur of ["", "0", "400", "deux cents"]) {
      const refus = attendreEchec(
        await enregistrerParametresFinanciers({ ...SAISIE, joursFacturablesParAn: valeur }, contexteDUn(founder), maintenant),
      );
      expect(refus.code, valeur).toBe("VALIDATION");
    }
  });

  it("ne changent jamais le passé", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const refus = attendreEchec(
      await enregistrerParametresFinanciers({ ...SAISIE, dateEffet: "2026-11-25" }, contexteDUn(founder), maintenant),
    );
    expect(refus.message).toContain("ne change jamais le passé");
  });

  it("une version à venir se corrige à sa date, et le journal le dit", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const premiere = attendreReussite(await enregistrerParametresFinanciers(SAISIE, contexteDUn(founder), maintenant));
    const corrigee = attendreReussite(
      await enregistrerParametresFinanciers({ ...SAISIE, tauxCharges: "46,5" }, contexteDUn(founder), maintenant),
    );
    expect(corrigee.id).toBe(premiere.id);
    expect(corrigee.tauxChargesCentiemes).toBe(4650);

    const journal = await db.journalModification.findMany({
      where: { objet: "PARAMETRES_FINANCIERS", objetId: premiere.id, champ: "tauxChargesCentiemes" },
    });
    expect(journal.map((ligne) => ligne.nouvelleValeur)).toEqual(expect.arrayContaining(["4500", "4650"]));
    expect(await parametresFinanciersAu(new Date("2026-12-02T10:00:00"))).toMatchObject({ tauxChargesCentiemes: 4650 });
  });
});
