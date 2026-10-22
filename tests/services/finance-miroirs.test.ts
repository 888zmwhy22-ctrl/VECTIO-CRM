/**
 * =============================================================================
 *  Les tables miroir — ce que la BASE garantit, et pas le code
 * =============================================================================
 *  Étape 2 du lot 7. Aucun service n'écrit encore dans ces tables : ces tests
 *  portent sur les promesses du SCHÉMA, celles qu'aucune relecture de code ne
 *  remplace.
 *
 *  Trois promesses, et ce sont exactement les trois qui comptent :
 *
 *    1. `sourceExterneId` est UNIQUE EN BASE (règle 25). Une resynchronisation
 *       ne peut pas doubler une ligne, même si le code se trompe.
 *    2. Une ligne NON RAPPROCHÉE est un état normal, pas une erreur : c'est ce
 *       qui permet de compter en « non affecté » au lieu d'écarter en silence.
 *    3. Un rapprochement ne disparaît pas derrière une suppression : les clés
 *       étrangères sont en `Restrict`.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleCra, cleFacture } from "@/lib/finance/source";
import {
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const MAINTENANT = new Date("2026-10-22T09:00:00");

/** Les colonnes communes à toute ligne venue de l'extérieur. */
const PROVENANCE = { sourceExterne: "PAYFIT", synchroniseLe: MAINTENANT } as const;

describe("l'unicité de la clé externe est une garantie de la base", () => {
  it("refuse deux fois la même ligne de CRA", async () => {
    // C'est le point de la règle 25 : l'idempotence ne repose pas sur une
    // promesse du code. Un tableau de bord rempli de doublons ne se répare
    // pas, il se vide.
    const cle = cleCra("PAYFIT", "c-001", "2026-09");

    await db.craMensuel.create({
      data: {
        ...PROVENANCE,
        sourceExterneId: cle,
        salarieExterneId: "c-001",
        salarieExterneNom: "Nathan Perrin",
        mois: "2026-09",
        quantiteCentiemes: 2050,
      },
    });

    await expect(
      db.craMensuel.create({
        data: {
          ...PROVENANCE,
          sourceExterneId: cle,
          salarieExterneId: "c-001",
          mois: "2026-09",
          quantiteCentiemes: 2100,
        },
      }),
    ).rejects.toThrow();
  });

  it("refuse deux fois la même facture", async () => {
    const cle = cleFacture("QONTO", "F-2026-114");

    const facture = {
      sourceExterne: "QONTO",
      synchroniseLe: MAINTENANT,
      sourceExterneId: cle,
      numero: "F-2026-114",
      emiseLe: new Date("2026-10-01T00:00:00"),
      montantHtCentimes: 1_319_000,
      montantTtcCentimes: 1_582_800,
    };

    await db.factureClient.create({ data: facture });
    await expect(db.factureClient.create({ data: facture })).rejects.toThrow();
  });

  it("laisse une clé par outil cohabiter, pour comparer avant de basculer", async () => {
    // La même facture lue chez Qonto et chez Pennylane est bien la même
    // information, mais pas la même source de vérité : on doit pouvoir les
    // tenir côte à côte le temps d'une bascule. La clé porte donc l'outil.
    const commun = {
      synchroniseLe: MAINTENANT,
      numero: "F-900",
      emiseLe: new Date("2026-10-01T00:00:00"),
      montantHtCentimes: 500_000,
      montantTtcCentimes: 600_000,
    };

    await db.factureClient.create({
      data: { ...commun, sourceExterne: "QONTO", sourceExterneId: cleFacture("QONTO", "F-900") },
    });
    await db.factureClient.create({
      data: {
        ...commun,
        sourceExterne: "PENNYLANE",
        sourceExterneId: cleFacture("PENNYLANE", "F-900"),
      },
    });

    expect(await db.factureClient.count({ where: { numero: "F-900" } })).toBe(2);
  });
});

describe("une ligne non rapprochée est un état normal", () => {
  it("accepte un CRA sans consultant et une facture sans compte", async () => {
    // Sans cela, une donnée qu'on ne sait pas rattacher serait refusée — donc
    // perdue, donc absente des totaux sans que personne ne le sache. Elle doit
    // au contraire exister et se compter en « non affecté ».
    const cra = await db.craMensuel.create({
      data: {
        ...PROVENANCE,
        sourceExterneId: cleCra("PAYFIT", "inconnu", "2026-09"),
        salarieExterneId: "inconnu",
        salarieExterneNom: "Prénom Inconnu",
        mois: "2026-09",
        quantiteCentiemes: 1800,
      },
    });

    const facture = await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: MAINTENANT,
        sourceExterneId: cleFacture("QONTO", "F-700"),
        tiersExterneNom: "Client que le CRM ne connaît pas",
        emiseLe: new Date("2026-10-01T00:00:00"),
        montantHtCentimes: 500_000,
        montantTtcCentimes: 600_000,
      },
    });

    expect(cra.candidatId).toBeNull();
    expect(facture.compteId).toBeNull();
    expect(facture.missionId).toBeNull();
    // Et le nom tel que l'outil l'écrit reste là : c'est ce qu'on affiche
    // dans « À rapprocher », et ce sur quoi la proposition s'appuiera.
    expect(cra.salarieExterneNom).toBe("Prénom Inconnu");
    expect(facture.tiersExterneNom).toBe("Client que le CRM ne connaît pas");
  });
});

