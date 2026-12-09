/**
 * =============================================================================
 *  Lot 17 — l'espace Finance : saisir sans Qonto ni Payfit, lire prévu et réel
 * =============================================================================
 *  Décisions de Louis du 07/12/2026 :
 *    - CRA, factures et charges se saisissent par les Founders seuls
 *      (`SAISIR_FINANCE`), dans les MÊMES tables que les connexions ;
 *    - Qonto, allumé, ne fait que cocher « réglée » sur la facture de même
 *      numéro : aucune facture en double, un écart de montant nommé ;
 *    - le Groupe est la SOMME de ses sociétés ;
 *    - un coût inconnu n'est jamais compté zéro, et l'EBITDA qui en
 *      découlerait n'est pas calculé.
 * =============================================================================
 */

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import {
  chargesAuProrata,
  previsionMensuelle,
  previsionSurPeriodes,
  resultatsExploitation,
  hnoDuMois,
  sommeConnue,
} from "@/lib/finance";
import { finDecalee, libellePlage, lireDateFin, lirePlage, lireVue, periodesFinance } from "@/lib/periodes-finance";
import { numeroNormalise, peutSaisirFinance } from "@/lib/services/finance-acces";
import { ajouterPosteCharge, lireChargesDuMois } from "@/lib/services/charges";
import { saisirCharges } from "../charges-de-test";
import { synchroniserFinance, type ExportFinancier } from "@/lib/services/finance-synchro";
import { consulterChiffresFinanciers, lireCaEstime, lireEspaceFinance, SOCIETE_GROUPE } from "@/lib/services/pilotage";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  societesDe,
} from "../outils";


const fondateur = async () => {
  const moi = await creerUtilisateur("COSMIC_FOUNDER");
  return contexteDe(moi.id);
};

async function missionDeTest(options: { entite?: string; coutJournalier?: number | null; tjmVendu?: number } = {}) {
  const compte = await creerCompte(`Client ${Math.random().toString(36).slice(2, 7)}`);
  const candidat = await creerCandidatEnBase({});
  // Un consultant : c'est par ce statut que les chiffres le retiennent.
  await db.candidat.update({ where: { id: candidat.id }, data: { statut: "CONSULTANT" } });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, entite: options.entite ?? "mistral" });
  const porteur = await creerUtilisateur("MANAGER");
  return creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    entite: options.entite ?? "mistral",
    tjmVendu: options.tjmVendu ?? 600,
    coutJournalier: options.coutJournalier === undefined ? 400 : options.coutJournalier,
    demarragePrevuLe: new Date("2026-01-05T00:00:00"),
    finPrevueLe: new Date("2026-12-31T00:00:00"),
  });
}

