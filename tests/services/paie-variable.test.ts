/**
 * =============================================================================
 *  Lot « Variable » — la validation mensuelle pour la paie
 * =============================================================================
 *  Un mois validé est figé et ne se rouvre jamais ; ce qui change ensuite se
 *  paie par une régularisation, différence entre le dû et le déjà payé. Le
 *  passé validé verrouille les règles : ni poste ni barème n'y prennent plus
 *  effet.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { enregistrerBareme } from "@/lib/services/baremes";
import {
  apercevoirValidation,
  corrigerJoursVariable,
  lireJoursDuMois,
  deciderPrimeNonDue,
  exporterValidationCsv,
  validerVariablesDuMois,
} from "@/lib/services/paie-variable";
import { reprisesEnCours } from "@/lib/services/verrou-variable";
import { calculerPrimesDeDemarrage, lireVariable } from "@/lib/services/variables";
import { fixerPosteUtilisateur } from "@/lib/services/postes";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);

/** Louis valide ; Bruno, BM, a deux D+ en janvier chez deux clients. */
async function situation() {
  const louis = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  const bruno = await creerUtilisateur("MANAGER", { prenom: "Bruno", responsableId: louis.id });
  const poste = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_MANAGER" } });
  const bareme = await db.bareme.create({
    data: {
      posteId: poste.id,
      dateEffet: "2026-01-01",
      composantes: {
        create: [
          { type: "PRIME_DEMARRAGE", active: true, montantCentimes: 100_000, joursAcquisition: 60 },
          {
            type: "BONUS_TRIMESTRIEL",
            active: true,
            paliers: { create: [{ seuil: 1, montantCentimes: 50_000 }, { seuil: 2, montantCentimes: 150_000 }] },
          },
        ],
      },
    },
  });
  await db.posteUtilisateur.create({ data: { utilisateurId: bruno.id, posteId: poste.id, du: "2026-01-01" } });
  const consultants = [];
  for (const nom of ["Méridien", "Nova"]) {
    const compte = await db.compte.create({ data: { nom } });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bruno.id });
    const consultant = await creerCandidatEnBase({ proprietaireId: bruno.id });
    const mission = await creerMissionEnBase({
      candidatId: consultant.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: bruno.id,
      demarragePrevuLe: jour("2026-01-05"),
    });
    await db.mission.update({
      where: { id: mission.id },
      data: {
        demarrageReelLe: jour("2026-01-05"),
        porteurAuDPlusId: bruno.id,
        // Variable sans CRA (08/12/2026) : sans CRA, une mission compte ses
        // jours THÉORIQUES. Pour que ces scénarios restent ceux qu'ils
        // décrivent — des jours venus des seuls CRA —, les deux missions sont
        // à occupation nulle : aucun jour théorique.
        tauxOccupation: 0,
      },
    });
    consultants.push({ consultant, mission });
  }
  return { louis, bruno, poste, bareme, consultants, contexte: contexteDUn(louis) };
}

async function cra(candidatId: string, mois: string, jours: number) {
  await db.craMensuel.create({
    data: {
      sourceExterne: "PAYFIT",
      sourceExterneId: `PAYFIT:cra:${candidatId}:${mois}`,
      synchroniseLe: jour("2026-06-01"),
      salarieExterneId: candidatId,
      candidatId,
      mois,
      quantiteCentiemes: jours * 100,
      statut: "VALIDE",
    },
  });
}