describe("un rapprochement ne disparaît pas en silence", () => {
  it("la base refuse de supprimer une mission encore facturée", async () => {
    const moi = await creerUtilisateur();
    const compte = await creerCompte("Méridien Tech");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: moi.id });
    const mission = await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: moi.id,
    });

    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: MAINTENANT,
        sourceExterneId: cleFacture("QONTO", "F-800"),
        compteId: compte.id,
        missionId: mission.id,
        emiseLe: new Date("2026-10-01T00:00:00"),
        montantHtCentimes: 1_271_000,
        montantTtcCentimes: 1_525_200,
      },
    });

    // `onDelete: Restrict` : le rapprochement est une décision humaine, et une
    // suppression ne doit pas l'effacer sans rien dire.
    await expect(db.mission.delete({ where: { id: mission.id } })).rejects.toThrow();
  });
});

describe("une facture retirée chez le fournisseur est écartée, pas supprimée", () => {
  it("garde la ligne et la marque absente", async () => {
    // La supprimer ferait changer un chiffre d'affaires passé sans que rien ne
    // l'explique ; la garder sans le dire ferait compter une facture qui
    // n'existe plus. Qonto permet de supprimer un brouillon : les deux cas
    // arrivent.
    const facture = await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: MAINTENANT,
        sourceExterneId: cleFacture("QONTO", "F-brouillon"),
        statut: "BROUILLON",
        emiseLe: new Date("2026-10-01T00:00:00"),
        montantHtCentimes: 100_000,
        montantTtcCentimes: 120_000,
      },
    });

    expect(facture.absenteDepuisLe).toBeNull();

    const apres = await db.factureClient.update({
      where: { id: facture.id },
      data: { absenteDepuisLe: MAINTENANT },
    });

    expect(apres.absenteDepuisLe).toEqual(MAINTENANT);
    expect(await db.factureClient.count({ where: { id: facture.id } })).toBe(1);
  });
});

describe("les montants restent des entiers exacts", () => {
  it("la somme des lignes retombe au centime sur le total de la facture", async () => {
    // La raison d'être de la règle 27. En flottant, additionner 12 710,00 +
    // 180,00 + 300,00 passe par 0,1 + 0,2 et ses cousins : le total finit par
    // différer d'un centime, et personne ne sait lequel croire.
    const facture = await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: MAINTENANT,
        sourceExterneId: cleFacture("QONTO", "F-1000"),
        emiseLe: new Date("2026-10-01T00:00:00"),
        montantHtCentimes: 1_319_049,
        montantTvaCentimes: 263_810,
        montantTtcCentimes: 1_582_859,
        lignes: {
          create: [
            {
              sourceExterne: "QONTO",
              synchroniseLe: MAINTENANT,
              sourceExterneId: `${cleFacture("QONTO", "F-1000")}:ligne:1`,
              rang: 1,
              intitule: "Prestation Data Engineer",
              quantiteCentiemes: 2050,
              prixUnitaireCentimes: 62_000,
              montantHtCentimes: 1_271_000,
            },
            {
              sourceExterne: "QONTO",
              synchroniseLe: MAINTENANT,
              sourceExterneId: `${cleFacture("QONTO", "F-1000")}:ligne:2`,
              rang: 2,
              intitule: "Frais de déplacement",
              quantiteCentiemes: 100,
              prixUnitaireCentimes: 18_000,
              montantHtCentimes: 18_000,
            },
            {
              sourceExterne: "QONTO",
              synchroniseLe: MAINTENANT,
              sourceExterneId: `${cleFacture("QONTO", "F-1000")}:ligne:3`,
              rang: 3,
              intitule: "Astreinte",
              quantiteCentiemes: 200,
              prixUnitaireCentimes: 15_000,
              montantHtCentimes: 30_049,
            },
          ],
        },
      },
      include: { lignes: true },
    });

    const somme = facture.lignes.reduce((total, ligne) => total + ligne.montantHtCentimes, 0);

    expect(somme).toBe(facture.montantHtCentimes);
    expect(facture.montantHtCentimes + facture.montantTvaCentimes).toBe(
      facture.montantTtcCentimes,
    );
    // Des entiers, pas des flottants : rien ne se perd en relisant.
    expect(Number.isInteger(facture.montantHtCentimes)).toBe(true);
  });

  it("garde une quantité d'un demi-jour sans arrondi", async () => {
    const cra = await db.craMensuel.create({
      data: {
        ...PROVENANCE,
        sourceExterneId: cleCra("PAYFIT", "c-demi", "2026-09"),
        salarieExterneId: "c-demi",
        mois: "2026-09",
        // 20,5 jours — la raison des centièmes plutôt qu'un entier de jours.
        quantiteCentiemes: 2050,
        statut: "VALIDE",
      },
    });

    expect(cra.quantiteCentiemes).toBe(2050);
    expect(cra.unite).toBe("JOURS");
  });
});

describe("la trace de ce qui est entré", () => {
  it("enregistre une synchronisation sans aucune donnée financière", async () => {
    // Même esprit qu'`appels_ia` : la preuve de ce qui est passé, pas une
    // seconde copie de ce qu'il y avait dedans.
    const moi = await creerUtilisateur("DIRECTION");

    const synchro = await db.synchroFinanciere.create({
      data: {
        sourceExterne: "QONTO",
        connecteur: "fichier",
        objet: "FACTURES",
        demandeParId: moi.id,
        finLe: MAINTENANT,
        lignesLues: 47,
        lignesEcrites: 44,
        lignesInchangees: 0,
        lignesEcartees: 3,
        succes: true,
      },
    });

    expect(synchro.lignesEcartees).toBe(3);
    expect(synchro.demandeParId).toBe(moi.id);
    // Aucune colonne où un montant ou un nom de client pourrait dormir.
    expect(Object.keys(synchro)).not.toContain("montantCentimes");
  });
});
