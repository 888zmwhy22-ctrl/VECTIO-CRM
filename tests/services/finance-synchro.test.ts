/**
 * =============================================================================
 *  Synchronisation financière — ce que le service garantit
 * =============================================================================
 *  Étape 3 du lot 7. Les connecteurs savent LIRE (étape 1), les tables savent
 *  GARDER (étape 2) ; ce service décide ce qu'on écrit, et surtout ce qu'on
 *  n'écrit pas.
 *
 *  Quatre promesses sont testées, et ce sont celles dont le non-respect ne se
 *  verrait pas tout de suite :
 *
 *    1. un RAPPROCHEMENT survit à toute resynchronisation ;
 *    2. une relecture à l'identique n'écrit RIEN ;
 *    3. une ligne que la source ne rend plus est ÉCARTÉE, pas effacée ;
 *    4. un échec laisse une TRACE.
 * =============================================================================
 */

import { existsSync } from "node:fs";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cheminFichierImport } from "@/lib/import/lecteur-fichier";
import {
  lireEtatSynchro,
  synchroniserFinance,
  type ExportFinancier,
} from "@/lib/services/finance-synchro";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerCandidatEnBase,
  creerUtilisateur,
} from "../outils";

/** Un export déposé, en octets — comme l'écran le remettra au service. */
async function exportDeTest(
  outil: "PAYFIT" | "QONTO",
  enTetes: string[],
  lignes: (string | number)[][],
  nom = "export.xlsx",
): Promise<ExportFinancier> {
  const classeur = new ExcelJS.Workbook();
  const feuille = classeur.addWorksheet("Export");
  feuille.addRow(enTetes);
  for (const ligne of lignes) feuille.addRow(ligne);

  const brut = (await classeur.xlsx.writeBuffer()) as unknown as Buffer;
  const contenu = brut.buffer.slice(
    brut.byteOffset,
    brut.byteOffset + brut.byteLength,
  ) as ArrayBuffer;

  return { outil, nom, tailleOctets: contenu.byteLength, contenu };
}

const EN_TETES_CRA = ["Salarié", "ContractId", "Mois", "Jours travaillés", "Jours payés"];

const EN_TETES_FACTURES = [
  "Numéro de facture",
  "Client",
  "Date d'émission",
  "Échéance",
  "Statut",
  "Intitulé",
  "Quantité",
  "Prix unitaire",
];

/** La fenêtre dans laquelle vivent toutes les factures de ces tests. */
const OCTOBRE = { du: "2026-10-01", au: "2026-10-31" };

const direction = async () => contexteDe((await creerUtilisateur("DIRECTEUR")).id, { ...contexteDuCode("DIRECTEUR") });

// -----------------------------------------------------------------------------

describe("qui peut déclencher une synchronisation", () => {
  it("refuse un ingénieur d'affaires, et dit pourquoi", async () => {
    // Une synchronisation appelle un service extérieur et réécrit les miroirs
    // dont tous les tableaux de bord dépendent : ce n'est pas un geste ouvert
    // à tous sous prétexte qu'il ne fait que lire.
    const moi = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexteDe(moi.id, { ...contexteDuCode("MANAGER") }),
      ),
    );

    expect(refus.code).toBe("DROIT");
    // Le message dit ce qu'on a voulu faire, et non « créer une
    // synchronisation » : un refus qui nomme mal l'action envoie chercher au
    // mauvais endroit.
    expect(refus.message).toContain("pilotage financier");
    // Et rien n'a été tenté : pas de ligne de trace.
    expect(await db.synchroFinanciere.count()).toBe(0);
  });

  it("accepte le COSMIC FOUNDER, seul porteur de la permission", async () => {
    // LA SYNCHRONISATION EST LE SEUL GESTE FINANCIER RÉSERVÉ À UNE SEULE
    // HABILITATION (lot 8) : elle appelle un outil extérieur, consomme un
    // quota et réécrit les miroirs dont tous les tableaux de bord dépendent.
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const fichier = await exportDeTest("PAYFIT", EN_TETES_CRA, [
      ["Nathan Perrin", "c-001", "2026-09", "20", "20,5"],
    ]);

    const bilan = attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexteDe(moi.id, { ...contexteDuCode("COSMIC_FOUNDER") }),
        fichier,
      ),
    );

    expect(bilan.creees).toBe(1);
  });
});