describe("le calcul, sans base", () => {
  it("EBITDA = marge − charges ; EBIT = EBITDA − amortissements ; un inconnu reste inconnu", () => {
    const charges = { chargesExploitationCentimes: 300_000, amortissementsCentimes: 50_000 };
    expect(resultatsExploitation(1_000_000, charges)).toEqual({ ebitdaCentimes: 700_000, ebitCentimes: 650_000 });
    expect(resultatsExploitation(null, charges)).toEqual({ ebitdaCentimes: null, ebitCentimes: null });
    expect(resultatsExploitation(1_000_000, null)).toEqual({ ebitdaCentimes: null, ebitCentimes: null });
    expect(resultatsExploitation(1_000_000, { ...charges, amortissementsCentimes: null })).toEqual({
      ebitdaCentimes: 700_000,
      ebitCentimes: null,
    });
    expect(sommeConnue([1, 2, 3])).toBe(6);
    expect(sommeConnue([1, null, 3])).toBeNull();
  });

  it("les HNO d'un mois s'ajoutent au CA et au coût estimés de ce mois seulement (lot A)", () => {
    const hnoMensuels = [{ mois: "2026-03", factureEnPlusCentimes: 40_000, payeEnPlusCentimes: 25_000 }];
    expect(hnoDuMois(hnoMensuels, "2026-03")).toEqual({ vente: 40_000, achat: 25_000 });
    expect(hnoDuMois(hnoMensuels, "2026-04")).toEqual({ vente: 0, achat: 0 });
    const mission = {
      id: "m",
      compteId: "c",
      statut: "EN_COURS",
      tjmVendu: 500,
      coutJournalier: 300,
      demarragePrevuLe: new Date(2026, 0, 5),
      demarrageReelLe: new Date(2026, 0, 5),
      finPrevueLe: new Date(2026, 11, 31),
      finReelleLe: null,
      renouvellements: [],
    };
    const sans = previsionMensuelle([mission], 2026);
    const avec = previsionMensuelle([{ ...mission, hnoMensuels }], 2026);
    // Mars : 400 € de CA en plus, 400 − 250 = 150 € de marge en plus.
    expect(avec.mois[2].caCentimes - sans.mois[2].caCentimes).toBe(40_000);
    expect(avec.mois[2].margeCentimes - sans.mois[2].margeCentimes).toBe(15_000);
    // Avril ne bouge pas.
    expect(avec.mois[3]).toEqual(sans.mois[3]);
  });

  it("les charges se répartissent au prorata des jours ouvrés ; un mois vide reprend le dernier saisi", () => {
    const saisies = new Map([["2026-03" as const, { chargesExploitationCentimes: 220_000, amortissementsCentimes: 22_000 }]]);
    // Une semaine de mars (5 jours ouvrés sur 22).
    expect(chargesAuProrata(saisies, new Date(2026, 2, 16), new Date(2026, 2, 22, 23, 59))).toEqual({
      charges: { chargesExploitationCentimes: 50_000, amortissementsCentimes: 5_000 },
      proposees: false,
    });
    // Avril entier, sans saisie : celles de mars, « proposées ».
    expect(chargesAuProrata(saisies, new Date(2026, 3, 1), new Date(2026, 3, 30, 23, 59))).toEqual({
      charges: { chargesExploitationCentimes: 220_000, amortissementsCentimes: 22_000 },
      proposees: true,
    });
    // Février, avant toute saisie : inconnu, jamais zéro.
    expect(chargesAuProrata(saisies, new Date(2026, 1, 1), new Date(2026, 1, 28, 23, 59)).charges.chargesExploitationCentimes).toBeNull();
  });

  it("un numéro de facture se compare sans casse ni espaces", () => {
    expect(numeroNormalise(" fa-2026 12 ")).toBe(numeroNormalise("FA-202612"));
  });
});

