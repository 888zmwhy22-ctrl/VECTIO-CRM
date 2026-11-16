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
import { apercevoirValidation, exporterValidationCsv, validerVariablesDuMois } from "@/lib/services/paie-variable";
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
    await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: jour("2026-01-05"), porteurAuDPlusId: bruno.id } });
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

  it("une prime perdue après avoir été payée se régularise à la baisse", async () => {
    const { consultants, contexte } = await situation();
    for (const mois of ["2026-01", "2026-02", "2026-03"]) await cra(consultants[0].consultant.id, mois, 21);
    attendreReussite(await validerVariablesDuMois({ mois: "2026-04" }, contexte, new Date("2026-05-05T10:00:00")));
    await db.mission.update({
      where: { id: consultants[0].mission.id },
      data: { statut: "TERMINEE", finReelleLe: jour("2026-05-20"), motifFin: "RUPTURE_PERIODE_ESSAI" },
    });
    const lignes = attendreReussite(await apercevoirValidation({ mois: "2026-05" }, contexte, new Date("2026-06-05T10:00:00"))).lignes;
    expect(lignes.map((ligne) => [ligne.type, ligne.montantCentimes, ligne.regularisation]).sort()).toEqual([
      ["BONUS_TRIMESTRIEL", -50_000, true],
      ["PRIME_DEMARRAGE", -100_000, true],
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
    expect(attendreEchec(await exporterValidationCsv({ mois: "2026-03" }, contexte)).code).toBe("INTROUVABLE");
  });
});