describe("ce que la demande doit porter", () => {
  it("exige un mois pour la paie, une période pour la facturation", async () => {
    const contexte = await direction();

    const sansMois = attendreEchec(await synchroniserFinance({ objet: "CRA" }, contexte));
    expect(sansMois.code).toBe("VALIDATION");
    expect(sansMois.erreurs?.mois?.[0]).toContain("mois");

    const sansPeriode = attendreEchec(await synchroniserFinance({ objet: "FACTURES" }, contexte));
    expect(sansPeriode.erreurs?.du?.[0]).toContain("période");
  });

  it("refuse une période à l'envers", async () => {
    const refus = attendreEchec(
      await synchroniserFinance(
        { objet: "FACTURES", du: "2026-10-31", au: "2026-10-01" },
        await direction(),
      ),
    );

    expect(refus.erreurs?.au?.[0]).toContain("suivre");
  });

  it("refuse un mois mal écrit sans rien interpréter", async () => {
    const refus = attendreEchec(
      await synchroniserFinance({ objet: "CRA", mois: "septembre" }, await direction()),
    );

    expect(refus.erreurs?.mois?.[0]).toContain("AAAA-MM");
  });
});

describe("quand aucune source n'est configurée", () => {
  it("refuse en disant quoi renseigner, et ne trace rien", async () => {
    // Une synchronisation qui n'a parlé à personne n'a rien à raconter : la
    // tracer remplirait l'écran de lignes qui ne prouvent rien.
    const refus = attendreEchec(
      await synchroniserFinance({ objet: "CRA", mois: "2026-09" }, await direction()),
    );

    expect(refus.message).toContain("FINANCE_PAIE");
    expect(await db.synchroFinanciere.count()).toBe(0);
  });
});