describe("les périodes, sans base", () => {
  it("les N périodes qui finissent par celle de la date, semaines du lundi au dimanche", () => {
    const semaines = periodesFinance("SEMAINE", 2, new Date(2026, 11, 7));
    expect(semaines.map((p) => p.cle)).toEqual(["2026-S49", "2026-S50"]);
    expect(semaines[1].du).toEqual(new Date(2026, 11, 7));
    expect(semaines[1].au).toEqual(new Date(2026, 11, 13, 23, 59, 59, 999));
    const mois = periodesFinance("MOIS", 12, new Date(2026, 11, 7));
    expect(mois[0].cle).toBe("2026-01");
    expect(mois[11].cle).toBe("2026-12");
    // Le 31 mars au soir appartient à mars, heure d'été comprise.
    expect(mois[2].au).toEqual(new Date(2026, 2, 31, 23, 59, 59, 999));
    expect(periodesFinance("SEMESTRE", 2, new Date(2026, 7, 1)).map((p) => p.cle)).toEqual(["2026-S1", "2026-S2"]);
    expect(periodesFinance("ANNEE", 3, new Date(2026, 0, 1)).map((p) => p.cle)).toEqual(["2024", "2025", "2026"]);
    // La semaine du 1er janvier 2027 (un vendredi) est la 53e de 2026.
    expect(periodesFinance("SEMAINE", 1, new Date(2027, 0, 1))[0].cle).toBe("2026-S53");
  });

  it("← → décalent d'une plage entière ; l'adresse se lit sans rien inventer", () => {
    expect(finDecalee("MOIS", 12, new Date(2026, 11, 7), -1)).toEqual(new Date(2025, 11, 1));
    expect(finDecalee("JOUR", 7, new Date(2026, 2, 30), 1)).toEqual(new Date(2026, 3, 6));
    expect(libellePlage("MOIS", 12, true)).toBe("12 derniers mois");
    expect(libellePlage("SEMAINE", 13, true)).toBe("13 dernières semaines");
    expect(libellePlage("MOIS", 12, false)).toBe("12 mois");
    expect(lireVue("n'importe quoi")).toBe("MOIS");
    expect(lirePlage("MOIS", "7")).toBe(12);
    expect(lirePlage("JOUR", "31")).toBe(31);
    expect(lireDateFin("2026-02-30")).toBeNull();
  });

  it("le prévu par périodes retombe sur le prévu mensuel", async () => {
    const mission = await missionDeTest();
    const missions = [{ ...mission, statut: "EN_COURS" }] as unknown as Parameters<typeof previsionMensuelle>[0];
    const mensuel = previsionMensuelle(missions, 2026);
    const parTrimestre = previsionSurPeriodes(missions, periodesFinance("TRIMESTRE", 4, new Date(2026, 11, 1)));
    expect(parTrimestre.periodes.reduce((n, p) => n + p.caCentimes, 0)).toBe(mensuel.caCentimes);
    expect(parTrimestre.periodes[0].caCentimes).toBe(mensuel.mois.slice(0, 3).reduce((n, m) => n + m.caCentimes, 0));
  });
});

describe("qui saisit", () => {
  it("SAISIR_FINANCE n'est livrée qu'aux deux Founders, dans le code comme en base", async () => {
    for (const habilitation of HABILITATIONS_INITIALES) {
      const porte = habilitation.permissions.includes("SAISIR_FINANCE");
      // Et Admin CRM, qui porte tout le catalogue (règle 61).
      expect(porte, habilitation.code).toBe(["COSMIC_FOUNDER", "ADMIN_CRM", "FOUNDER"].includes(habilitation.code));
    }
    const lignes = await db.permissionHabilitation.findMany({
      where: { permission: "SAISIR_FINANCE", habilitation: { code: { not: null } } },
      select: { habilitation: { select: { code: true } } },
    });
    expect(new Set(lignes.map((ligne) => ligne.habilitation.code))).toEqual(new Set(["COSMIC_FOUNDER", "ADMIN_CRM", "FOUNDER"]));
  });

});

/** Un export Qonto déposé, comme l'écran de synchronisation le remet au service. */
async function exportQonto(lignes: (string | number)[][]): Promise<ExportFinancier> {
  const classeur = new ExcelJS.Workbook();
  const feuille = classeur.addWorksheet("Export");
  feuille.addRow(["Numéro de facture", "Client", "Date d'émission", "Échéance", "Statut", "Date de paiement", "Intitulé", "Quantité", "Prix unitaire"]);
  for (const ligne of lignes) feuille.addRow(ligne);
  const brut = (await classeur.xlsx.writeBuffer()) as unknown as Buffer;
  const contenu = brut.buffer.slice(brut.byteOffset, brut.byteOffset + brut.byteLength) as ArrayBuffer;
  return { outil: "QONTO", nom: "export.xlsx", tailleOctets: contenu.byteLength, contenu };
}