describe("valider un mois", () => {
  it("fige ce qui est dû, ne le paie qu'une fois, et ne se rouvre pas", async () => {
    const { bruno, consultants, contexte } = await situation();
    // Le premier consultant atteint ses 60 jours en mars ; le second jamais.
    for (const mois of ["2026-01", "2026-02", "2026-03"]) await cra(consultants[0].consultant.id, mois, 21);

    const avril = new Date("2026-05-05T10:00:00");
    const apercu = attendreReussite(await apercevoirValidation({ mois: "2026-04" }, contexte, avril));
    expect(apercu.lignes.map((ligne) => [ligne.type, ligne.montantCentimes, ligne.regularisation])).toEqual([
      ["BONUS_TRIMESTRIEL", 50_000, false],
      ["PRIME_DEMARRAGE", 100_000, false],
    ]);

    const { totalCentimes } = attendreReussite(await validerVariablesDuMois({ mois: "2026-04" }, contexte, avril));
    expect(totalCentimes).toBe(150_000);
    expect(attendreEchec(await validerVariablesDuMois({ mois: "2026-04" }, contexte, avril)).code).toBe("ETAT");
    // Un mois ANTÉRIEUR au dernier validé ne se valide plus non plus.
    expect(attendreEchec(await validerVariablesDuMois({ mois: "2026-03" }, contexte, avril)).code).toBe("ETAT");

    // Mai : rien de nouveau, rien n'est repayé.
    const juin = new Date("2026-06-05T10:00:00");
    expect(attendreReussite(await apercevoirValidation({ mois: "2026-05" }, contexte, juin)).lignes).toEqual([]);
    void bruno;
  });

  it("un palier relevé après la fin du trimestre se paie en régularisation", async () => {
    const { consultants, contexte } = await situation();
    for (const mois of ["2026-01", "2026-02", "2026-03"]) await cra(consultants[0].consultant.id, mois, 21);
    attendreReussite(await validerVariablesDuMois({ mois: "2026-04" }, contexte, new Date("2026-05-05T10:00:00")));

    // Le second D+ du trimestre atteint ses jours en avril : le palier passe à 2.
    for (const mois of ["2026-01", "2026-02", "2026-03", "2026-04"]) await cra(consultants[1].consultant.id, mois, 15);
    const lignes = attendreReussite(await apercevoirValidation({ mois: "2026-05" }, contexte, new Date("2026-06-05T10:00:00"))).lignes;
    const bonus = lignes.find((ligne) => ligne.type === "BONUS_TRIMESTRIEL");
    expect([bonus?.duCentimes, bonus?.dejaPayeCentimes, bonus?.montantCentimes, bonus?.regularisation]).toEqual([
      150_000, 50_000, 100_000, true,
    ]);
  });

  it("refuse un mois qui n'est pas terminé, et qui ne porte pas la permission", async () => {
    const { bruno, contexte } = await situation();
    const maintenant = new Date("2026-05-05T10:00:00");
    expect(attendreEchec(await validerVariablesDuMois({ mois: "2026-05" }, contexte, maintenant)).code).toBe("ETAT");
    expect(attendreEchec(await validerVariablesDuMois({ mois: "2026-04" }, contexteDUn(bruno), maintenant)).code).toBe("DROIT");
    expect(attendreEchec(await apercevoirValidation({ mois: "2026-04" }, contexteDUn(bruno), maintenant)).code).toBe("DROIT");
  });
});

describe("le passé validé verrouille les règles", () => {
  it("ni version de barème déjà payée, ni barème ou poste qui prendrait effet dans un mois validé", async () => {
    const { bruno, poste, consultants, contexte } = await situation();
    for (const mois of ["2026-01", "2026-02", "2026-03"]) await cra(consultants[0].consultant.id, mois, 21);
    attendreReussite(await validerVariablesDuMois({ mois: "2026-04" }, contexte, new Date("2026-05-05T10:00:00")));

    const corrige = { dateEffet: "2026-01-01", composantes: [{ type: "PRIME_DEMARRAGE", active: true, montant: "2000", joursAcquisition: "60" }] };
    expect(attendreEchec(await enregistrerBareme(poste.id, corrige, contexte)).code).toBe("ETAT");
    expect(attendreEchec(await enregistrerBareme(poste.id, { ...corrige, dateEffet: "2026-04-15" }, contexte)).code).toBe("ETAT");
    attendreReussite(await enregistrerBareme(poste.id, { ...corrige, dateEffet: "2026-05-01" }, contexte));

    const bum = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_UNIT_MANAGER" } });
    expect(attendreEchec(await fixerPosteUtilisateur(bruno.id, { posteId: bum.id, du: "2026-04-01" }, contexte)).code).toBe("ETAT");
    attendreReussite(await fixerPosteUtilisateur(bruno.id, { posteId: bum.id, du: "2026-05-01" }, contexte));
  });
});

