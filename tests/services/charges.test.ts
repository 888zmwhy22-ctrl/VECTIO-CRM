/**
 * =============================================================================
 *  Lot « Charges détaillées » — des postes par société
 * =============================================================================
 *  Décisions de Louis du 08/12/2026 :
 *    - des postes qu'il ajoute, renomme et retire lui-même, chacun
 *      d'exploitation (EBITDA) ou d'amortissement (EBIT seulement) ;
 *    - retirer un poste le sort des mois à venir et GARDE son historique ;
 *    - un mois vide propose le précédent ; « Recopier jusqu'en décembre » ;
 *    - l'EBITDA et l'EBIT de l'espace Finance lisent ces postes ;
 *    - SAISIR_FINANCE pour écrire, VOIR_FINANCE pour lire, centimes, journal.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { chargesParMois, montantsDuMois, totauxDesCharges } from "@/lib/charges";
import { chargesAuProrata } from "@/lib/finance";
import {
  ajouterPosteCharge,
  chargesDeLaSociete,
  confirmerMoisDeCharges,
  enregistrerMontantCharge,
  lireChargesDeLAnneeDetaillees,
  lireChargesDuMois,
  modifierPosteCharge,
  recopierChargesJusquEnDecembre,
  retirerPosteCharge,
} from "@/lib/services/charges";
import { attendreEchec, attendreReussite, contexteDe, creerUtilisateur } from "../outils";

const fondateur = async () => contexteDe((await creerUtilisateur("COSMIC_FOUNDER")).id);

async function poste(contexte: Awaited<ReturnType<typeof fondateur>>, libelle: string, type = "EXPLOITATION", entite = "mistral") {
  return attendreReussite(await ajouterPosteCharge({ entite, libelle, type }, contexte)).id;
}

async function montant(contexte: Awaited<ReturnType<typeof fondateur>>, posteId: string, mois: string, valeur: string) {
  attendreReussite(await enregistrerMontantCharge({ posteId, mois, montant: valeur }, contexte));
}

describe("le calcul des charges (pur)", () => {
  const postes = [
    { id: "loyer", type: "EXPLOITATION", retireDepuis: null },
    { id: "voiture", type: "EXPLOITATION", retireDepuis: "2026-04" },
    { id: "materiel", type: "AMORTISSEMENT", retireDepuis: null },
  ];
  const montants = [
    { posteId: "loyer", mois: "2026-02", montantCentimes: 100_000 },
    { posteId: "voiture", mois: "2026-02", montantCentimes: 50_000 },
    { posteId: "materiel", mois: "2026-02", montantCentimes: 10_000 },
  ];

  it("un mois non saisi propose le dernier mois saisi, sans les postes retirés depuis", () => {
    const mars = montantsDuMois(postes, montants, "2026-03");
    expect(mars).toMatchObject({ propose: true, proposeDepuis: "2026-02" });
    expect(totauxDesCharges(postes, mars.valeurs)).toEqual({ exploitationCentimes: 150_000, amortissementsCentimes: 10_000, totalCentimes: 160_000 });
    const avril = montantsDuMois(postes, montants, "2026-04");
    expect([...avril.valeurs.keys()]).toEqual(["loyer", "materiel"]);
    expect(totauxDesCharges(postes, avril.valeurs).exploitationCentimes).toBe(100_000);
  });

  it("avant le premier mois saisi, les charges sont inconnues — jamais zéro", () => {
    const parMois = chargesParMois(postes, montants, "2026-05");
    expect(parMois.has("2026-01")).toBe(false);
    expect(parMois.get("2026-02")).toEqual({ chargesExploitationCentimes: 150_000, amortissementsCentimes: 10_000 });
    expect(parMois.get("2026-05")).toEqual({ chargesExploitationCentimes: 100_000, amortissementsCentimes: 10_000, proposees: true });
    const janvier = chargesAuProrata(parMois, new Date("2026-01-01T00:00:00"), new Date("2026-01-31T23:59:59"));
    expect(janvier.charges.chargesExploitationCentimes).toBeNull();
    const mai = chargesAuProrata(parMois, new Date("2026-05-01T00:00:00"), new Date("2026-05-31T23:59:59"));
    expect(mai).toEqual({ charges: { chargesExploitationCentimes: 100_000, amortissementsCentimes: 10_000 }, proposees: true });
  });

  it("une ligne vide ne rend pas un mois saisi", () => {
    const avecVide = [...montants, { posteId: "loyer", mois: "2026-03", montantCentimes: null }];
    expect(montantsDuMois(postes, avecVide, "2026-03").propose).toBe(true);
  });
});

describe("les postes de charges", () => {
  it("s'ajoutent, se renomment et se retirent par société, journalisés ; jamais pour le Groupe", async () => {
    const contexte = await fondateur();
    const loyer = await poste(contexte, "Loyer");
    attendreReussite(await modifierPosteCharge({ posteId: loyer, libelle: "Loyer Paris" }, contexte));
    expect((await db.posteCharge.findUniqueOrThrow({ where: { id: loyer } })).libelle).toBe("Loyer Paris");
    expect(await db.journalModification.count({ where: { objet: "POSTE_CHARGE", objetId: loyer } })).toBeGreaterThanOrEqual(2);

    expect(attendreEchec(await ajouterPosteCharge({ entite: "groupe", libelle: "Loyer", type: "EXPLOITATION" }, contexte)).code).toBe("ETAT");
    expect(attendreEchec(await ajouterPosteCharge({ entite: "mistral", libelle: "loyer paris", type: "EXPLOITATION" }, contexte)).code).toBe("ETAT");
    expect(attendreEchec(await ajouterPosteCharge({ entite: "mistral", libelle: "Divers", type: "AUTRE" }, contexte)).code).toBe("VALIDATION");
  });

  it("la corbeille retire le poste à partir du mois affiché et garde les mois d'avant", async () => {
    const contexte = await fondateur();
    const loyer = await poste(contexte, "Loyer");
    const voiture = await poste(contexte, "Voitures");
    await montant(contexte, loyer, "2026-02", "1 000");
    await montant(contexte, voiture, "2026-02", "500");
    attendreReussite(await retirerPosteCharge({ posteId: voiture, mois: "2026-03" }, contexte));

    const fevrier = attendreReussite(await lireChargesDuMois({ entite: "mistral", mois: "2026-02" }, contexte));
    expect(fevrier.totaux.exploitationCentimes).toBe(150_000);
    const mars = attendreReussite(await lireChargesDuMois({ entite: "mistral", mois: "2026-03" }, contexte));
    expect(mars.postes.map((p) => p.id)).toEqual([loyer]);
    expect(mars.totaux.exploitationCentimes).toBe(100_000);
    expect(mars.postesRetires).toBe(1);
    // Rien n'est supprimé : le montant de février est toujours là.
    expect(await db.montantCharge.count({ where: { posteId: voiture } })).toBe(1);
    expect(attendreEchec(await enregistrerMontantCharge({ posteId: voiture, mois: "2026-04", montant: "1" }, contexte)).code).toBe("ETAT");
  });

  it("un mois vide se propose sans rien écrire ; saisir un poste confirme les autres", async () => {
    const contexte = await fondateur();
    const loyer = await poste(contexte, "Loyer");
    const outils = await poste(contexte, "Outils");
    await montant(contexte, loyer, "2026-02", "1 000");
    await montant(contexte, outils, "2026-02", "200,50");

    const mars = attendreReussite(await lireChargesDuMois({ entite: "mistral", mois: "2026-03" }, contexte));
    expect(mars).toMatchObject({ propose: true, proposeDepuis: "2026-02" });
    expect(mars.totaux.totalCentimes).toBe(120_050);
    expect(await db.montantCharge.count({ where: { mois: "2026-03" } })).toBe(0);

    await montant(contexte, loyer, "2026-03", "1 100");
    const apres = attendreReussite(await lireChargesDuMois({ entite: "mistral", mois: "2026-03" }, contexte));
    expect(apres.propose).toBe(false);
    expect(apres.postes.find((p) => p.id === outils)?.montantCentimes).toBe(20_050);
    expect(apres.totaux.totalCentimes).toBe(130_050);

    // Confirmer avril tel quel, puis rejouer : rien de plus.
    expect(attendreReussite(await confirmerMoisDeCharges({ entite: "mistral", mois: "2026-04" }, contexte)).ecrits).toBe(2);
    expect(attendreReussite(await confirmerMoisDeCharges({ entite: "mistral", mois: "2026-04" }, contexte)).ecrits).toBe(0);
  });

  it("« Recopier jusqu'en décembre » remplace les mois suivants de l'année, et seulement eux", async () => {
    const contexte = await fondateur();
    const loyer = await poste(contexte, "Loyer");
    await montant(contexte, loyer, "2026-10", "999");
    await montant(contexte, loyer, "2026-09", "1 000");
    const bilan = attendreReussite(await recopierChargesJusquEnDecembre({ entite: "mistral", mois: "2026-09" }, contexte));
    expect(bilan.mois).toBe(3);
    const lignes = await db.montantCharge.findMany({ where: { posteId: loyer }, orderBy: { mois: "asc" } });
    expect(lignes.map((l) => [l.mois, l.montantCentimes])).toEqual([
      ["2026-09", 100_000],
      ["2026-10", 100_000],
      ["2026-11", 100_000],
      ["2026-12", 100_000],
    ]);
    expect(attendreEchec(await recopierChargesJusquEnDecembre({ entite: "mistral", mois: "2026-12" }, contexte)).code).toBe("ETAT");
  });

  it("la vue « Année » montre les postes sur douze mois et leurs totaux", async () => {
    const contexte = await fondateur();
    const loyer = await poste(contexte, "Loyer");
    const materiel = await poste(contexte, "Matériel", "AMORTISSEMENT");
    await montant(contexte, loyer, "2026-01", "1 000");
    await montant(contexte, materiel, "2026-01", "100");
    const annee = attendreReussite(await lireChargesDeLAnneeDetaillees({ entite: "mistral", annee: 2026 }, contexte));
    expect(annee.postes.map((p) => p.libelle)).toEqual(["Loyer", "Matériel"]);
    expect(annee.proposes[0]).toBe(false);
    expect(annee.proposes[11]).toBe(true);
    expect(annee.totalAnnee).toEqual({ exploitationCentimes: 1_200_000, amortissementsCentimes: 120_000, totalCentimes: 1_320_000 });
  });

  it("l'EBITDA lit l'exploitation, l'EBIT aussi l'amortissement", async () => {
    const contexte = await fondateur();
    const loyer = await poste(contexte, "Loyer");
    const materiel = await poste(contexte, "Matériel", "AMORTISSEMENT");
    await montant(contexte, loyer, "2026-03", "1 000");
    await montant(contexte, materiel, "2026-03", "100");
    expect((await chargesDeLaSociete("mistral", "2026-03")).get("2026-03")).toEqual({
      chargesExploitationCentimes: 100_000,
      amortissementsCentimes: 10_000,
    });
  });

  it("s'écrivent avec SAISIR_FINANCE, hors « voir comme », et se lisent avec VOIR_FINANCE", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const sansFinance = contexteDe(manager.id, { habilitation: { id: "x", nom: "x", permissions: new Set(), portee: "SOI" } });
    expect(attendreEchec(await lireChargesDuMois({ entite: "mistral", mois: "2026-03" }, sansFinance)).code).toBe("INTROUVABLE");
    attendreEchec(await ajouterPosteCharge({ entite: "mistral", libelle: "Loyer", type: "EXPLOITATION" }, sansFinance));
    expect(await db.posteCharge.count()).toBe(0);
  });
});
