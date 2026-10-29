/**
 * =============================================================================
 *  Les déclinaisons des tableaux de bord financiers
 * =============================================================================
 *  Étape 8 du lot 7. Les trois écrans lisent les MÊMES chiffres avec un
 *  périmètre différent ; ces tests portent sur les trois déclinaisons qui les
 *  distinguent — par entité, par agence, par personne — et sur le top clients.
 *
 *  LA PROPRIÉTÉ QUI COMPTE : la somme des déclinaisons doit retomber sur le
 *  total. Un tableau de bord où le total d'agence ne fait pas le total du
 *  groupe ne se discute pas en réunion, il s'abandonne.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleFacture } from "@/lib/finance/source";
import {
  lireChiffresFinanciers,
  lireFinancesParAgence,
  lireFinancesParEntite,
  lireFinancesParPersonne,
  lireTopClients,
} from "@/lib/services/pilotage";
import {
  contexteDe,
  contexteDuCode,
  creerAgenceEnBase,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);
const MAINTENANT = jour("2026-12-15");
const ANNEE = { du: jour("2026-01-01"), au: jour("2026-12-31") };

/** Une mission facturée, chez un client, portée par quelqu'un. */
async function unePlacementFacture(options: {
  proprietaireId: string;
  nomCompte: string;
  numero: string;
  htCentimes: number;
  entite?: string;
  agenceId?: string;
  echeanceLe?: Date | null;
}) {
  const compte = await creerCompte(options.nomCompte);
  const consultant = await creerCandidatEnBase({ statut: "CONSULTANT" });
  const besoin = await creerBesoinEnBase({
    compteId: compte.id,
    proprietaireId: options.proprietaireId,
    entite: options.entite ?? "mistral",
  });
  const mission = await creerMissionEnBase({
    candidatId: consultant.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: options.proprietaireId,
    entite: options.entite ?? "mistral",
    agenceId: options.agenceId,
    demarragePrevuLe: jour("2026-01-05"),
    finPrevueLe: jour("2027-01-05"),
  });

  const ttc = Math.round(options.htCentimes * 1.2);
  await db.factureClient.create({
    data: {
      sourceExterne: "QONTO",
      sourceExterneId: cleFacture("QONTO", options.numero),
      synchroniseLe: MAINTENANT,
      numero: options.numero,
      compteId: compte.id,
      missionId: mission.id,
      emiseLe: jour("2026-10-01"),
      echeanceLe: options.echeanceLe === undefined ? jour("2026-10-31") : options.echeanceLe,
      montantHtCentimes: options.htCentimes,
      montantTvaCentimes: ttc - options.htCentimes,
      montantTtcCentimes: ttc,
    },
  });

  return { compte, consultant, mission };
}