describe("écrire les comptes rendus d'activité", () => {
  it("écrit le mois, et laisse une trace de ce qui est entré", async () => {
    const contexte = await direction();
    const fichier = await exportDeTest("PAYFIT", EN_TETES_CRA, [
      ["Nathan Perrin", "c-001", "2026-09", "20", "20,5"],
      ["Awa Diop", "c-002", "2026-09", "18", ""],
      // Sans temps lisible : écartée, et nommée.
      ["Yanis Dubreuil", "c-003", "2026-09", "", ""],
    ]);

    const bilan = attendreReussite(
      await synchroniserFinance({ objet: "CRA", mois: "2026-09" }, contexte, fichier),
    );

    expect(bilan).toMatchObject({ source: "PAYFIT", connecteur: "fichier", creees: 2, inchangees: 0 });
    expect(bilan.ecartees).toHaveLength(1);
    expect(bilan.ecartees[0].motif).toContain("Yanis Dubreuil");

    const nathan = await db.craMensuel.findUniqueOrThrow({
      where: { sourceExterneId: "PAYFIT:cra:c-001:2026-09" },
    });
    expect(nathan.quantiteCentiemes).toBe(2050);
    expect(nathan.statut).toBe("VALIDE");
    expect(nathan.candidatId).toBeNull();

    const trace = await db.synchroFinanciere.findUniqueOrThrow({ where: { id: bilan.synchroId } });
    expect(trace).toMatchObject({
      succes: true,
      objet: "CRA",
      lignesLues: 2,
      lignesEcrites: 2,
      lignesEcartees: 1,
    });
    expect(trace.finLe).not.toBeNull();
    expect(trace.demandeParId).toBe(contexte.utilisateurId);
  });

  it("efface le fichier déposé du disque", async () => {
    // Des jours travaillés et des noms de salariés ne restent pas sur le
    // disque après la lecture : même discipline que l'import de contacts.
    const contexte = await direction();
    const fichier = await exportDeTest("PAYFIT", EN_TETES_CRA, [
      ["Nathan Perrin", "c-001", "2026-09", "20", "20"],
    ]);

    const bilan = attendreReussite(
      await synchroniserFinance({ objet: "CRA", mois: "2026-09" }, contexte, fichier),
    );

    expect(existsSync(cheminFichierImport(bilan.synchroId, "export.xlsx"))).toBe(false);
  });

  it("ne réécrit rien quand on relit le même mois", async () => {
    // Sans cela, `modifieLe` avancerait sur toutes les lignes à chaque passage
    // et ne répondrait plus à la seule question qu'on lui pose : qu'est-ce qui
    // a bougé ?
    const contexte = await direction();
    const lignes = [["Nathan Perrin", "c-001", "2026-09", "20", "20,5"]];

    const premier = attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexte,
        await exportDeTest("PAYFIT", EN_TETES_CRA, lignes),
      ),
    );
    expect(premier.creees).toBe(1);

    const avant = await db.craMensuel.findUniqueOrThrow({
      where: { sourceExterneId: "PAYFIT:cra:c-001:2026-09" },
    });

    const second = attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexte,
        await exportDeTest("PAYFIT", EN_TETES_CRA, lignes),
      ),
    );

    expect(second).toMatchObject({ creees: 0, modifiees: 0, inchangees: 1 });

    const apres = await db.craMensuel.findUniqueOrThrow({ where: { id: avant.id } });
    expect(apres.modifieLe).toEqual(avant.modifieLe);
    expect(apres.synchroniseLe).toEqual(avant.synchroniseLe);
  });

  it("ne touche jamais au rapprochement, même quand le contenu change", async () => {
    // LA promesse de ce service. Un rapprochement est une décision humaine ;
    // une synchronisation nocturne qui l'écraserait ferait perdre chaque nuit
    // le travail de la veille, et personne ne saurait pourquoi.
    const contexte = await direction();

    attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexte,
        await exportDeTest("PAYFIT", EN_TETES_CRA, [["Nathan Perrin", "c-001", "2026-09", "20", "20"]]),
      ),
    );

    // Quelqu'un rapproche la ligne d'un consultant.
    const candidat = await creerCandidatEnBase({
      prenom: "Nathan",
      nom: "Perrin",
      statut: "CONSULTANT",
    });
    await db.craMensuel.update({
      where: { sourceExterneId: "PAYFIT:cra:c-001:2026-09" },
      data: { candidatId: candidat.id },
    });

    // Payfit corrige le mois : 20 jours deviennent 21.
    const second = attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexte,
        await exportDeTest("PAYFIT", EN_TETES_CRA, [["Nathan Perrin", "c-001", "2026-09", "21", "21"]]),
      ),
    );

    expect(second.modifiees).toBe(1);
    const apres = await db.craMensuel.findUniqueOrThrow({
      where: { sourceExterneId: "PAYFIT:cra:c-001:2026-09" },
    });
    expect(apres.quantiteCentiemes).toBe(2100);
    expect(apres.candidatId).toBe(candidat.id);
  });

  it("trace un refus du connecteur, parce que quelque chose a été lu", async () => {
    const contexte = await direction();
    const fichier = await exportDeTest("PAYFIT", EN_TETES_CRA, [
      ["Nathan Perrin", "c-001", "2026-08", "21", "21"],
    ]);

    const refus = attendreEchec(
      await synchroniserFinance({ objet: "CRA", mois: "2026-10" }, contexte, fichier),
    );

    expect(refus.message).toContain("2026-08");

    const trace = await db.synchroFinanciere.findFirstOrThrow({ where: { objet: "CRA" } });
    expect(trace.succes).toBe(false);
    expect(trace.message).toContain("2026-08");
    expect(trace.finLe).not.toBeNull();
  });
});

