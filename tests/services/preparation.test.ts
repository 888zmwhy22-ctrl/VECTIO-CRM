/**
 * =============================================================================
 *  Préparation d'un rendez-vous
 * =============================================================================
 *  Une fiche de synthèse assemblée à la demande. Deux choses s'y vérifient,
 *  et elles ne se voient pas à l'œil nu :
 *
 *    1. LE CLOISONNEMENT TIENT. Les comptes sont partagés, pas les affaires :
 *       un commercial qui ouvre la fiche d'un client suivi aussi par une
 *       autre équipe ne doit pas y lire leurs besoins. Et ce qui est caché
 *       est COMPTÉ, parce qu'un silence laisserait croire qu'il n'y a rien.
 *
 *    2. NI MARGE NI COÛT N'Y FIGURENT. Cette page s'ouvre parfois dans le
 *       hall du client : le TJM vendu, qu'il connaît, oui ; ce qu'on paie le
 *       consultant, non.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { chercherActualites } from "@/lib/services/ia";
import { preparerRendezVous } from "@/lib/services/preparation";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

/**
 * Un client partagé : deux équipes y travaillent, et chacune ne doit voir que
 * ses affaires.
 *
 *   direction
 *    ├─ ingenieur   ← celui qui prépare le rendez-vous
 *    └─ concurrent  (autre branche, même client)
 */
async function clientPartage() {
  const direction = await creerUtilisateur("DIRECTEUR", { prenom: "Dominique" });
  const ingenieur = await creerUtilisateur("MANAGER", {
    responsableId: direction.id,
    prenom: "Inès",
  });
  const concurrent = await creerUtilisateur("MANAGER", {
    responsableId: direction.id,
    prenom: "Carl",
  });

  const compte = await creerCompte("Banque Nordique");
  const sien = await creerBesoinEnBase({
    compteId: compte.id,
    proprietaireId: ingenieur.id,
    titre: "Data Engineer",
  });
  await creerBesoinEnBase({
    compteId: compte.id,
    proprietaireId: concurrent.id,
    titre: "Architecte réseau",
  });

  return {
    compte,
    ingenieur,
    concurrent,
    besoinSien: sien,
    contexte: contexteDe(ingenieur.id, { ...contexteDuCode("MANAGER") }),
  };
}

describe("le cloisonnement tient dans la préparation", () => {
  it("ne montre que les besoins du périmètre, et compte les autres", async () => {
    const { compte, contexte } = await clientPartage();

    const fiche = attendreReussite(
      await preparerRendezVous({ compteId: compte.id }, contexte),
    );

    expect(fiche.besoins).toHaveLength(1);
    expect(fiche.besoins[0].titre).toBe("Data Engineer");
    // Annoncé, pas passé sous silence : on dit d'aller voir l'autre équipe.
    expect(fiche.besoinsHorsPerimetre).toBe(1);
    expect(
      fiche.pointsDAttention.some((point) => point.libelle === "Affaires suivies ailleurs"),
    ).toBe(true);
  });

  it("la direction voit tout, et n'a donc rien à signaler", async () => {
    const { compte } = await clientPartage();
    const direction = await db.utilisateur.findFirstOrThrow({
      where: { habilitation: { is: { code: "DIRECTEUR" } } },
    });

    const fiche = attendreReussite(
      await preparerRendezVous(
        { compteId: compte.id },
        contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") }),
      ),
    );

    expect(fiche.besoins).toHaveLength(2);
    expect(fiche.besoinsHorsPerimetre).toBe(0);
  });

  it("sans identité, aucune affaire n'est visible", async () => {
    const { compte } = await clientPartage();

    // Le rôle de repli d'un écran sans connexion (`contexteLecture`).
    const refus = attendreEchec(
      await preparerRendezVous({ compteId: compte.id }, contexteDe(null, { ...contexteDuCode("MANAGER") })),
    );

    // DEPUIS LE LOT 9d, LE COMPTE NON PLUS (règle 32) : un compte se lit dans
    // sa société, et sans identité on n'est d'aucune. Le refus dit chez qui
    // il est ouvert — jamais ses affaires.
    expect(refus.code).toBe("PERIMETRE");
    expect(refus.message).not.toContain("Banque Nordique");
  });
});