describe("Qonto allumé un jour", () => {
  it("coche « réglée » sur la facture saisie de même numéro, sans en créer une seconde, et nomme un écart de montant", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest();
    // Une facture saisie avant le lot 0 (la saisie n'existe plus) : elle reste en base.
    const { id } = await db.factureClient.create({
      data: {
        numero: "F-777",
        missionId: mission.id,
        compteId: mission.compteId,
        montantHtCentimes: 1_200_000,
        montantTtcCentimes: 1_440_000,
        emiseLe: new Date("2026-10-15T00:00:00"),
        echeanceLe: new Date("2026-11-30T00:00:00"),
        statut: "EMISE",
        sourceExterne: "SAISIE",
        sourceExterneId: "saisie:facture:F-777",
        synchroniseLe: new Date(),
      },
    });

    const bilan = attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", du: "2026-10-01", au: "2026-10-31" },
        contexte,
        // 20 jours × 610 € = 12 200 € HT : un écart de 200 € avec la saisie.
        await exportQonto([["f-777 ", "Client", "2026-10-15", "2026-11-30", "paid", "2026-11-20", "Prestation", "20", "610"]]),
      ),
    );

    expect(await db.factureClient.count()).toBe(1);
    const facture = await db.factureClient.findUniqueOrThrow({ where: { id } });
    expect(facture).toMatchObject({ statut: "PAYEE", reglementSource: "QONTO", sourceExterne: "SAISIE" });
    expect(facture.payeeLe).not.toBeNull();
    // La saisie n'est pas remplacée : l'écart est NOMMÉ.
    expect(facture.montantHtCentimes).toBe(1_200_000);
    expect(bilan.ecartees.some((ligne) => ligne.motif.includes("montant différent"))).toBe(true);

  });
});

describe("les charges mensuelles", () => {
  it("se LISENT en « voir comme » un Founder (la page tombait en 404), mais ne s'y écrivent pas", async () => {
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const founder = await creerUtilisateur("FOUNDER");
    const vu = contexteDe(founder.id, { observateur: { utilisateurId: moi.id, prenom: "L", nom: "D", depuisLe: new Date() } });
    attendreReussite(await lireChargesDuMois({ entite: "mistral", mois: "2026-02" }, vu));
    expect(peutSaisirFinance(vu)).toBe(false);
    expect(peutSaisirFinance(contexteDe(founder.id))).toBe(true);
    attendreEchec(await ajouterPosteCharge({ entite: "mistral", libelle: "Loyer", type: "EXPLOITATION" }, vu));
    expect(await db.posteCharge.count()).toBe(0);
  });

  it("restent fermées à qui ne voit pas la finance", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(
      await lireChargesDuMois({ entite: "mistral", mois: "2026-02" }, contexteDe(manager.id, { habilitation: { id: "x", nom: "x", permissions: new Set(), portee: "SOI" } })),
    );
    expect(refus.code).toBe("INTROUVABLE");
  });
});

