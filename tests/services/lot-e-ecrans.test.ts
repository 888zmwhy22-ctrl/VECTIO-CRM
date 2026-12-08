/**
 * =============================================================================
 *  Lot E — les écrans
 * =============================================================================
 *  Le statut d'une personne d'un clic, l'étape de signature nommée par lui,
 *  un champ de compte modifié sur place par le service ordinaire, et la
 *  cartographie qui dit à qui chacun reporte sans nommer un contact caché.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { changerStatutPersonne } from "@/lib/services/candidats";
import { modifierChampCompte } from "@/lib/services/comptes";
import { lireCartographie } from "@/lib/services/intelligence-compte";
import { libelleEtapeRecrutement, statutPersonneDe } from "@/lib/referentiels";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerCompte, creerContact, creerUtilisateur } from "../outils";

describe("le libellé de l'étape de signature (E5)", () => {
  it("dit le statut, et garde « RH+ » quand on ne le sait pas", () => {
    expect(libelleEtapeRecrutement("RH_PLUS", "SALARIE")).toBe("RH+ (CDI / CDD)");
    expect(libelleEtapeRecrutement("RH_PLUS", "FREELANCE")).toBe("Signé freelance");
    expect(libelleEtapeRecrutement("RH_PLUS", "PORTAGE")).toBe("Signé portage");
    expect(libelleEtapeRecrutement("RH_PLUS", "EXTERNE")).toBe("Signé sous-traitance");
    expect(libelleEtapeRecrutement("RH_PLUS", null)).toBe("RH+");
    expect(libelleEtapeRecrutement("PROPAL", "FREELANCE")).toBe("Propal");
  });
});

describe("le statut de la personne en un clic (E4)", () => {
  it("écrit le type de contrat et le contrat de travail, journalisé", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id, typeContrat: "FREELANCE" });

    attendreReussite(await changerStatutPersonne(candidat.id, { statut: "SALARIE_CDD" }, contexteDUn(bm)));
    let fiche = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(fiche).toMatchObject({ typeContrat: "SALARIE", contratTravail: "CDD" });
    expect(statutPersonneDe(fiche)).toBe("SALARIE_CDD");

    attendreReussite(await changerStatutPersonne(candidat.id, { statut: "EXTERNE" }, contexteDUn(bm)));
    fiche = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(statutPersonneDe(fiche)).toBe("EXTERNE");
    // Un statut non salarié ne touche pas au contrat de travail (règle 5).
    expect(fiche.contratTravail).toBe("CDD");

    const journal = await db.journalModification.findMany({ where: { objet: "CANDIDAT", objetId: candidat.id, champ: "typeContrat" }, orderBy: { creeLe: "asc" } });
    expect(journal.length).toBeGreaterThanOrEqual(2);
  });

  it("suit la Propal quand elle a fixé le statut, et refuse un statut inconnu ou un collègue", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const cree = await creerCandidatEnBase({ proprietaireId: bm.id, typeContrat: "LES_DEUX" });
    const candidat = await db.candidat.update({ where: { id: cree.id }, data: { propositionContrat: "SALARIE" } });
    attendreReussite(await changerStatutPersonne(candidat.id, { statut: "PORTAGE" }, contexteDUn(bm)));
    const fiche = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(fiche).toMatchObject({ typeContrat: "PORTAGE", propositionContrat: "PORTAGE" });

    attendreEchec(await changerStatutPersonne(candidat.id, { statut: "STAGIAIRE" }, contexteDUn(bm)));
    attendreEchec(await changerStatutPersonne(candidat.id, { statut: "FREELANCE" }, contexteDUn(collegue)));
  });
});

describe("la vue d'ensemble d'un compte se modifie sur place (E7)", () => {
  it("un champ change, les autres restent, le journal le dit", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const compte = await db.compte.update({ where: { id: (await creerCompte()).id }, data: { proprietaireId: bm.id, ville: "Lyon", secteur: "Banque" } });
    attendreReussite(await modifierChampCompte(compte.id, { champ: "ville", valeur: "Paris" }, contexteDUn(bm)));
    const fiche = await db.compte.findUniqueOrThrow({ where: { id: compte.id } });
    expect(fiche).toMatchObject({ ville: "Paris", secteur: "Banque", proprietaireId: bm.id });
    const ligne = await db.journalModification.findFirst({ where: { objet: "COMPTE", objetId: compte.id, champ: "ville" } });
    expect(ligne).not.toBeNull();
  });

  it("refuse un champ hors liste (le porteur ne se change pas ainsi) et une valeur invalide", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const compte = await db.compte.update({ where: { id: (await creerCompte()).id }, data: { proprietaireId: bm.id } });
    attendreEchec(await modifierChampCompte(compte.id, { champ: "proprietaireId", valeur: "x" }, contexteDUn(bm)));
    attendreEchec(await modifierChampCompte(compte.id, { champ: "codeNaf", valeur: "pas un code" }, contexteDUn(bm)));
  });
});

describe("la cartographie dit à qui chacun reporte (E7)", () => {
  it("nomme un supérieur visible, jamais un supérieur hors périmètre", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    const collegue = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    const compte = await db.compte.update({ where: { id: (await creerCompte()).id }, data: { proprietaireId: bm.id } });
    const chef = await creerContact({ prenom: "Claire", nom: "Chef", compteId: compte.id, proprietaireId: bm.id });
    const cache = await creerContact({ prenom: "Paul", nom: "Caché", compteId: compte.id, proprietaireId: collegue.id });
    const a = await creerContact({ prenom: "Anne", nom: "Agent", compteId: compte.id, proprietaireId: bm.id }).then((c) => db.contact.update({ where: { id: c.id }, data: { managerId: chef.id } }));
    const b = await creerContact({ prenom: "Bob", nom: "Bas", compteId: compte.id, proprietaireId: bm.id }).then((c) => db.contact.update({ where: { id: c.id }, data: { managerId: cache.id } }));

    // Un supérieur rattaché à un AUTRE compte (la maison-mère, par exemple) :
    // nommé s'il est visible, comme les autres.
    const ailleurs = await db.compte.update({ where: { id: (await creerCompte("Maison-mère")).id }, data: { proprietaireId: bm.id } });
    const directeur = await creerContact({ prenom: "Dora", nom: "Directrice", compteId: ailleurs.id, proprietaireId: bm.id });
    const c = await creerContact({ prenom: "Carl", nom: "Côté", compteId: compte.id, proprietaireId: bm.id }).then((x) =>
      db.contact.update({ where: { id: x.id }, data: { managerId: directeur.id } }),
    );

    const carte = attendreReussite(await lireCartographie(compte.id, contexteDUn(bm)));
    const personnes = carte.comptes.flatMap((c) => c.directions.flatMap((d) => d.personnes));
    expect(personnes.find((p) => p.id === a.id)?.reporteA).toEqual({ id: chef.id, nom: "Claire Chef" });
    expect(personnes.find((p) => p.id === b.id)?.reporteA).toBe("HORS_PERIMETRE");
    expect(personnes.some((p) => p.id === cache.id)).toBe(false);
    expect(personnes.find((p) => p.id === c.id)?.reporteA).toEqual({ id: directeur.id, nom: "Dora Directrice" });
  });
});

describe("le tableau de bord ouvre n'importe quelle semaine (E9)", () => {
  it("un jour quelconque, passé compris, mène à SA semaine", async () => {
    const { lireTableauDeBord } = await import("@/lib/services/tableau-de-bord");
    const bm = await creerUtilisateur("MANAGER");
    const tableau = attendreReussite(
      await lireTableauDeBord({ periodicite: "SEMAINE", debutPeriode: "2026-03-04" }, contexteDUn(bm), new Date(2026, 11, 8, 10)),
    );
    expect(tableau?.debutPeriode).toBe("2026-03-02");
    // Les sept chiffres d'activité ont leur jauge, objectif ou non : les taux
    // de transformation s'en servent.
    expect(tableau?.jauges.map((jauge) => jauge.indicateur)).toEqual(expect.arrayContaining(["P_PLUS", "RDV", "RT", "R_PLUS", "D_PLUS"]));
  });
});