describe("le fichier de paie", () => {
  it("relit les lignes figées, en CSV à la française, et laisse une trace", async () => {
    const { consultants, contexte } = await situation();
    for (const mois of ["2026-01", "2026-02", "2026-03"]) await cra(consultants[0].consultant.id, mois, 21);
    const { id } = attendreReussite(await validerVariablesDuMois({ mois: "2026-04" }, contexte, new Date("2026-05-05T10:00:00")));

    // Un barème corrigé APRÈS ne change pas le fichier d'avril.
    await db.baremeComposante.updateMany({ where: { type: "PRIME_DEMARRAGE" }, data: { montantCentimes: 999_999 } });
    const { nomFichier, contenu } = attendreReussite(await exporterValidationCsv({ mois: "2026-04" }, contexte));
    expect(nomFichier).toBe("variable-2026-04.csv");
    const lignes = contenu.replace("﻿", "").trim().split("\r\n");
    expect(lignes[0].split(";").slice(0, 3)).toEqual(["Mois", "Nom", "Prénom"]);
    expect(lignes.slice(1).map((ligne) => ligne.split(";")[7]).sort()).toEqual(["1000,00", "500,00"]);
    expect(await db.journalModification.count({ where: { objet: "VALIDATION_VARIABLE", objetId: id, action: "EXPORT" } })).toBe(1);
    // Lot 12 : la trace dit combien de lignes sont parties.
    expect(
      (await db.journalModification.findFirst({ where: { objet: "VALIDATION_VARIABLE", objetId: id, action: "EXPORT" } }))?.nouvelleValeur,
    ).toBe("2");
    expect(attendreEchec(await exporterValidationCsv({ mois: "2026-03" }, contexte)).code).toBe("INTROUVABLE");
    // Valider ne suffit plus pour sortir le fichier : il faut aussi le droit d'exporter.
    const sansExport = { ...contexte, habilitation: { ...contexte.habilitation, permissions: new Set([...contexte.habilitation.permissions].filter((p) => p !== "EXPORTER_DONNEES")) } };
    expect(attendreEchec(await exporterValidationCsv({ mois: "2026-04" }, sansExport)).code).toBe("DROIT");
  });
});