describe("ce que la fiche montre, et ce qu'elle tait", () => {
  it("liste les consultants en poste, sans jamais leur coût ni la marge", async () => {
    const { compte, ingenieur, besoinSien, contexte } = await clientPartage();
    const candidat = await creerCandidatEnBase({ prenom: "Sarah", nom: "Benali" });
    await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoinSien.id,
      proprietaireId: ingenieur.id,
      tjmVendu: 650,
      coutJournalier: 400,
    });

    const fiche = attendreReussite(
      await preparerRendezVous({ compteId: compte.id }, contexte),
    );

    expect(fiche.missions).toHaveLength(1);
    expect(fiche.missions[0].tjmVendu).toBe(650);
    // Le chiffre qu'on ne montre pas chez le client, c'est le nôtre.
    const serialisee = JSON.stringify(fiche);
    expect(serialisee).not.toContain("coutJournalier");
    expect(serialisee).not.toContain("marge");
  });

  it("signale un compte dormant plutôt que de laisser croire au fil continu", async () => {
    const { compte, ingenieur, contexte } = await clientPartage();
    const ilYALongtemps = new Date();
    ilYALongtemps.setDate(ilYALongtemps.getDate() - 200);
    await db.activite.create({
      data: {
        type: "APPEL",
        sujet: "Point annuel",
        dateActivite: ilYALongtemps,
        compteId: compte.id,
        auteurId: ingenieur.id,
      },
    });

    const fiche = attendreReussite(
      await preparerRendezVous({ compteId: compte.id }, contexte),
    );

    expect(fiche.dernierEchangeIlYA).toBeGreaterThan(190);
    expect(fiche.pointsDAttention.some((point) => point.libelle === "Compte dormant")).toBe(true);
  });

  it("rappelle les interlocuteurs opposés au démarchage", async () => {
    const { compte, contexte } = await clientPartage();
    await db.contact.create({
      data: {
        prenom: "Sarah",
        nom: "Benali",
        compteId: compte.id,
        optOut: true,
        source: "SAISIE_MANUELLE",
      },
    });

    const fiche = attendreReussite(
      await preparerRendezVous({ compteId: compte.id }, contexte),
    );

    expect(
      fiche.pointsDAttention.some((point) => point.libelle === "Opposition au démarchage"),
    ).toBe(true);
  });

  it("un compte inexistant se refuse proprement", async () => {
    const { contexte } = await clientPartage();

    const refus = attendreEchec(await preparerRendezVous({ compteId: "inexistant" }, contexte));

    expect(refus.code).toBe("INTROUVABLE");
  });
});

describe("les actualités passent par le même garde-fou", () => {
  it("sans IA_FOURNISSEUR, la recherche refuse et laisse une trace", async () => {
    const { compte, ingenieur, contexte } = await clientPartage();
    delete process.env.IA_FOURNISSEUR;

    const refus = attendreEchec(
      await chercherActualites({ compteId: compte.id }, contexte),
    );
    const appel = await db.appelIa.findFirstOrThrow({ where: { demandeParId: ingenieur.id } });

    expect(refus.message).toContain("IA_FOURNISSEUR");
    expect(appel.succes).toBe(false);
    expect(appel.objet).toBe("COMPTE");
    expect(appel.objetId).toBe(compte.id);
  });

  it("sans identité, rien ne part : un appel doit pouvoir être attribué", async () => {
    const { compte } = await clientPartage();

    const refus = attendreEchec(
      await chercherActualites({ compteId: compte.id }, contexteDe(null)),
    );

    expect(refus.code).toBe("DROIT");
    expect(await db.appelIa.count()).toBe(0);
  });

  it("ne fait sortir du CRM que le nom, le site et le secteur", async () => {
    const { compte, contexte } = await clientPartage();
    await db.compte.update({
      where: { id: compte.id },
      data: { siteWeb: "https://banque-nordique.test", secteur: "Banque" },
    });
    const recu: Record<string, unknown>[] = [];

    attendreReussite(
      await chercherActualites({ compteId: compte.id }, contexte, {
        fournisseur: "faux",
        modele: "faux-modele",
        async extraireDUneReunion() {
          return { succes: false, message: "Hors sujet ici." };
        },
        async actualitesDuCompte(demande) {
          recu.push({ ...demande });
          return {
            succes: true,
            texte: "Rien de neuf.",
            sources: [],
            jetonsEntree: 300,
            jetonsSortie: 50,
          };
        },
      }),
    );

    // Trois champs, et pas un de plus : ni besoin, ni contact, ni chiffre.
    expect(Object.keys(recu[0]).sort()).toEqual(["compte", "secteur", "siteWeb"]);
    expect(recu[0].compte).toBe("Banque Nordique");
  });
});