describe("écrire les factures et leurs lignes", () => {
  const TROIS_LIGNES = [
    ["F-114", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Prestation", "20,5", "620"],
    ["F-114", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Frais", "1", "180"],
    ["F-114", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Astreinte", "2", "150"],
  ];

  it("écrit une facture et ses trois prestations", async () => {
    const contexte = await direction();

    const bilan = attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, TROIS_LIGNES),
      ),
    );

    expect(bilan).toMatchObject({ source: "QONTO", creees: 1 });

    const facture = await db.factureClient.findUniqueOrThrow({
      where: { sourceExterneId: "QONTO:facture:F-114" },
      include: { lignes: { orderBy: { rang: "asc" } } },
    });

    expect(facture.montantHtCentimes).toBe(1_319_000);
    expect(facture.statut).toBe("A_PAYER");
    expect(facture.lignes).toHaveLength(3);
    expect(facture.lignes[0].sourceExterneId).toBe("QONTO:facture:F-114:ligne:1");
    expect(facture.lignes[0].quantiteCentiemes).toBe(2050);
    expect(facture.lignes[0].prixUnitaireCentimes).toBe(62_000);
  });

  it("écarte une prestation retirée de la facture, sans l'effacer", async () => {
    const contexte = await direction();

    attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, TROIS_LIGNES),
      ),
    );

    // La facture est corrigée chez le fournisseur : l'astreinte disparaît.
    const second = attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, TROIS_LIGNES.slice(0, 2)),
      ),
    );

    expect(second.absentes).toBe(1);

    const lignes = await db.ligneFactureClient.findMany({ orderBy: { rang: "asc" } });
    // Trois lignes en base, dont une écartée : rien n'a été supprimé.
    expect(lignes).toHaveLength(3);
    expect(lignes[2].intitule).toBe("Astreinte");
    expect(lignes[2].absenteDepuisLe).not.toBeNull();
  });

  it("écarte une facture que la source ne rend plus, puis la ramène si elle revient", async () => {
    const contexte = await direction();
    const deuxFactures = [
      ["F-200", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Prestation", "20", "600"],
      ["F-201", "Nova Retail", "2026-10-02", "2026-11-01", "draft", "Prestation", "10", "500"],
    ];

    attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, deuxFactures),
      ),
    );

    // Le brouillon F-201 est supprimé chez Qonto.
    const second = attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, deuxFactures.slice(0, 1)),
      ),
    );

    expect(second.absentes).toBe(1);
    const ecartee = await db.factureClient.findUniqueOrThrow({
      where: { sourceExterneId: "QONTO:facture:F-201" },
      include: { lignes: true },
    });
    expect(ecartee.absenteDepuisLe).not.toBeNull();
    // Ses lignes partent avec elle : sinon le détail d'un total contiendrait
    // une ligne que le total ne compte plus.
    expect(ecartee.lignes[0].absenteDepuisLe).not.toBeNull();

    // Il réapparaît : la facture revient dans les totaux.
    attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, deuxFactures),
      ),
    );

    const revenue = await db.factureClient.findUniqueOrThrow({
      where: { sourceExterneId: "QONTO:facture:F-201" },
      include: { lignes: true },
    });
    expect(revenue.absenteDepuisLe).toBeNull();
    expect(revenue.lignes[0].absenteDepuisLe).toBeNull();
  });

  it("n'écarte rien en dehors de la fenêtre demandée", async () => {
    // Une facture qu'on n'a pas cherchée n'est pas une facture absente. Sans
    // cette borne, synchroniser octobre effacerait septembre des totaux.
    const contexte = await direction();

    attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", du: "2026-09-01", au: "2026-09-30" },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, [
          ["F-900", "Méridien Tech", "2026-09-15", "2026-10-15", "paid", "Prestation", "20", "600"],
        ]),
      ),
    );

    const second = attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, [
          ["F-901", "Nova Retail", "2026-10-05", "2026-11-05", "unpaid", "Prestation", "10", "500"],
        ]),
      ),
    );

    expect(second.absentes).toBe(0);
    const septembre = await db.factureClient.findUniqueOrThrow({
      where: { sourceExterneId: "QONTO:facture:F-900" },
    });
    expect(septembre.absenteDepuisLe).toBeNull();
  });

  it("ne touche pas au rapprochement d'une ligne vers une mission", async () => {
    const contexte = await direction();

    attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, TROIS_LIGNES),
      ),
    );

    const compte = await db.compte.create({ data: { nom: "Méridien Tech" } });
    await db.factureClient.update({
      where: { sourceExterneId: "QONTO:facture:F-114" },
      data: { compteId: compte.id },
    });

    // Le TJM est corrigé chez le fournisseur.
    const corrigee = TROIS_LIGNES.map((ligne, index) =>
      index === 0 ? [...ligne.slice(0, 7), "640"] : ligne,
    );
    attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, corrigee),
      ),
    );

    const facture = await db.factureClient.findUniqueOrThrow({
      where: { sourceExterneId: "QONTO:facture:F-114" },
      include: { lignes: { orderBy: { rang: "asc" } } },
    });

    expect(facture.compteId).toBe(compte.id);
    expect(facture.lignes[0].prixUnitaireCentimes).toBe(64_000);
  });
});