describe("une prime payée devenue non due", () => {
  const AVRIL = new Date("2026-05-05T10:00:00");
  const MAI = new Date("2026-06-05T10:00:00");
  const JUIN = new Date("2026-07-05T10:00:00");

  /**
   * Avril : la prime de D+ du premier consultant est payée (1 000 €), sans
   * bonus. Puis sa période d'essai est rompue : la prime n'est plus due.
   */
  async function primePayeePuisPerdue() {
    const contexte = await situation();
    await db.baremeComposante.updateMany({ where: { type: "BONUS_TRIMESTRIEL" }, data: { active: false } });
    const [premier] = contexte.consultants;
    for (const mois of ["2026-01", "2026-02", "2026-03"]) await cra(premier.consultant.id, mois, 21);
    attendreReussite(await validerVariablesDuMois({ mois: "2026-04" }, contexte.contexte, AVRIL));
    await db.mission.update({
      where: { id: premier.mission.id },
      data: { statut: "TERMINEE", finReelleLe: jour("2026-05-20"), motifFin: "RUPTURE_PERIODE_ESSAI" },
    });
    return { ...contexte, cle: `DPLUS:${premier.mission.id}` };
  }

  it("est signalée, et rien n'est déduit d'office", async () => {
    const { contexte, bruno, cle } = await primePayeePuisPerdue();
    const apercu = attendreReussite(await apercevoirValidation({ mois: "2026-05" }, contexte, MAI));
    expect(apercu.lignes).toEqual([]);
    expect(apercu.totalCentimes).toBe(0);
    expect(apercu.signalements.map((s) => [s.utilisateurId, s.cle, s.payeCentimes, s.duCentimes, s.ecartCentimes])).toEqual([
      [bruno.id, cle, 100_000, 0, 100_000],
    ]);
  });

  it("« Ne pas reprendre » : motif facultatif, journalisé, le montant reste acquis", async () => {
    const { contexte, bruno, cle } = await primePayeePuisPerdue();
    const decision = { utilisateurId: bruno.id, cle, decision: "NE_PAS_REPRENDRE" };
    const { id } = attendreReussite(await deciderPrimeNonDue({ ...decision, motif: "Rupture à l'initiative du client" }, contexte, MAI));

    const apercu = attendreReussite(await apercevoirValidation({ mois: "2026-05" }, contexte, MAI));
    expect(apercu.signalements).toEqual([]);
    expect(apercu.lignes).toEqual([]);
    expect(await reprisesEnCours([bruno.id])).toEqual([]);
    expect(await db.journalModification.count({ where: { objet: "REPRISE_VARIABLE", objetId: id, champ: "motif" } })).toBe(1);
    // La même situation ne se tranche pas deux fois.
    expect(attendreEchec(await deciderPrimeNonDue({ ...decision, motif: "Encore" }, contexte, MAI)).code).toBe("ETAT");
  });

  it("« Reprendre » : déduit du variable à venir, jamais un mois négatif, le reste reporté", async () => {
    const { contexte, bruno, poste, consultants, cle } = await primePayeePuisPerdue();
    // Le second consultant démarre en avril, sous une version à 400 € posée
    // AVANT la validation d'avril (le service la refuserait ensuite).
    await db.mission.update({ where: { id: consultants[1].mission.id }, data: { demarrageReelLe: jour("2026-04-01") } });
    await db.bareme.create({
      data: {
        posteId: poste.id,
        dateEffet: "2026-04-01",
        composantes: { create: [{ type: "PRIME_DEMARRAGE", active: true, montantCentimes: 40_000, joursAcquisition: 60 }] },
      },
    });

    attendreReussite(await deciderPrimeNonDue({ utilisateurId: bruno.id, cle, decision: "REPRENDRE", motif: "Période d'essai rompue" }, contexte, MAI));

    // Mai : aucun variable, donc rien n'est retenu — le mois reste à zéro.
    const mai = attendreReussite(await validerVariablesDuMois({ mois: "2026-05" }, contexte, MAI));
    expect(mai.totalCentimes).toBe(0);
    expect((await reprisesEnCours([bruno.id]))[0].resteCentimes).toBe(100_000);

    // Juin : 400 € de variable, entièrement retenus ; 600 € restent à reprendre.
    for (const mois of ["2026-04", "2026-05", "2026-06"]) await cra(consultants[1].consultant.id, mois, 21);
    const apercu = attendreReussite(await apercevoirValidation({ mois: "2026-06" }, contexte, JUIN));
    expect(apercu.lignes.map((ligne) => [ligne.type, ligne.montantCentimes, ligne.motif])).toEqual([
      ["PRIME_DEMARRAGE", 40_000, null],
      ["REPRISE", -40_000, "Période d'essai rompue"],
    ]);
    expect(apercu.totalCentimes).toBe(0);
    expect(apercu.signalements).toEqual([]);
    attendreReussite(await validerVariablesDuMois({ mois: "2026-06" }, contexte, JUIN));
    expect((await reprisesEnCours([bruno.id]))[0].resteCentimes).toBe(60_000);
    // La personne le lit dans son onglet.
    const sonVariable = attendreReussite(await lireVariable({ annee: 2026 }, contexteDUn(bruno), JUIN));
    expect(sonVariable.repriseRestanteCentimes).toBe(60_000);

    // Le fichier de paie porte la reprise et son motif.
    const { contenu } = attendreReussite(await exporterValidationCsv({ mois: "2026-06" }, contexte));
    expect(contenu).toContain("-400,00");
    expect(contenu).toContain("Période d'essai rompue");
  });

  it("ne se décide qu'avec la permission, et seulement sur une prime signalée", async () => {
    const { contexte, bruno, cle } = await primePayeePuisPerdue();
    const motif = "Essai";
    expect(
      attendreEchec(await deciderPrimeNonDue({ utilisateurId: bruno.id, cle, decision: "REPRENDRE", motif }, contexteDUn(bruno), MAI)).code,
    ).toBe("DROIT");
    expect(
      attendreEchec(await deciderPrimeNonDue({ utilisateurId: bruno.id, cle: "DPLUS:inconnue", decision: "REPRENDRE", motif }, contexte, MAI)).code,
    ).toBe("ETAT");
  });
});