describe("les déclinaisons retombent sur le total", () => {
  it("par entité : MISTRAL plus CONSULTING font le groupe", async () => {
    const direction = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") });

    await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Méridien Tech",
      numero: "F-M",
      htCentimes: 1_000_000,
    });
    await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Nova Retail",
      numero: "F-C",
      htCentimes: 400_000,
      entite: "consulting",
    });

    const groupe = await lireChiffresFinanciers(
      { portee: "groupe", ...ANNEE },
      contexte,
      MAINTENANT,
    );
    const parEntite = await lireFinancesParEntite(
      { portee: "groupe", ...ANNEE },
      contexte,
      MAINTENANT,
    );

    const somme = parEntite.reduce(
      (total, ligne) => total + ligne.chiffres.caFactureHtCentimes,
      0,
    );

    expect(groupe.caFactureHtCentimes).toBe(1_400_000);
    expect(somme).toBe(groupe.caFactureHtCentimes);
    // Les deux entités sont toujours là, même celle qui n'a rien.
    expect(parEntite).toHaveLength(2);
  });

  it("par agence : chaque agence ne voit que ses missions", async () => {
    const direction = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") });
    const paris = await creerAgenceEnBase({ nom: "Paris", entite: "mistral" });
    const lyon = await creerAgenceEnBase({ nom: "Lyon", entite: "mistral" });

    await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Méridien Tech",
      numero: "F-P",
      htCentimes: 1_000_000,
      agenceId: paris.id,
    });
    await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Nova Retail",
      numero: "F-L",
      htCentimes: 400_000,
      agenceId: lyon.id,
    });

    const parAgence = await lireFinancesParAgence({ portee: "mistral", ...ANNEE }, contexte, MAINTENANT);
    const trouver = (nom: string) =>
      parAgence.find((ligne) => ligne.agence.nom === nom)!.chiffres.caFactureHtCentimes;

    expect(trouver("Paris")).toBe(1_000_000);
    expect(trouver("Lyon")).toBe(400_000);
  });

  it("par personne, en écartant celles qui n'ont aucun chiffre", async () => {
    // Une liste de zéros masquerait les lignes qui comptent.
    const direction = await creerUtilisateur("DIRECTEUR", { prenom: "Louis" });
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const sansRien = await creerUtilisateur("MANAGER", { prenom: "Dormant" });
    for (const personne of [porteur, sansRien]) {
      await db.utilisateur.update({
        where: { id: personne.id },
        data: { responsableId: direction.id },
      });
    }

    await unePlacementFacture({
      proprietaireId: porteur.id,
      nomCompte: "Méridien Tech",
      numero: "F-1",
      htCentimes: 900_000,
    });

    const lignes = await lireFinancesParPersonne(
      { portee: "mistral", ...ANNEE },
      contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") }),
      MAINTENANT,
    );

    expect(lignes).toHaveLength(1);
    expect(lignes[0].personne.prenom).toBe("Camille");
    expect(lignes[0].chiffres.caFactureHtCentimes).toBe(900_000);
    expect(lignes.map((ligne) => ligne.personne.prenom)).not.toContain("Dormant");
  });

  it("ne montre pas l'équipe d'un autre responsable", async () => {
    // Le périmètre fait tout le travail : ces fonctions n'ont rien à vérifier
    // elles-mêmes.
    const direction = await creerUtilisateur("DIRECTEUR");
    const ailleurs = await creerUtilisateur("MANAGER", { prenom: "Ailleurs" });
    await unePlacementFacture({
      proprietaireId: ailleurs.id,
      nomCompte: "Méridien Tech",
      numero: "F-A",
      htCentimes: 900_000,
    });

    const isole = await creerUtilisateur("RESPONSABLE", { prenom: "Isole" });
    const lignes = await lireFinancesParPersonne(
      { portee: "mistral", ...ANNEE },
      contexteDe(isole.id, { ...contexteDuCode("RESPONSABLE") }),
      MAINTENANT,
    );

    expect(lignes).toEqual([]);
    expect(direction.id).not.toBe(isole.id);
  });
});

describe("les principaux clients", () => {
  it("classe par chiffre d'affaires et donne le reste dû", async () => {
    const direction = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") });

    await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Petit client",
      numero: "F-petit",
      htCentimes: 200_000,
    });
    await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Gros client",
      numero: "F-gros",
      htCentimes: 3_000_000,
    });

    const top = await lireTopClients({ portee: "mistral", ...ANNEE }, contexte, MAINTENANT);

    expect(top.map((client) => client.nom)).toEqual(["Gros client", "Petit client"]);
    expect(top[0].htCentimes).toBe(3_000_000);
    // Rien n'est payé : le reste dû est le TTC.
    expect(top[0].resteCentimes).toBe(3_600_000);
    expect(top[0].factures).toBe(1);
  });

  it("retient le même total que le chiffre global", async () => {
    // Le top clients et le CA affiché juste au-dessus doivent additionner les
    // mêmes factures : c'est pour cela que la répartition se fait en mémoire,
    // avec la même fonction de total.
    const direction = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") });

    await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Client A",
      numero: "F-A",
      htCentimes: 500_000,
    });
    await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Client B",
      numero: "F-B",
      htCentimes: 700_000,
    });

    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE },
      contexte,
      MAINTENANT,
    );
    const top = await lireTopClients({ portee: "mistral", ...ANNEE }, contexte, MAINTENANT);
    const somme = top.reduce((total, client) => total + client.htCentimes, 0);

    expect(somme).toBe(chiffres.caFactureHtCentimes);
  });

  it("écarte un brouillon, comme le chiffre global", async () => {
    const direction = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") });

    const { mission, compte } = await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Client A",
      numero: "F-reelle",
      htCentimes: 500_000,
    });

    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        sourceExterneId: cleFacture("QONTO", "F-brouillon"),
        synchroniseLe: MAINTENANT,
        numero: "F-brouillon",
        statut: "BROUILLON",
        compteId: compte.id,
        missionId: mission.id,
        emiseLe: jour("2026-10-02"),
        montantHtCentimes: 9_000_000,
        montantTtcCentimes: 10_800_000,
      },
    });

    const top = await lireTopClients({ portee: "mistral", ...ANNEE }, contexte, MAINTENANT);

    expect(top).toHaveLength(1);
    expect(top[0].htCentimes).toBe(500_000);
  });

  it("ne compte pas une facture non rapprochée : elle n'a pas de client porté", async () => {
    // Son montant se lit dans « CA non affecté », et l'écran renvoie vers
    // « À rapprocher ».
    const direction = await creerUtilisateur("DIRECTEUR");
    const contexte = contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") });
    const compte = await creerCompte("Client orphelin");

    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        sourceExterneId: cleFacture("QONTO", "F-orpheline"),
        synchroniseLe: MAINTENANT,
        numero: "F-orpheline",
        compteId: compte.id,
        emiseLe: jour("2026-10-02"),
        montantHtCentimes: 800_000,
        montantTtcCentimes: 960_000,
      },
    });

    expect(await lireTopClients({ portee: "mistral", ...ANNEE }, contexte, MAINTENANT)).toEqual([]);

    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE },
      contexte,
      MAINTENANT,
    );
    expect(chiffres.caNonAffecteHtCentimes).toBe(800_000);
  });
});

