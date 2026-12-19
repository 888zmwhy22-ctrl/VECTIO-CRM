/**
 * Retours de Sophie, partie C (19/12/2026) : EC3 n'est plus proposé, et la
 * fiche offre TOUTES les étapes atteignables en avant (EC1, EC2, Propal, RH+)
 * en un clic. Les règles de blocage (no go, autorisation au RH+) et le
 * décompte des étapes sautées ne changent pas.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ETAPES_RECRUTEMENT_EN_USAGE } from "@/lib/referentiels";
import * as recrutement from "@/lib/services/recrutement";
import { attendreEchec, attendreReussite, contexteDe, creerCandidatEnBase } from "../outils";

const passer = (id: string, etape: string) => recrutement.changerEtapeCandidat(id, { etape }, contexteDe(null));

describe("les étapes du recrutement", () => {
  it("EC3 n'est plus proposé : Sourcing / Préqual → EC1 → EC2 → Propal → RH+", () => {
    expect(ETAPES_RECRUTEMENT_EN_USAGE.map((etape) => etape.valeur)).toEqual(["SOURCING", "EC1", "EC2", "PROPAL", "RH_PLUS"]);
    expect(recrutement.sautPermis("SOURCING", "EC3")).toBe(false);
  });

  it("depuis Sourcing, la fiche propose EC1, EC2, Propal et RH+", async () => {
    const candidat = await creerCandidatEnBase({ etape: "SOURCING" });
    const annonce = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));
    expect([annonce.etapeSuivante, ...annonce.sauts.map((saut) => saut.etape)]).toEqual(["EC1", "EC2", "PROPAL", "RH_PLUS"]);
  });

  it("Sourcing → EC2 en un clic : l'EC1 sauté s'enregistre au journal", async () => {
    const candidat = await creerCandidatEnBase({ etape: "SOURCING" });
    const passe = attendreReussite(await passer(candidat.id, "EC2"));
    expect(passe.etape).toBe("EC2");
    const saute = await db.journalModification.findFirst({ where: { objet: "CANDIDAT", objetId: candidat.id, champ: "etapesSautees" } });
    expect(saute?.nouvelleValeur).toContain("EC1");
  });

  it("un « no go » enregistré reste un refus, même en sautant", async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1" });
    await db.entretien.create({ data: { candidatId: candidat.id, niveau: 1, dateEntretien: new Date("2026-12-01"), compteRendu: "Non", avis: "NO_GO", motifNoGo: "TECHNIQUE" } });
    attendreEchec(await passer(candidat.id, "PROPAL"));
  });

  it("le RH+ bloque toujours sans autorisation de travail", async () => {
    const candidat = await creerCandidatEnBase({ etape: "SOURCING", autorisationTravail: "NON" });
    const annonce = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));
    const rhPlus = annonce.sauts.find((saut) => saut.etape === "RH_PLUS");
    expect(rhPlus?.manques.some((manque) => manque.code === "CANDIDAT_AUTORISATION_TRAVAIL" && !manque.rappel)).toBe(true);
  });

  // Audit du 19/12/2026 : les cinq cas, dans les deux sens. « Titre de séjour »
  // passe SANS date de validité ni copie (plus aucune exigence de titre).
  it.each([
    [null, true],
    ["A_VERIFIER", true],
    ["NON", true],
    ["UE", false],
    ["TITRE_SEJOUR", false],
  ])("au RH+, une autorisation %s bloque : %s", async (autorisationTravail, bloque) => {
    const candidat = await creerCandidatEnBase({ etape: "SOURCING" });
    await db.candidat.update({ where: { id: candidat.id }, data: { autorisationTravail, titreSejourJusquau: null } });
    const annonce = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));
    const rhPlus = annonce.sauts.find((saut) => saut.etape === "RH_PLUS");
    const bloquants = (rhPlus?.manques ?? []).filter((manque) => !manque.rappel).map((manque) => manque.code);
    expect(bloquants.includes("CANDIDAT_AUTORISATION_TRAVAIL")).toBe(bloque);
    expect(bloquants.some((code) => code.includes("TITRE_SEJOUR"))).toBe(false);
  });
});