describe("les jours du mois, pré-remplis et corrigés (08/12/2026)", () => {
  it("sans CRA, les jours théoriques ; un CRA validé l'emporte ; une correction l'emporte sur tout, et se retire", async () => {
    const { consultants, contexte } = await situation();
    const [premier, second] = consultants;
    // Occupation pleine pour le premier : ses jours théoriques comptent.
    await db.mission.update({ where: { id: premier.mission.id }, data: { tauxOccupation: null } });
    await cra(second.consultant.id, "2026-03", 12);
    await db.mission.update({ where: { id: second.mission.id }, data: { tauxOccupation: null } });

    const lire = async () => attendreReussite(await lireJoursDuMois({ mois: "2026-03" }, contexte)).lignes;
    const ligneDe = (lignes: Awaited<ReturnType<typeof lire>>, missionId: string) => lignes.find((l) => l.missionId === missionId);
    const avant = await lire();
    // Mars 2026 : 22 jours ouvrés.
    expect([ligneDe(avant, premier.mission.id)?.joursCentiemes, ligneDe(avant, premier.mission.id)?.source]).toEqual([22_00, "THEORIQUE"]);
    expect([ligneDe(avant, second.mission.id)?.joursCentiemes, ligneDe(avant, second.mission.id)?.source]).toEqual([12_00, "CRA"]);

    attendreReussite(await corrigerJoursVariable({ missionId: premier.mission.id, mois: "2026-03", jours: "18,5" }, contexte));
    const corrige = ligneDe(await lire(), premier.mission.id);
    expect([corrige?.joursCentiemes, corrige?.source, corrige?.calculesCentiemes]).toEqual([18_50, "CORRIGE", 22_00]);
    expect(await db.journalModification.count({ where: { objet: "JOURS_VARIABLE" } })).toBeGreaterThan(0);

    // Vide : retour au calcul ; la ligne reste, vide (règle 8).
    attendreReussite(await corrigerJoursVariable({ missionId: premier.mission.id, mois: "2026-03", jours: "" }, contexte));
    expect(ligneDe(await lire(), premier.mission.id)?.source).toBe("THEORIQUE");
    expect(await db.joursVariable.count({ where: { missionId: premier.mission.id } })).toBe(1);
  });

  it("un mois validé ne se corrige plus, et il faut la permission de valider", async () => {
    const { bruno, consultants, contexte } = await situation();
    attendreReussite(await validerVariablesDuMois({ mois: "2026-04" }, contexte, new Date("2026-05-05T10:00:00")));
    const missionId = consultants[0].mission.id;
    expect(attendreEchec(await corrigerJoursVariable({ missionId, mois: "2026-04", jours: "10" }, contexte)).code).toBe("ETAT");
    expect(attendreEchec(await corrigerJoursVariable({ missionId, mois: "2026-05", jours: "10" }, contexteDUn(bruno))).code).toBe("DROIT");
    expect(attendreEchec(await lireJoursDuMois({ mois: "2026-05" }, contexteDUn(bruno))).code).toBe("DROIT");
    attendreReussite(await corrigerJoursVariable({ missionId, mois: "2026-05", jours: "10" }, contexte));
  });

  it("aucune prime ne reste « en attente » faute de CRA : une mission terminée se juge sur ses jours théoriques", async () => {
    const { bruno, consultants } = await situation();
    // Première mission : pleine, terminée fin avril sans un seul CRA → 60 jours passés.
    await db.mission.update({
      where: { id: consultants[0].mission.id },
      data: { tauxOccupation: null, statut: "TERMINEE", finReelleLe: jour("2026-04-30") },
    });
    const { lignes } = await calculerPrimesDeDemarrage([bruno.id], new Date("2026-05-05T10:00:00"));
    const prime = lignes.find((l) => l.type === "PRIME_DEMARRAGE" && l.missionId === consultants[0].mission.id);
    expect(prime?.statut).toBe("ACQUISE");
  });
});