describe("l'espace Finance", () => {
  const MARS_CLOS = new Date("2026-04-15T12:00:00");
  /** L'ancienne vue de l'espace : les douze mois de 2026. */
  const ANNEE_2026 = { vue: "MOIS", plage: "12", fin: "2026-12-15" };

  it("le Groupe est la somme de ses sociétés, mois par mois", async () => {
    // Deux sociétés seulement : une société sans charges saisies rendrait,
    // à juste titre, l'EBITDA du Groupe inconnu.
    const contexte = { ...(await fondateur()), societes: societesDe("mistral", "consulting") };
    await missionDeTest({ entite: "mistral", tjmVendu: 600 });
    await missionDeTest({ entite: "consulting", tjmVendu: 800 });
    attendreReussite(await saisirCharges({ entite: "mistral", mois: "2026-03", chargesExploitation: "1000", amortissements: "100" }, contexte));
    attendreReussite(await saisirCharges({ entite: "consulting", mois: "2026-03", chargesExploitation: "2000", amortissements: "200" }, contexte));

    const lire = async (societe: string) =>
      attendreReussite(await lireEspaceFinance({ societe, ...ANNEE_2026 }, contexte, MARS_CLOS));
    const [groupe, mistral, consulting] = await Promise.all([lire(SOCIETE_GROUPE), lire("mistral"), lire("consulting")]);

    for (let i = 0; i < 12; i += 1) {
      expect(groupe.periodes[i].caPrevuCentimes).toBe(mistral.periodes[i].caPrevuCentimes + consulting.periodes[i].caPrevuCentimes);
      expect(groupe.periodes[i].margePrevueCentimes).toBe(mistral.periodes[i].margePrevueCentimes + consulting.periodes[i].margePrevueCentimes);
    }
    expect(groupe.periodes[2].caPrevuCentimes).toBeGreaterThan(0);
    // EBITDA prévu de mars = marge prévue − charges, et le Groupe en est la somme.
    expect(mistral.periodes[2].ebitdaPrevuCentimes).toBe(mistral.periodes[2].margePrevueCentimes - 100_000);
    expect(groupe.periodes[2].ebitdaPrevuCentimes).toBe(
      (mistral.periodes[2].ebitdaPrevuCentimes ?? 0) + (consulting.periodes[2].ebitdaPrevuCentimes ?? 0),
    );
    expect(groupe.periodes[2].ebitPrevuCentimes).toBe((groupe.periodes[2].ebitdaPrevuCentimes ?? 0) - 30_000);
    // Avril n'a pas de charges : celles de mars sont REPRISES, et l'écran le dit.
    expect(mistral.periodes[3].ebitdaPrevuCentimes).toBe(mistral.periodes[3].margePrevueCentimes - 100_000);
    expect(mistral.periodes[3].chargesPrevuesProposees).toBe(true);
    // Janvier n'a aucun mois saisi avant lui : pas d'EBITDA, jamais un zéro.
    expect(groupe.periodes[0].ebitdaPrevuCentimes).toBeNull();
  });

  it("un coût inconnu n'est jamais compté zéro : marge prévue incomplète, pas d'EBITDA prévu", async () => {
    const contexte = await fondateur();
    await missionDeTest({ entite: "mistral", coutJournalier: null });
    attendreReussite(await saisirCharges({ entite: "mistral", mois: "2026-03", chargesExploitation: "1000" }, contexte));
    const espace = attendreReussite(await lireEspaceFinance({ societe: "mistral", ...ANNEE_2026 }, contexte, MARS_CLOS));
    expect(espace.periodes[2].margePrevueComplete).toBe(false);
    expect(espace.periodes[2].ebitdaPrevuCentimes).toBeNull();
  });

  it("un trimestre est la somme de ses mois ; un mois sans charges reprend le dernier mois saisi", async () => {
    const contexte = await fondateur();
    await missionDeTest({ entite: "mistral" });
    for (const mois of ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"]) {
      attendreReussite(await saisirCharges({ entite: "mistral", mois, chargesExploitation: "1000", amortissements: "100" }, contexte));
    }
    const [mois, trimestres] = await Promise.all([
      lireEspaceFinance({ societe: "mistral", ...ANNEE_2026 }, contexte, MARS_CLOS).then(attendreReussite),
      lireEspaceFinance({ societe: "mistral", vue: "TRIMESTRE", plage: "4", fin: "2026-12-15" }, contexte, MARS_CLOS).then(attendreReussite),
    ]);
    expect(trimestres.periodes.map((p) => p.cle)).toEqual(["2026-T1", "2026-T2", "2026-T3", "2026-T4"]);
    const somme = (de: number, a: number, cle: "caPrevuCentimes" | "margePrevueCentimes") =>
      mois.periodes.slice(de, a).reduce((n, p) => n + p[cle], 0);
    expect(trimestres.periodes[0].caPrevuCentimes).toBe(somme(0, 3, "caPrevuCentimes"));
    expect(trimestres.periodes[1].margePrevueCentimes).toBe(somme(3, 6, "margePrevueCentimes"));
    expect(trimestres.periodes[0].ebitdaPrevuCentimes).toBe(somme(0, 3, "margePrevueCentimes") - 300_000);
    // Juin n'a pas de charges : il reprend celles de mai, et le trimestre le dit.
    expect(trimestres.periodes[1].ebitdaPrevuCentimes).toBe(somme(3, 6, "margePrevueCentimes") - 300_000);
    expect(trimestres.periodes[1].chargesPrevuesProposees).toBe(true);
    expect(trimestres.periodes[0].chargesPrevuesProposees).toBe(false);
    expect(trimestres.total.caPrevuCentimes).toBe(mois.total.caPrevuCentimes);
  });

  it("en semaine, tout se lit : l'estimé (CRA théorique) jusqu'à aujourd'hui, les charges au prorata", async () => {
    const contexte = await fondateur();
    await missionDeTest({ entite: "mistral" });
    // Mars 2026 : 22 jours ouvrés, aucun férié.
    attendreReussite(await saisirCharges({ entite: "mistral", mois: "2026-03", chargesExploitation: "2200" }, contexte));
    const espace = attendreReussite(
      await lireEspaceFinance({ societe: "mistral", vue: "SEMAINE", plage: "4", fin: "2026-03-20" }, contexte, MARS_CLOS),
    );
    expect(espace.periodes).toHaveLength(4);
    const semaine = espace.periodes[3];
    // Une semaine pleine de mission : cinq jours ouvrés × 600 €, marge 5 × 200 €.
    expect(semaine.caPrevuCentimes).toBe(5 * 60_000);
    expect(semaine.caRealiseCentimes).toBe(5 * 60_000);
    expect(semaine.margeReelleCentimes).toBe(5 * 20_000);
    expect(semaine.reelEstime).toBe(true);
    // Charges : 2 200 € × 5 / 22 jours ouvrés = 500 €.
    expect(semaine.ebitdaPrevuCentimes).toBe(5 * 20_000 - 50_000);
    expect(semaine.ebitdaReelCentimes).toBe(5 * 20_000 - 50_000);
  });

  it("la carte « Aujourd'hui » : un jour ouvré produit, depuis le 1er du mois à date", async () => {
    const contexte = await fondateur();
    await missionDeTest({ entite: "mistral" });
    attendreReussite(await saisirCharges({ entite: "mistral", mois: "2026-03", chargesExploitation: "2200" }, contexte));
    // Mardi 10 mars 2026 : 7 jours ouvrés depuis le 1er (2 → 10).
    const espace = attendreReussite(await lireEspaceFinance({ societe: "mistral" }, contexte, new Date("2026-03-10T12:00:00")));
    expect(espace.aujourdhui).toMatchObject({
      jourOuvre: true,
      margeCentimes: 20_000,
      ebitdaCentimes: 20_000 - 10_000,
      caMoisCentimes: 7 * 60_000,
      margeMoisCentimes: 7 * 20_000,
      ebitdaMoisCentimes: 7 * 20_000 - 70_000,
      estime: true,
    });
    const dimanche = attendreReussite(await lireEspaceFinance({ societe: "mistral" }, contexte, new Date("2026-03-15T12:00:00")));
    expect(dimanche.aujourdhui?.jourOuvre).toBe(false);
  });

  it("la marge réelle, même estimée, et la carte « Aujourd'hui » restent masquées sans les rémunérations", async () => {
    await missionDeTest({ entite: "mistral" });
    const lecteur = await creerUtilisateur("FOUNDER");
    const contexte = {
      ...contexteDe(lecteur.id, {
        habilitation: { id: "x", nom: "x", permissions: new Set(["VOIR_FINANCE", "VOIR_DIRECTION"]), portee: "GROUPE" },
      }),
      societes: societesDe("mistral"),
    };
    const espace = attendreReussite(
      await lireEspaceFinance({ societe: "mistral", vue: "SEMAINE", plage: "4", fin: "2026-03-20" }, contexte, MARS_CLOS),
    );
    expect(espace.periodes[3].caRealiseCentimes).toBe(5 * 60_000);
    for (const ligne of [...espace.periodes, espace.total]) {
      expect(ligne).toMatchObject({ margeReelleCentimes: null, ebitdaReelCentimes: null, ebitReelCentimes: null });
    }
    expect(espace.aujourdhui).toMatchObject({ reserve: true, margeCentimes: null, ebitdaCentimes: null, margeMoisCentimes: null });
  });

  it("est fermé à qui ne voit pas la finance", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(await lireEspaceFinance({}, contexteDe(manager.id, { habilitation: { id: "x", nom: "x", permissions: new Set(), portee: "SOI" } })));
    expect(refus.code).toBe("INTROUVABLE");
  });
});

