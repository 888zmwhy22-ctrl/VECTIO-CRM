/**
 * Corrections terrain V1, point 10 : le SIRET des comptes.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { erreurSiret, normaliserNumero, sirenDuSiret } from "@/lib/siret";
import * as comptes from "@/lib/services/comptes";
import { appliquerAnnuaire, consulterAnnuaire } from "@/lib/services/annuaire";
import { attendreEchec, attendreReussite, contexteDUn, creerCompte, creerUtilisateur } from "../outils";

const SIRET = "73282932000074";
const AUTRE_ETABLISSEMENT = "73282932000157";

describe("le contrôle du SIRET", () => {
  it("14 chiffres, espaces tolérés, clé de Luhn", () => {
    expect(erreurSiret(normaliserNumero("732 829 320 00074"))).toBeNull();
    expect(erreurSiret("73282932000075")).toBe("CLE");
    expect(erreurSiret("7328293200007")).toBe("FORMAT");
    expect(sirenDuSiret(SIRET)).toBe("732829320");
  });

  it("accepte les établissements de La Poste, hors Luhn mais multiples de 5", () => {
    expect(erreurSiret("35600000000010")).toBeNull();
  });
});

describe("le SIRET sur un compte", () => {
  it("remplit le SIREN, refuse un SIREN contraire", async () => {
    const createur = await creerUtilisateur("MANAGER");
    const cree = attendreReussite(await comptes.creerCompte({ nom: "Alpha Conseil", statut: "PROSPECT", typeCompte: "CLIENT_FINAL", siret: "732 829 320 00074" }, contexteDUn(createur)));
    expect([cree.siret, cree.siren]).toEqual([SIRET, "732829320"]);

    const contraire = attendreEchec(
      await comptes.creerCompte({ nom: "Beta Conseil", statut: "PROSPECT", typeCompte: "CLIENT_FINAL", siret: "35600000000010", siren: "732829320" }, contexteDUn(createur)),
    );
    expect(contraire.message).toContain("Un compte = une société");
  });

  it("même SIRET ou même SIREN : refus, avec la fiche existante", async () => {
    const createur = await creerUtilisateur("MANAGER");
    attendreReussite(await comptes.creerCompte({ nom: "Gamma", statut: "PROSPECT", typeCompte: "CLIENT_FINAL", siret: SIRET }, contexteDUn(createur)));
    const memeSiret = attendreEchec(
      await comptes.creerCompte({ nom: "Delta", statut: "PROSPECT", typeCompte: "CLIENT_FINAL", siret: SIRET }, contexteDUn(createur)),
    );
    expect(memeSiret.message).toContain("Gamma");
    // Un autre établissement de la même société : même SIREN, même compte.
    const memeSiren = attendreEchec(
      await comptes.creerCompte({ nom: "Epsilon", statut: "PROSPECT", typeCompte: "CLIENT_FINAL", siret: AUTRE_ETABLISSEMENT }, contexteDUn(createur)),
    );
    expect(memeSiren.message).toContain("Gamma");
  });

  it("un client sans SIRET l'exige à sa prochaine modification", async () => {
    const createur = await creerUtilisateur("FOUNDER");
    const compte = await creerCompte("Client Historique", { sansSiret: true });
    await db.compte.update({ where: { id: compte.id }, data: { dejaClientAvantCrm: true, proprietaireId: createur.id } });
    const modification = { nom: "Client Historique", statut: "CLIENT", typeCompte: "CLIENT_FINAL" };
    const refus = attendreEchec(await comptes.modifierCompte(compte.id, modification, contexteDUn(createur)));
    expect(refus.message).toContain("SIRET");
    attendreReussite(await comptes.modifierCompte(compte.id, { ...modification, siret: SIRET }, contexteDUn(createur)));
  });
});

describe("l'Annuaire des entreprises", () => {
  const reponse = (fermee: boolean) => async () => ({
    results: [
      {
        siren: "732829320",
        nom_complet: "ALPHA CONSEIL",
        nom_raison_sociale: "ALPHA CONSEIL SAS",
        etat_administratif: "A",
        siege: { siret: SIRET, adresse: "12 RUE DE LA PAIX 75002 PARIS", code_postal: "75002", libelle_commune: "PARIS", etat_administratif: fermee ? "F" : "A" },
        matching_etablissements: [],
      },
    ],
  });

  it("propose, signale un établissement fermé, et ne remplit que les champs vides", async () => {
    const createur = await creerUtilisateur("FOUNDER");
    const compte = await creerCompte("Alpha", { sansSiret: true });
    await db.compte.update({ where: { id: compte.id }, data: { siret: SIRET, ville: "Lyon", proprietaireId: createur.id } });

    const proposition = attendreReussite(await consulterAnnuaire(compte.id, contexteDUn(createur), reponse(true)));
    expect(proposition.fiche.etablissementFerme).toBe(true);
    expect(proposition.champs.find((champ) => champ.champ === "adresse")).toMatchObject({ propose: "12 RUE DE LA PAIX", remplissable: true });
    expect(proposition.champs.find((champ) => champ.champ === "ville")).toMatchObject({ actuel: "Lyon", remplissable: false });

    const complete = attendreReussite(
      await appliquerAnnuaire(compte.id, { adresse: "12 RUE DE LA PAIX", codePostal: "75002", ville: "PARIS" }, contexteDUn(createur)),
    );
    expect([complete.adresse, complete.codePostal, complete.ville]).toEqual(["12 RUE DE LA PAIX", "75002", "Lyon"]);
  });
});
