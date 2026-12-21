/**
 * =============================================================================
 *  Corriger un EC enregistré (21/12/2026)
 * =============================================================================
 *  Les notes d'un EC étaient figées après l'enregistrement. `modifierEntretien`
 *  corrige compte rendu, avis, date et intervieweur — jamais le niveau —,
 *  avec les garde-fous de l'enregistrement, et sans rien en « voir comme ».
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { modifierEntretien } from "@/lib/services/recrutement";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-12-21T10:00:00");

async function unEc(options: { avis?: string; statut?: string } = {}) {
  const porteur = await creerUtilisateur("MANAGER");
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, etape: "EC1", statut: options.statut ?? "EN_PROCESS" });
  const entretien = await db.entretien.create({
    data: {
      candidatId: candidat.id,
      niveau: 1,
      dateEntretien: new Date("2026-12-15T14:00:00"),
      intervieweurId: porteur.id,
      compteRendu: "Premières notes",
      avis: options.avis ?? "GO",
    },
  });
  return { porteur, candidat, entretien };
}

const correction = (intervieweurId: string, surcharge: Record<string, unknown> = {}) => ({
  dateEntretien: "2026-12-16T09:30",
  intervieweurId,
  compteRendu: "Notes complétées après relecture",
  avis: "GO",
  motifNoGo: "",
  ...surcharge,
});

describe("modifierEntretien", () => {
  it("les notes modifiées sont enregistrées et journalisées ; le niveau ne bouge pas", async () => {
    const { porteur, entretien } = await unEc();
    const modifie = attendreReussite(
      await modifierEntretien(entretien.id, { ...correction(porteur.id), niveau: 3 }, contexteDUn(porteur), MAINTENANT),
    );
    expect(modifie.compteRendu).toBe("Notes complétées après relecture");
    expect(modifie.niveau).toBe(1);
    const relu = await db.entretien.findUniqueOrThrow({ where: { id: entretien.id } });
    expect(relu.compteRendu).toBe("Notes complétées après relecture");
    expect(relu.dateEntretien).toEqual(new Date("2026-12-16T09:30"));
    const journal = await db.journalModification.findMany({ where: { objet: "ENTRETIEN", objetId: entretien.id } });
    expect(journal.map((ligne) => ligne.champ)).toEqual(expect.arrayContaining(["compteRendu", "dateEntretien"]));
  });

  it("une date future est refusée", async () => {
    const { porteur, entretien } = await unEc();
    const refus = attendreEchec(
      await modifierEntretien(entretien.id, correction(porteur.id, { dateEntretien: "2027-01-10T09:00" }), contexteDUn(porteur), MAINTENANT),
    );
    expect(refus.erreurs?.dateEntretien).toBeDefined();
  });

  it("un intervieweur vide est refusé", async () => {
    const { porteur, entretien } = await unEc();
    const refus = attendreEchec(await modifierEntretien(entretien.id, correction(""), contexteDUn(porteur), MAINTENANT));
    expect(refus.erreurs?.intervieweurId).toBeDefined();
  });

  it("l'EC d'une fiche archivée se lit sans se corriger", async () => {
    const { porteur, candidat, entretien } = await unEc();
    await db.candidat.update({ where: { id: candidat.id }, data: { archiveLe: new Date() } });
    attendreEchec(await modifierEntretien(entretien.id, correction(porteur.id), contexteDUn(porteur), MAINTENANT));
    expect((await db.entretien.findUniqueOrThrow({ where: { id: entretien.id } })).compteRendu).toBe("Premières notes");
  });

  it("rien en « voir comme », rien hors de son périmètre", async () => {
    const { porteur, entretien } = await unEc();
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreEchec(
      await modifierEntretien(
        entretien.id,
        correction(porteur.id),
        contexteDUn(porteur, { observateur: { utilisateurId: observateur.id, prenom: "O", nom: "B", depuisLe: MAINTENANT } }),
        MAINTENANT,
      ),
    );
    const autre = await creerUtilisateur("MANAGER");
    attendreEchec(await modifierEntretien(entretien.id, correction(porteur.id), contexteDUn(autre), MAINTENANT));
    expect((await db.entretien.findUniqueOrThrow({ where: { id: entretien.id } })).compteRendu).toBe("Premières notes");
  });

  it("passer un « go » en « no go » écarte le candidat, par la même règle qu'à l'enregistrement ; un motif est exigé", async () => {
    const { porteur, candidat, entretien } = await unEc();
    attendreEchec(await modifierEntretien(entretien.id, correction(porteur.id, { avis: "NO_GO" }), contexteDUn(porteur), MAINTENANT));
    attendreReussite(
      await modifierEntretien(entretien.id, correction(porteur.id, { avis: "NO_GO", motifNoGo: "TECHNIQUE" }), contexteDUn(porteur), MAINTENANT),
    );
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).statut).toBe("ECARTE");
  });
});