describe("audit « Business first » (07/12/2026) — des chiffres qui ne mentent plus", () => {
  const AVRIL = new Date("2026-04-15T12:00:00");
  const ANNEE_2026 = { vue: "MOIS", plage: "12", fin: "2026-12-15" };

  it("l'EBITDA du Groupe additionne les sociétés qui ont des charges, et nomme les autres", async () => {
    const contexte = { ...(await fondateur()), societes: societesDe("mistral", "consulting") };
    await missionDeTest({ entite: "mistral", tjmVendu: 600 });
    await missionDeTest({ entite: "consulting", tjmVendu: 800 });
    attendreReussite(await saisirCharges({ entite: "mistral", mois: "2026-03", chargesExploitation: "1000", amortissements: "100" }, contexte));
    const lire = async (societe: string) =>
      attendreReussite(await lireEspaceFinance({ societe, ...ANNEE_2026 }, contexte, AVRIL));
    const [groupe, mistral, consulting] = await Promise.all([lire(SOCIETE_GROUPE), lire("mistral"), lire("consulting")]);

    expect(consulting.periodes[2].ebitdaPrevuCentimes).toBeNull();
    expect(groupe.periodes[2].ebitdaPrevuCentimes).toBe(mistral.periodes[2].ebitdaPrevuCentimes);
    expect(groupe.periodes[2].ebitdaReelCentimes).toBe(mistral.periodes[2].ebitdaReelCentimes);
    expect(groupe.periodes[2].ebitdaHors).toEqual([expect.stringMatching(/consulting/i)]);
    expect(groupe.total.ebitdaHors).toHaveLength(1);
    // Une société seule ne se dit jamais « hors » d'elle-même.
    expect(mistral.periodes[2].ebitdaHors).toEqual([]);
    // Janvier : personne n'a de charges, l'EBITDA reste inconnu, pas zéro.
    expect(groupe.periodes[0].ebitdaPrevuCentimes).toBeNull();
  });

});

