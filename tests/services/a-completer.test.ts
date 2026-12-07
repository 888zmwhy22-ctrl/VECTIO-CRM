/**
 * « À compléter » (chantier « Simplification », lot S3) : ce que les rappels
 * ont laissé passer revient dans Ma journée, calculé depuis les fiches, chez
 * qui les suit — et disparaît dès que la donnée est saisie.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { lireACompleter } from "@/lib/services/a-completer";
import {
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  enProduction,
  joindreDocument,
} from "../outils";

const MAINTENANT = new Date();

describe("« À compléter »", () => {
  it("rassemble les rappels de mes fiches, et seulement des miennes", async () => {
    const moi = await creerUtilisateur("MANAGER", { prenom: "Inès" });
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Paul" });

    // Un candidat passé en EC1 sans sa disponibilité, un autre en RH+ sans contrat.
    const enEc1 = await creerCandidatEnBase({
      etape: "EC1",
      proprietaireId: moi.id,
      autorisationTravail: "UE",
    });
    const signe = await creerCandidatEnBase({
      etape: "RH_PLUS",
      statut: "CONSULTANT",
      proprietaireId: moi.id,
      autorisationTravail: "UE",
    });
    await creerCandidatEnBase({ etape: "EC1", proprietaireId: collegue.id });

    // Une mission démarrée sans ordre de mission, chez un client sans SIRET.
    const compte = await creerCompte("Nova Retail", { sansSiret: true });
    const besoin = await creerBesoinEnBase({
      compteId: compte.id,
      proprietaireId: moi.id,
    });
    const mission = await creerMissionEnBase({
      candidatId: signe.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: moi.id,
    });

    const { lignes } = await lireACompleter(contexteDUn(moi), MAINTENANT);
    const cles = lignes.map((ligne) => ligne.cle);
    expect(cles).toContain(`${enEc1.id}:CANDIDAT_DISPONIBILITE`);
    expect(cles).toContain(`${signe.id}:CANDIDAT_CONTRAT_SIGNE`);
    expect(cles).toContain(`${mission.id}:ORDRE_MISSION`);
    expect(cles).toContain(`${compte.id}:SIRET`);
    // Le candidat du collègue n'est pas à moi : rien de lui ici.
    expect(lignes.every((ligne) => !ligne.ou.includes("Paul"))).toBe(true);
    expect(
      lignes
        .filter((ligne) => ligne.href.startsWith("/candidats/"))
        .map((ligne) => ligne.href),
    ).not.toContain(expect.stringContaining("undefined"));

    // La donnée saisie, la ligne disparaît : rien n'est stocké.
    await joindreDocument(signe.id, "CONTRAT");
    await joindreDocument(signe.id, "ORDRE_MISSION", mission.id);
    const apres = (
      await lireACompleter(contexteDUn(moi), MAINTENANT)
    ).lignes.map((ligne) => ligne.cle);
    expect(apres).not.toContain(`${signe.id}:CANDIDAT_CONTRAT_SIGNE`);
    expect(apres).not.toContain(`${mission.id}:ORDRE_MISSION`);
  });

  it("un RDV réalisé sans compte rendu se rappelle à son auteur", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const compte = await creerCompte("Méridien Tech");
    const hier = new Date(MAINTENANT.getTime() - 86_400_000);
    const rdv = await db.activite.create({
      data: {
        type: "RDV",
        sens: "SORTANT",
        sujet: "Point",
        dateActivite: hier,
        compteId: compte.id,
        auteurId: moi.id,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "REALISE",
      },
    });

    const { lignes } = await lireACompleter(contexteDUn(moi), MAINTENANT);
    expect(lignes.map((ligne) => ligne.cle)).toContain(
      `${rdv.id}:COMPTE_RENDU`,
    );
  });

  it("vide quand la règle est éteinte (production) : tout bloquait, rien n'a pu passer", async () => {
    const moi = await creerUtilisateur("MANAGER");
    await creerCandidatEnBase({ etape: "EC1", proprietaireId: moi.id });
    expect(
      await enProduction(() => lireACompleter(contexteDUn(moi), MAINTENANT)),
    ).toEqual({ total: 0, lignes: [] });
  });
});
