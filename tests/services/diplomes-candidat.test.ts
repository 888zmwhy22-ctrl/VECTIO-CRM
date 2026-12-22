/**
 * =============================================================================
 *  Le diplôme d'un candidat (22/12/2026, partie D)
 * =============================================================================
 *  Une ligne de `formations` de nature « DIPLOME », saisie sur la fiche :
 *  - elle s'ajoute, se corrige, se retire (archivée) et s'affiche ;
 *  - elle se lit comme la FICHE (règle du vivier), jamais par le dossier RH ;
 *  - une formation RH d'un consultant n'est pas un diplôme, et un diplôme
 *    n'entre pas dans son dossier RH — dans les deux sens.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as rh from "@/lib/services/competences";
import * as diplomes from "@/lib/services/diplomes-candidat";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-12-10T10:00:00");

describe("ajouter un diplôme sur la fiche candidat", () => {
  it("intitulé, école et année s'enregistrent, se journalisent et s'affichent", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id });
    const ctx = contexteDUn(bm);

    const cree = attendreReussite(
      await diplomes.ajouterDiplome(candidat.id, { intitule: "BTS électrotechnique", organisme: "Lycée Jean-Jaurès", annee: "2019" }, ctx, MAINTENANT),
    );
    attendreReussite(await diplomes.ajouterDiplome(candidat.id, { intitule: "Diplôme d'ingénieur" }, ctx, MAINTENANT));

    const lus = attendreReussite(await diplomes.listerDiplomesDuCandidat(candidat.id, ctx));
    expect(lus.map((d) => [d.intitule, d.organisme, d.annee])).toEqual([
      ["BTS électrotechnique", "Lycée Jean-Jaurès", 2019],
      ["Diplôme d'ingénieur", null, null],
    ]);
    const enBase = await db.formation.findUniqueOrThrow({ where: { id: cree.id } });
    expect(enBase.nature).toBe("DIPLOME");
    expect(enBase.debutLe.getFullYear()).toBe(2019);
    expect(await db.journalModification.count({ where: { objet: "DIPLOME", objetId: cree.id, action: "CREATION" } })).toBe(1);

    // Corriger, puis retirer : rien ne se supprime.
    attendreReussite(await diplomes.modifierDiplome(cree.id, { annee: "2020" }, ctx, MAINTENANT));
    expect((await db.formation.findUniqueOrThrow({ where: { id: cree.id } })).annee).toBe(2020);
    expect(await db.journalModification.count({ where: { objet: "DIPLOME", objetId: cree.id, champ: "annee" } })).toBe(1);
    attendreReussite(await diplomes.archiverDiplome(cree.id, ctx, MAINTENANT));
    expect(attendreReussite(await diplomes.listerDiplomesDuCandidat(candidat.id, ctx)).map((d) => d.id)).not.toContain(cree.id);
    expect(await db.formation.count({ where: { id: cree.id } })).toBe(1);
  });

  it("refuse un intitulé vide, une année inventée ; rien en « voir comme »", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id });
    const ctx = contexteDUn(bm);
    expect(attendreEchec(await diplomes.ajouterDiplome(candidat.id, { intitule: "  " }, ctx)).code).toBe("VALIDATION");
    expect(attendreEchec(await diplomes.ajouterDiplome(candidat.id, { intitule: "BTS", annee: "1890" }, ctx)).code).toBe("VALIDATION");
    expect(attendreEchec(await diplomes.ajouterDiplome(candidat.id, { intitule: "BTS", annee: "deux mille" }, ctx)).code).toBe("VALIDATION");
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const voirComme = contexteDUn(bm, { observateur: { utilisateurId: fondateur.id, prenom: "F", nom: "G", depuisLe: MAINTENANT } });
    attendreEchec(await diplomes.ajouterDiplome(candidat.id, { intitule: "BTS" }, voirComme));
    expect(await db.formation.count({ where: { candidatId: candidat.id } })).toBe(0);
  });
});

describe("la visibilité suit le vivier, pas le dossier RH", () => {
  it("un collègue qui voit le candidat lit son diplôme sans aucun droit RH ; il ne l'écrit pas sans le droit sur la fiche", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const collegue = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id });
    attendreReussite(await diplomes.ajouterDiplome(candidat.id, { intitule: "Master qualité", annee: "2021" }, contexteDUn(porteur)));

    // Un candidat du vivier (sans mission) se voit de tous : son diplôme aussi.
    const lu = attendreReussite(await diplomes.listerDiplomesDuCandidat(candidat.id, contexteDUn(collegue)));
    expect(lu.map((d) => d.intitule)).toEqual(["Master qualité"]);
    expect(await rh.peutVoirLeDossierRh({ genre: "CANDIDAT", id: candidat.id }, contexteDUn(collegue))).toBe(false);
    // Écrire demande le droit de MODIFIER la fiche, comme une expérience.
    attendreEchec(await diplomes.ajouterDiplome(candidat.id, { intitule: "BTS" }, contexteDUn(collegue)));
  });
});

describe("une formation RH n'est pas un diplôme, et réciproquement", () => {
  it("dans les deux sens, sur la fiche d'un consultant", async () => {
    const directeur = await creerUtilisateur("DIRECTEUR");
    const manager = await creerUtilisateur("MANAGER", { responsableId: directeur.id });
    const consultant = await creerCandidatEnBase({ proprietaireId: manager.id, statut: "CONSULTANT", typeContrat: "SALARIE" });
    await db.candidat.update({ where: { id: consultant.id }, data: { managerId: manager.id, entreeLe: new Date("2025-01-06T00:00:00") } });
    const personne = { genre: "CANDIDAT" as const, id: consultant.id };
    const ctx = contexteDUn(manager);

    const formation = attendreReussite(
      await rh.ajouterFormation(personne, { intitule: "Habilitation électrique B1V", debutLe: "2026-03-02", dureeHeures: 14 }, ctx),
    );
    const diplome = attendreReussite(await diplomes.ajouterDiplome(consultant.id, { intitule: "BTS électrotechnique", annee: "2019" }, ctx));

    // Le dossier RH ne voit que la formation…
    const dossier = attendreReussite(await rh.lireDossierRh(personne, ctx, MAINTENANT));
    expect(dossier.formations.map((f) => f.id)).toEqual([formation.id]);
    // …et la carte « Diplômes » que le diplôme.
    expect(attendreReussite(await diplomes.listerDiplomesDuCandidat(consultant.id, ctx)).map((d) => d.id)).toEqual([diplome.id]);

    // Un geste de l'un ne touche pas l'autre.
    expect(attendreEchec(await diplomes.archiverDiplome(formation.id, ctx)).code).toBe("INTROUVABLE");
    expect(attendreEchec(await rh.archiverElementRh("FORMATION", diplome.id, ctx)).code).toBe("INTROUVABLE");
    expect((await db.formation.findUniqueOrThrow({ where: { id: formation.id } })).nature).toBe("FORMATION");
  });

  it("l'anonymisation vide l'école et l'année d'un diplôme, et laisse les formations RH", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id });
    const diplome = attendreReussite(
      await diplomes.ajouterDiplome(candidat.id, { intitule: "BTS électrotechnique", organisme: "Lycée Jean-Jaurès", annee: "2019" }, contexteDUn(bm)),
    );
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(await anonymiserCandidat(candidat.id, contexteDUn(fondateur), MAINTENANT));
    const relu = await db.formation.findUniqueOrThrow({ where: { id: diplome.id } });
    expect([relu.intitule, relu.organisme, relu.annee]).toEqual(["BTS électrotechnique", null, null]);
  });
});
