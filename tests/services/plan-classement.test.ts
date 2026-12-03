/**
 * Lot 11a — Le plan de classement : réservé, journalisé, un code figé, une
 * règle qui ne change pas le passé.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  enregistrerProcessus,
  enregistrerRegleClassement,
  enregistrerTypeDocumentaire,
  lirePlanClassement,
} from "@/lib/services/plan-classement";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

let compteur = 0;

const MAINTENANT = new Date("2026-12-03T10:00:00");
const code = () => `Q${Date.now().toString(36).toUpperCase()}${(compteur += 1)}`;

describe("le plan de classement", () => {
  it("se lit et se règle par le seul COSMIC FOUNDER (D1)", async () => {
    for (const habilitation of ["FOUNDER", "DIRECTEUR", "MANAGER"]) {
      const autre = contexteDUn(await creerUtilisateur(habilitation));
      expect(attendreEchec(await lirePlanClassement(autre)).code, habilitation).toBe("DROIT");
      expect(attendreEchec(await enregistrerProcessus({ code: "QSE", libelle: "Qualité" }, autre)).code).toBe("DROIT");
    }
    const plan = attendreReussite(await lirePlanClassement(contexteDUn(await creerUtilisateur("COSMIC_FOUNDER")), MAINTENANT));
    expect(plan.processus.map((p) => p.code)).toEqual(expect.arrayContaining(["COM", "GRH", "FIN", "MGT"]));
    expect(plan.piecesNonClassees).toEqual([]);
    expect(plan.regleEnVigueur?.gabaritChemin).toBe("{societe}/{processus}/{type}/{annee}/{fiche}");
    // Aucune durée inventée (D5).
    expect(plan.types.every((t) => t.dureeConservationMois === null)).toBe(true);
  });

  it("un processus se crée, se corrige, se retire — son code ne bouge pas, et le journal le dit", async () => {
    const fondateur = contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
    const c = code();
    const cree = attendreReussite(await enregistrerProcessus({ code: c.toLowerCase(), libelle: "Qualité, sécurité", ordre: "5" }, fondateur));
    expect(cree.code).toBe(c);
    const retire = attendreReussite(await enregistrerProcessus({ code: c, libelle: "QSE", ordre: "5", actif: "false" }, fondateur));
    expect(retire).toMatchObject({ id: cree.id, libelle: "QSE", actif: false });
    const lignes = await db.journalModification.findMany({ where: { objet: "PROCESSUS_DOCUMENTAIRE", objetId: cree.id } });
    expect(lignes.map((l) => l.champ)).toEqual(expect.arrayContaining(["libelle", "actif"]));
    expect(attendreEchec(await enregistrerProcessus({ code: "a b", libelle: "x" }, fondateur)).code).toBe("VALIDATION");
  });

  it("un type : conservation avec son point de départ, pas de pièce inventée, pas de nature changée", async () => {
    const fondateur = contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
    const contrat = { code: "CONTRAT", libelle: "Contrat signé", nature: "PIECE", processusCode: "GRH" };
    expect(attendreEchec(await enregistrerTypeDocumentaire({ ...contrat, dureeConservationMois: "60" }, fondateur)).message).toContain("point de départ");
    const regle = attendreReussite(
      await enregistrerTypeDocumentaire({ ...contrat, dureeConservationMois: "60", departConservation: "DEPART_SALARIE" }, fondateur),
    );
    expect(regle).toMatchObject({ dureeConservationMois: 60, departConservation: "DEPART_SALARIE" });
    expect(attendreEchec(await enregistrerTypeDocumentaire({ ...contrat, nature: "MODELE" }, fondateur)).message).toContain("nature");
    expect(attendreEchec(await enregistrerTypeDocumentaire({ ...contrat, code: code() }, fondateur)).message).toContain("CRM connaît");

    const nature = attendreReussite(await enregistrerTypeDocumentaire({ code: code(), libelle: "Enregistrement", nature: "MODELE", processusCode: "MGT" }, fondateur));
    expect(nature.nature).toBe("MODELE");
    expect(attendreEchec(await enregistrerTypeDocumentaire({ code: code(), libelle: "x", nature: "MODELE", processusCode: "ZZZ" }, fondateur)).code).toBe("INTROUVABLE");
  });

  it("la règle : jamais dans le passé, un jeton inconnu refusé, une version à venir se corrige", async () => {
    const fondateur = contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
    const base = { gabaritChemin: "{societe}/{processus}/{type}/{annee}/{fiche}", gabaritCode: "{type}-{processus}-{numero}" };
    expect(attendreEchec(await enregistrerRegleClassement({ ...base, dateEffet: "2026-12-02" }, fondateur, MAINTENANT)).message).toContain("passé");
    expect(
      attendreEchec(await enregistrerRegleClassement({ ...base, dateEffet: "2031-01-01", gabaritChemin: "{societe}/{nom}/{fiche}" }, fondateur, MAINTENANT)).message,
    ).toContain("{nom}");
    const v = attendreReussite(await enregistrerRegleClassement({ ...base, dateEffet: "2031-01-01" }, fondateur, MAINTENANT));
    const corrigee = attendreReussite(
      await enregistrerRegleClassement({ ...base, dateEffet: "2031-01-01", gabaritChemin: "{societe}/{type}/{fiche}" }, fondateur, MAINTENANT),
    );
    expect(corrigee.id).toBe(v.id);
    expect(await db.journalModification.count({ where: { objet: "REGLE_CLASSEMENT", objetId: v.id, champ: "gabaritChemin" } })).toBe(2);
  });
});