describe("écrire les encaissements", () => {
  it("rattache un règlement à sa facture quand la référence correspond", async () => {
    const contexte = await direction();

    attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", ...OCTOBRE },
        contexte,
        await exportDeTest("QONTO", EN_TETES_FACTURES, [
          ["F-300", "Méridien Tech", "2026-10-01", "2026-10-31", "unpaid", "Prestation", "20", "600"],
        ]),
      ),
    );

    const bilan = attendreReussite(
      await synchroniserFinance(
        { objet: "PAIEMENTS", ...OCTOBRE },
        contexte,
        await exportDeTest(
          "QONTO",
          ["Date d'encaissement", "Montant", "Libellé", "Numéro de facture"],
          [
            ["2026-10-20", "14 400,00", "VIR MERIDIEN TECH", "F-300"],
            // Sans référence : « non affecté », visible plutôt que jeté.
            ["2026-10-22", "6 000,00", "VIR NOVA RETAIL", ""],
          ],
        ),
      ),
    );

    expect(bilan.creees).toBe(2);

    const facture = await db.factureClient.findUniqueOrThrow({
      where: { sourceExterneId: "QONTO:facture:F-300" },
      include: { paiements: true },
    });
    expect(facture.paiements).toHaveLength(1);
    expect(facture.paiements[0].montantCentimes).toBe(1_440_000);

    const orphelin = await db.paiement.findFirstOrThrow({ where: { factureId: null } });
    expect(orphelin.libelle).toBe("VIR NOVA RETAIL");
    expect(orphelin.factureExterneRef).toBeNull();
  });
});

describe("de quand datent les chiffres", () => {
  it("dit « périmé » quand rien n'a jamais été lu", async () => {
    const etat = await lireEtatSynchro(await direction());

    expect(etat.perimee).toBe(true);
    expect(etat.objets).toHaveLength(4);
    expect(etat.objets.every((objet) => objet.derniereLe === null)).toBe(true);
    expect(etat.peutSynchroniser).toBe(true);
  });

  it("ne propose pas le bouton à qui n'a pas le droit", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const etat = await lireEtatSynchro(contexteDe(moi.id, { ...contexteDuCode("MANAGER") }));

    expect(etat.peutSynchroniser).toBe(false);
  });

  it("donne l'âge de la dernière lecture réussie", async () => {
    const contexte = await direction();
    attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexte,
        await exportDeTest("PAYFIT", EN_TETES_CRA, [["Nathan Perrin", "c-001", "2026-09", "20", "20"]]),
      ),
    );

    const etat = await lireEtatSynchro(contexte);
    const cra = etat.objets.find((objet) => objet.objet === "CRA")!;

    expect(cra.derniereLe).not.toBeNull();
    expect(cra.ageHeures).toBe(0);
    expect(cra.perimee).toBe(false);
    expect(cra.dernierEchecLe).toBeNull();
    // Les autres objets n'ont rien été lus : ils restent périmés.
    expect(etat.perimee).toBe(true);
  });

  it("signale un échec SURVENU APRÈS la dernière réussite, et pas avant", async () => {
    const contexte = await direction();
    const bonFichier = await exportDeTest("PAYFIT", EN_TETES_CRA, [
      ["Nathan Perrin", "c-001", "2026-09", "20", "20"],
    ]);
    const mauvaisFichier = await exportDeTest("PAYFIT", EN_TETES_CRA, [
      ["Nathan Perrin", "c-001", "2026-08", "21", "21"],
    ]);

    // Un échec d'abord, rattrapé ensuite : il n'intéresse plus personne.
    attendreEchec(await synchroniserFinance({ objet: "CRA", mois: "2026-10" }, contexte, mauvaisFichier));
    attendreReussite(await synchroniserFinance({ objet: "CRA", mois: "2026-09" }, contexte, bonFichier));

    const rattrape = await lireEtatSynchro(contexte);
    expect(rattrape.objets.find((objet) => objet.objet === "CRA")!.dernierEchecLe).toBeNull();

    // Un échec APRÈS la réussite, lui, doit se voir.
    attendreEchec(await synchroniserFinance({ objet: "CRA", mois: "2026-10" }, contexte, mauvaisFichier));

    const apres = await lireEtatSynchro(contexte);
    const cra = apres.objets.find((objet) => objet.objet === "CRA")!;
    expect(cra.dernierEchecLe).not.toBeNull();
    expect(cra.dernierEchecMessage).toContain("2026-08");
    // La dernière lecture réussie reste connue : les chiffres affichés sont
    // les siens, et c'est ce qu'il faut pouvoir dire.
    expect(cra.derniereLe).not.toBeNull();
  });
});
