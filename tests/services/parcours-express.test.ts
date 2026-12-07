/**
 * Parcours express (chantier « Simplification », lot S4, interrupteur
 * `PARCOURS_EXPRESS`) : Propal ou RH+ depuis toute étape, un entretien absent
 * ne retient plus rien, un « no go » reste un refus, l'étape sautée se
 * journalise et l'entonnoir la dit. Règle éteinte : rien ne change.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as recrutement from "@/lib/services/recrutement";
import { calculerEntonnoir, lireTableauRecrutement } from "@/lib/services/tableau-recrutement";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  creerCandidatEnBase,
  creerUtilisateur,
  enProduction,
  joindreDocument,
} from "../outils";

const passer = (id: string, etape: string, extra: Record<string, unknown> = {}) =>
  recrutement.changerEtapeCandidat(id, { etape, ...extra }, contexteDe(null));

describe("parcours express (lot S4)", () => {
  it("du Sourcing directement en Propal : l'étape sautée est journalisée, aucun entretien inventé", async () => {
    const candidat = await creerCandidatEnBase({ etape: "SOURCING" });

    const verification = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));
    expect(verification.express).toBe(true);
    expect(verification.propalDirecte).not.toBeNull();
    expect(verification.rhPlusDirect).not.toBeNull();

    const avance = attendreReussite(
      await passer(candidat.id, "PROPAL", { propositionContrat: "SALARIE", propositionSalaireCentimes: 5_000_000 }),
    );
    expect(avance.etape).toBe("PROPAL");
    expect(await db.entretien.count({ where: { candidatId: candidat.id } })).toBe(0);

    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "CANDIDAT", objetId: candidat.id, champ: "etapesSautees" },
    });
    expect(ligne.action).toBe("DECISION");
    expect(ligne.nouvelleValeur).toContain("EC1");
    expect(ligne.nouvelleValeur).toContain("sauté (non renseigné)");
  });

  it("de l'EC1 directement en RH+ : la Propal se pose au passage (statut recherché par défaut)", async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1", typeContrat: "SALARIE", autorisationTravail: "UE" });
    await joindreDocument(candidat.id, "CONTRAT");

    const avance = attendreReussite(await passer(candidat.id, "RH_PLUS"));
    expect(avance.etape).toBe("RH_PLUS");
    expect(avance.statut).toBe("CONSULTANT");
    expect(avance.propositionContrat).toBe("SALARIE");
    expect(avance.propositionLe).not.toBeNull();
  });

  it("un « no go » saisi reste un refus", async () => {
    const candidat = await creerCandidatEnBase({ etape: "EC1" });
    const intervieweur = await creerUtilisateur();
    attendreReussite(
      await recrutement.enregistrerEntretien(
        candidat.id,
        {
          niveau: 1,
          dateEntretien: "2026-10-20T10:00",
          intervieweurId: intervieweur.id,
          compteRendu: "Échange.",
          avis: "NO_GO",
          motifNoGo: "TECHNIQUE",
        },
        contexteDe(null),
      ),
    );
    const refus = attendreEchec(await passer(candidat.id, "PROPAL", { propositionContrat: "SALARIE" }));
    expect(refus.manques?.map((manque) => manque.code)).toContain("CANDIDAT_AVIS_NO_GO");
  });

  it("l'entonnoir dit les EC1 sautés, sans les retirer de la marche", async () => {
    const entonnoir = calculerEntonnoir({ EC1: 2, PROPAL: 2 }, undefined, { EC1: 1, EC2: 2 });
    const ec1 = entonnoir.find((marche) => marche.etape === "EC1")!;
    expect([ec1.atteinte, ec1.sautes]).toEqual([4, 1]);
    // La Propal ne dépasse pas 100 % : l'EC1 reste sa marche de référence.
    expect(entonnoir.find((marche) => marche.etape === "PROPAL")!.tauxDePassage).toBeLessThanOrEqual(100);

    const candidat = await creerCandidatEnBase({ etape: "SOURCING" });
    attendreReussite(await passer(candidat.id, "PROPAL", { propositionContrat: "SALARIE" }));
    const tableau = await lireTableauRecrutement({ portee: "groupe" });
    expect(tableau.entonnoir.find((marche) => marche.etape === "EC1")!.sautes).toBeGreaterThanOrEqual(1);
  });

  it("règle éteinte : on avance d'une étape à la fois, l'EC1 est exigé", async () => {
    await enProduction(async () => {
      expect(recrutement.sautPermis("SOURCING", "PROPAL")).toBe(false);
      expect(recrutement.sautPermis("EC1", "RH_PLUS")).toBe(false);
      const candidat = await creerCandidatEnBase({ etape: "SOURCING" });
      expect(attendreEchec(await passer(candidat.id, "PROPAL")).message).toContain("une étape à la fois");
      const verification = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));
      expect(verification.rhPlusDirect).toBeNull();
      expect(verification.express).toBe(false);
    });
  });
});