describe("lot C — la Finance de chacun, la Direction aux Founders", () => {
  it("un Business Manager n'ouvre ni la Direction, ni ses charges, ni les chiffres de l'API", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(bm, { societes: societesDe("mistral") });
    expect(attendreEchec(await lireEspaceFinance({}, contexte)).code).toBe("INTROUVABLE");
    expect(attendreEchec(await lireChargesDuMois({ entite: "mistral", mois: "2026-03" }, contexte)).code).toBe("INTROUVABLE");
    expect(attendreEchec(await consulterChiffresFinanciers({ portee: "groupe", du: new Date("2026-01-01"), au: new Date("2026-12-31") } as Parameters<typeof consulterChiffresFinanciers>[0], contexte)).code).toBe("INTROUVABLE");
  });

  it("chacun lit le CA estimé de SON périmètre, mois par mois, sans marge", async () => {
    const mission = await missionDeTest({ tjmVendu: 500 });
    const porteur = contexteDUn({ id: mission.proprietaireId!, code: "MANAGER" }, { societes: societesDe("mistral") });
    const sien = attendreReussite(await lireCaEstime({ annee: 2026 }, porteur));
    expect(sien.missions).toBe(1);
    expect(sien.mois[2].caCentimes).toBeGreaterThan(0);
    expect(sien.caCentimes).toBe(sien.mois.reduce((total, ligne) => total + ligne.caCentimes, 0));
    expect(Object.keys(sien)).not.toContain("margeCentimes");

    const autre = await creerUtilisateur("MANAGER");
    const sienne = attendreReussite(await lireCaEstime({ annee: 2026 }, contexteDUn(autre, { societes: societesDe("mistral") })));
    expect(sienne.caCentimes).toBe(0);
  });
});