describe("le masque des coûts tient dans les déclinaisons", () => {
  it("ne rend aucune marge réelle à qui n'a pas le droit", async () => {
    // Règle 19 : CA connu moins marge réelle donne le coût. Le masque doit
    // tenir dans CHAQUE ligne de comparaison, pas seulement dans le total —
    // sinon il suffirait d'ouvrir la vue « Mon équipe » pour le contourner.
    //
    // DEPUIS LE LOT 8, celui qui ne voit pas les coûts n'est plus le
    // responsable — il les voit dans son équipe — mais le recruteur, qui
    // n'a pas la permission. Il encadre ici quelqu'un : la ligne existe donc
    // dans sa comparaison, et c'est bien le MONTANT qui doit manquer, pas la
    // ligne.
    const manager = await creerUtilisateur("RECRUTEUR", { prenom: "Manon" });
    const porteur = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    await db.utilisateur.update({
      where: { id: porteur.id },
      data: { responsableId: manager.id },
    });

    const { consultant } = await unePlacementFacture({
      proprietaireId: porteur.id,
      nomCompte: "Méridien Tech",
      numero: "F-1",
      htCentimes: 900_000,
    });

    await db.craMensuel.create({
      data: {
        sourceExterne: "PAYFIT",
        sourceExterneId: "PAYFIT:cra:c-001:2026-09",
        synchroniseLe: MAINTENANT,
        salarieExterneId: "c-001",
        candidatId: consultant.id,
        mois: "2026-09",
        quantiteCentiemes: 2000,
        statut: "VALIDE",
      },
    });
    await db.coutConsultant.create({
      data: {
        sourceExterne: "PAYFIT",
        sourceExterneId: "PAYFIT:cout:c-001:2026-09",
        synchroniseLe: MAINTENANT,
        salarieExterneId: "c-001",
        candidatId: consultant.id,
        mois: "2026-09",
        coutCentimes: 700_000,
      },
    });

    const lignes = await lireFinancesParPersonne(
      { portee: "mistral", ...ANNEE },
      contexteDe(manager.id, { ...contexteDuCode("RECRUTEUR") }),
      MAINTENANT,
    );

    expect(lignes).toHaveLength(1);
    expect(lignes[0].chiffres.margeReelleCentimes).toBeNull();
    // La marge THÉORIQUE, elle, reste visible : c'est celle qu'on a vendue.
    expect(lignes[0].chiffres.margeTheoriqueCentimes).toBeGreaterThan(0);
  });

  it("la rend à la direction", async () => {
    const direction = await creerUtilisateur("DIRECTEUR");
    const { consultant } = await unePlacementFacture({
      proprietaireId: direction.id,
      nomCompte: "Méridien Tech",
      numero: "F-1",
      htCentimes: 900_000,
    });

    await db.craMensuel.create({
      data: {
        sourceExterne: "PAYFIT",
        sourceExterneId: "PAYFIT:cra:c-002:2026-09",
        synchroniseLe: MAINTENANT,
        salarieExterneId: "c-002",
        candidatId: consultant.id,
        mois: "2026-09",
        quantiteCentiemes: 2000,
        statut: "VALIDE",
      },
    });
    await db.coutConsultant.create({
      data: {
        sourceExterne: "PAYFIT",
        sourceExterneId: "PAYFIT:cout:c-002:2026-09",
        synchroniseLe: MAINTENANT,
        salarieExterneId: "c-002",
        candidatId: consultant.id,
        mois: "2026-09",
        coutCentimes: 700_000,
      },
    });

    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE },
      contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") }),
      MAINTENANT,
    );

    // 20 jours à 600 € = 12 000 €, moins 7 000 € de paie.
    expect(chiffres.margeReelleCentimes).toBe(1_200_000 - 700_000);
  });
});
