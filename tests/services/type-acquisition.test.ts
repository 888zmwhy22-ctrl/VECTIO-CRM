/**
 * =============================================================================
 *  Type d'acquisition d'un candidat : Annonce / Sourcing (21/12/2026)
 * =============================================================================
 *  Orthogonal à la source (l'outil). On éprouve : la saisie au sourcing
 *  éclair, l'import (non destructif : « Non précisé » est la case vide), la
 *  modification sur place journalisée, et la ventilation « Par type
 *  d'acquisition » sur les mêmes faits que « Par source ».
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImportCandidats, lireTypeAcquisition } from "@/lib/import/moteur-import-candidats";
import { modifierChampCandidat } from "@/lib/services/candidats";
import type { EvenementRecrutement } from "@/lib/services/indicateurs";
import { lireOriginesEtSources } from "@/lib/services/origines-et-sources";
import { sourcerCandidat } from "@/lib/services/sourcing";
import { tableauParTypeAcquisition } from "@/lib/services/tableau-de-bord";
import { attendreEchec, attendreReussite, contexteDe, contexteDuCode, contexteDUn, creerCandidatEnBase, creerUtilisateur, unique } from "../outils";

const MAINTENANT = new Date("2026-12-21T10:00:00");

describe("à la création", () => {
  it("le sourcing éclair enregistre le type choisi ; sans choix, « Non précisé »", async () => {
    const recruteur = await creerUtilisateur("MANAGER");
    const base = { prenom: "Ana", source: "LINKEDIN", entite: "mistral" };
    const annonce = attendreReussite(
      await sourcerCandidat({ issue: "FICHE", candidat: { ...base, nom: `Annonce${unique()}`, typeAcquisition: "ANNONCE" } }, null, contexteDUn(recruteur), MAINTENANT),
    );
    const sansChoix = attendreReussite(
      await sourcerCandidat({ issue: "FICHE", candidat: { ...base, nom: `Rien${unique()}` } }, null, contexteDUn(recruteur), MAINTENANT),
    );
    expect((await db.candidat.findUniqueOrThrow({ where: { id: annonce.candidatId } })).typeAcquisition).toBe("ANNONCE");
    expect((await db.candidat.findUniqueOrThrow({ where: { id: sansChoix.candidatId } })).typeAcquisition).toBe("NON_PRECISE");
  });

  it("une valeur hors référentiel est refusée", async () => {
    const recruteur = await creerUtilisateur("MANAGER");
    attendreEchec(
      await sourcerCandidat(
        { issue: "FICHE", candidat: { prenom: "X", nom: `Faux${unique()}`, source: "LINKEDIN", entite: "mistral", typeAcquisition: "COOPTE" } },
        null,
        contexteDUn(recruteur),
        MAINTENANT,
      ),
    );
  });
});

describe("à l'import", () => {
  it("lit « annonce » et « sourcing » sans deviner le reste", () => {
    expect(lireTypeAcquisition("Réponse à annonce")).toBe("ANNONCE");
    expect(lireTypeAcquisition("Candidature")).toBe("ANNONCE");
    expect(lireTypeAcquisition("Sourcing")).toBe("SOURCING");
    expect(lireTypeAcquisition("Chasse")).toBe("SOURCING");
    expect(lireTypeAcquisition("Salon")).toBeNull();
    expect(lireTypeAcquisition(null)).toBeNull();
  });

  it("crée avec le type, remplit un « Non précisé », ne remplace jamais un type choisi", async () => {
    const marque = unique().replace(/\d/g, "x");
    const email1 = `annonce-${marque}@exemple.test`;
    const email2 = `deja-${marque}@exemple.test`;
    const email3 = `vide-${marque}@exemple.test`;
    await creerCandidatEnBase({ prenom: "Deja", nom: `Choisi${marque}`, email: email2 });
    await db.candidat.update({ where: { email: email2 }, data: { typeAcquisition: "SOURCING" } });
    await creerCandidatEnBase({ prenom: "Vide", nom: `Vide${marque}`, email: email3 });

    const lot = await db.importBatch.create({ data: { nomFichier: "suivi.xlsx", tailleOctets: 1, objet: "CANDIDAT" } });
    await executerImportCandidats({
      batchId: lot.id,
      entite: "mistral",
      lignes: [
        ["Nouveau", `Nouveau${marque}`, email1, "Annonce"],
        ["Deja", `Choisi${marque}`, email2, "Annonce"],
        ["Vide", `Vide${marque}`, email3, "Annonce"],
      ],
      correspondance: { 0: "prenom", 1: "nom", 2: "email", 3: "typeAcquisition" },
      contexte: contexteDe(null, { origine: "IMPORT", ...contexteDuCode("COSMIC_FOUNDER") }),
      maintenant: MAINTENANT,
    });
    const type = async (email: string) => (await db.candidat.findUniqueOrThrow({ where: { email } })).typeAcquisition;
    expect(await type(email1)).toBe("ANNONCE");
    expect(await type(email2)).toBe("SOURCING");
    expect(await type(email3)).toBe("ANNONCE");
  });
});

describe("sur la fiche, sur place", () => {
  it("se modifie, se journalise, refuse une valeur inconnue et rien en « voir comme »", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id });
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "typeAcquisition", valeur: "SOURCING" }, contexteDUn(porteur)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).typeAcquisition).toBe("SOURCING");
    const journal = await db.journalModification.findMany({ where: { objet: "CANDIDAT", objetId: candidat.id, champ: "typeAcquisition" } });
    expect(journal).toHaveLength(1);

    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "typeAcquisition", valeur: "INCONNU" }, contexteDUn(porteur)));
    const observateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreEchec(
      await modifierChampCandidat(
        candidat.id,
        { champ: "typeAcquisition", valeur: "ANNONCE" },
        contexteDUn(porteur, { observateur: { utilisateurId: observateur.id, prenom: "O", nom: "B", depuisLe: MAINTENANT } }),
      ),
    );
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).typeAcquisition).toBe("SOURCING");
  });
});

describe("la ventilation « Par type d'acquisition »", () => {
  it("regroupe les faits par type, une ligne par type même à zéro, sur les membres seulement", () => {
    const fait = (indicateur: EvenementRecrutement["indicateur"], typeAcquisition: string, personneId: string | null = "p1"): EvenementRecrutement => ({
      indicateur,
      date: MAINTENANT,
      personneId,
      source: "LINKEDIN",
      typeAcquisition,
      candidatId: "c",
      candidat: "C",
      precision: null,
      besoinId: null,
    });
    const lignes = tableauParTypeAcquisition(
      [fait("SOURCE", "ANNONCE"), fait("SOURCE", "ANNONCE"), fait("RT", "SOURCING"), fait("SOURCE", "SOURCING", "autre"), fait("SOURCE", "NON_PRECISE", null)],
      ["p1"],
    );
    const ligne = (code: string) => lignes.find((l) => l.code === code);
    expect(lignes.map((l) => l.code)).toEqual(["ANNONCE", "SOURCING", "NON_PRECISE"]);
    expect(ligne("ANNONCE")?.compte).toMatchObject({ SOURCE: 2, RT: 0 });
    expect(ligne("SOURCING")?.compte).toMatchObject({ SOURCE: 0, RT: 1 });
    expect(ligne("NON_PRECISE")?.libelle).toBe("Non précisé");
  });

  it("sur Indicateurs qualité, elle compte EXACTEMENT les mêmes faits que « Par source »", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    for (const typeAcquisition of ["ANNONCE", "SOURCING", "ANNONCE"]) {
      const c = await creerCandidatEnBase({ proprietaireId: bm.id, sourceParId: bm.id, source: "LINKEDIN" });
      await db.candidat.update({ where: { id: c.id }, data: { typeAcquisition } });
    }
    const lu = attendreReussite(await lireOriginesEtSources({ societe: "groupe", mois: "2026-12" }, contexteDUn(founder), MAINTENANT));
    const total = (lignes: { compte: Record<string, number> }[], indicateur: string) => lignes.reduce((s, l) => s + l.compte[indicateur], 0);
    for (const indicateur of ["SOURCE", "ENTRETIEN", "CV_ENVOYE", "RT", "R_PLUS", "RH_PLUS"]) {
      expect(total(lu.parTypeAcquisition, indicateur), indicateur).toBe(total(lu.parSource, indicateur));
    }
    expect(lu.parTypeAcquisition.find((l) => l.code === "ANNONCE")!.compte.SOURCE).toBeGreaterThanOrEqual(2);
  });
});
