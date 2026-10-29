/**
 * =============================================================================
 *  Rapprochement — proposer, confirmer, mémoriser
 * =============================================================================
 *  Étape 4 du lot 7. Deux moitiés, et elles ne se testent pas de la même
 *  façon :
 *
 *    · le MOTEUR DE PROPOSITIONS est pur — on lui donne ce qu'un outil a écrit
 *      et ce que le CRM connaît, il rend des propositions classées ;
 *    · le SERVICE écrit : une confirmation est une règle, et une règle
 *      s'applique à tout ce qui porte sa clé, maintenant et aux mois suivants.
 *
 *  La promesse qui compte le plus est la dernière : un rapprochement qu'il
 *  faudrait refaire chaque mois ne serait pas fait.
 * =============================================================================
 */

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  nomCommercial,
  proposerCompte,
  proposerConsultant,
  proposerMission,
} from "@/lib/finance/rapprochement";
import { cleFacture } from "@/lib/finance/source";
import {
  confirmerRapprochement,
  listerARapprocher,
  affecterMissionAFacture,
} from "@/lib/services/rapprochements";
import { synchroniserFinance, type ExportFinancier } from "@/lib/services/finance-synchro";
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

const MAINTENANT = new Date("2026-10-22T09:00:00");

const direction = async () =>
  contexteDe((await creerUtilisateur("DIRECTEUR")).id, { ...contexteDuCode("DIRECTEUR") });

// -----------------------------------------------------------------------------
//  Le moteur, sans base de données
// -----------------------------------------------------------------------------

describe("proposer un consultant d'après un nom de salarié", () => {
  const consultants = [
    { id: "n", prenom: "Nathan", nom: "Perrin", email: null },
    { id: "a", prenom: "Awa", nom: "Diop", email: null },
  ];

  it("accepte les deux ordres, parce que les exports varient", () => {
    expect(proposerConsultant("Nathan Perrin", consultants)[0]).toMatchObject({
      cible: { id: "n" },
      motif: "NOM_EXACT",
    });
    expect(proposerConsultant("PERRIN Nathan", consultants)[0]).toMatchObject({
      cible: { id: "n" },
      motif: "NOM_EXACT",
    });
  });

  it("ne propose rien sur un nom de famille trop court", () => {
    // Une proposition qu'on doit vérifier à chaque fois ne fait pas gagner de
    // temps, elle en fait perdre.
    const courts = [{ id: "r", prenom: "Jean", nom: "Roy", email: null }];
    expect(proposerConsultant("Jean-Pierre Royer", courts)).toEqual([]);
  });

  it("ne propose rien d'un nom inconnu", () => {
    expect(proposerConsultant("Camille Rivière", consultants)).toEqual([]);
    expect(proposerConsultant(null, consultants)).toEqual([]);
  });
});

describe("proposer un compte d'après un client facturé", () => {
  const comptes = [
    { id: "meridien", nom: "Méridien Tech", siren: "303265045" },
    { id: "groupe", nom: "Groupe Méridien", siren: "123456789" },
    { id: "nova", nom: "Nova Retail", siren: null },
  ];

  it("préfère le SIREN à tout le reste", () => {
    // « Méridien Tech » et « Groupe Méridien » peuvent être la filiale et la
    // maison-mère, facturées séparément : les confondre attribuerait le CA de
    // l'une à l'autre, et l'erreur survivrait à tous les tableaux de bord.
    const propositions = proposerCompte(
      { nom: "Groupe Méridien", numeroTva: null, identifiantFiscal: "303265045", email: null },
      comptes,
    );

    expect(propositions[0]).toMatchObject({ cible: { id: "meridien" }, motif: "SIREN" });
  });

  it("tire le SIREN d'un numéro de TVA français", () => {
    const propositions = proposerCompte(
      { nom: null, numeroTva: "FR40303265045", identifiantFiscal: null, email: null },
      comptes,
    );

    expect(propositions[0]).toMatchObject({ cible: { id: "meridien" }, motif: "NUMERO_TVA" });
  });

  it("n'en tire aucun d'un numéro étranger", () => {
    const propositions = proposerCompte(
      { nom: null, numeroTva: "BE0303265045", identifiantFiscal: null, email: null },
      comptes,
    );

    expect(propositions).toEqual([]);
  });

  it("reconnaît une adresse de facturation déjà connue", () => {
    const propositions = proposerCompte(
      { nom: null, numeroTva: null, identifiantFiscal: null, email: "Compta@Nova.test" },
      comptes,
      [{ compteId: "nova", email: "compta@nova.test" }],
    );

    expect(propositions[0]).toMatchObject({ cible: { id: "nova" }, motif: "EMAIL" });
  });

  it("ignore la forme juridique que l'outil colle au nom légal", () => {
    // Qonto facture « MERIDIEN TECH SAS », le CRM porte « Méridien Tech » :
    // sans ce nettoyage, aucune des deux ne contient l'autre et l'écran ne
    // proposait RIEN, alors que c'est le cas le plus courant de tous.
    const propositions = proposerCompte(
      { nom: "MERIDIEN TECH SAS", numeroTva: null, identifiantFiscal: null, email: null },
      comptes,
    );

    // Et la correspondance devient EXACTE, pas seulement approchante : une
    // forme juridique n'est pas une différence de nom.
    expect(propositions[0]).toMatchObject({ cible: { id: "meridien" }, motif: "NOM_EXACT" });
  });

  it("ne mange pas un nom qui commence par une forme juridique", () => {
    // « SA » au début de « SA Nord Industries » est un début de nom, et une
    // forme juridique seule ne doit pas devenir une chaîne vide, qui
    // correspondrait à tout.
    expect(nomCommercial("SA Nord Industries")).toBe("sa nord industries");
    expect(nomCommercial("SAS")).toBe("sas");
    expect(nomCommercial("Méridien Tech S.A.S.")).toBe("meridien tech");
  });

  it("classe le nom exact avant le nom approchant", () => {
    const propositions = proposerCompte(
      { nom: "Méridien Tech", numeroTva: null, identifiantFiscal: null, email: null },
      comptes,
    );

    expect(propositions[0]).toMatchObject({ cible: { id: "meridien" }, motif: "NOM_EXACT" });
    // « Groupe Méridien » ne contient pas « Méridien Tech » et réciproquement :
    // il ne vient pas polluer la liste.
    expect(propositions).toHaveLength(1);
  });
});

describe("proposer une mission pour une facture", () => {
  const mission = (id: string, nom: string, debut: string, fin: string | null) => ({
    id,
    compteId: "meridien",
    consultant: { prenom: "Prénom", nom },
    debut: new Date(debut),
    fin: fin ? new Date(fin) : null,
  });

  it("ne propose rien tant que le client n'est pas rapproché", () => {
    // Sans compte, aucune mission n'est candidate : c'est le rapprochement du
    // client qui doit être fait d'abord, et l'écran le dit.
    expect(
      proposerMission(
        { compteId: null, du: null, au: null, emiseLe: new Date("2026-10-01"), intitule: null },
        [mission("m1", "Perrin", "2026-01-01", null)],
      ),
    ).toEqual([]);
  });

  it("propose la seule mission qui couvrait la période", () => {
    const propositions = proposerMission(
      {
        compteId: "meridien",
        du: new Date("2026-09-01"),
        au: new Date("2026-09-30"),
        emiseLe: new Date("2026-10-03"),
        intitule: "Prestation Data Engineer",
      },
      [
        mission("m1", "Perrin", "2026-01-01", "2027-01-01"),
        // Terminée avant la période facturée : hors jeu.
        mission("m2", "Diop", "2025-01-01", "2025-12-31"),
      ],
    );

    expect(propositions).toHaveLength(1);
    expect(propositions[0]).toMatchObject({ cible: { id: "m1" }, motif: "SEULE_MISSION" });
  });

  it("départage par le consultant nommé sur la ligne", () => {
    const propositions = proposerMission(
      {
        compteId: "meridien",
        du: null,
        au: null,
        emiseLe: new Date("2026-10-03"),
        intitule: "Prestation octobre — Nathan PERRIN",
      },
      [
        mission("m1", "Perrin", "2026-01-01", null),
        mission("m2", "Dubreuil", "2026-01-01", null),
      ],
    );

    expect(propositions).toHaveLength(1);
    expect(propositions[0]).toMatchObject({ cible: { id: "m1" }, motif: "CONSULTANT_NOMME" });
  });

  it("ne propose rien quand plusieurs missions restent possibles", () => {
    // Plusieurs missions actives chez un même client, c'est exactement le cas
    // où se tromper coûte cher. On préfère ne rien proposer.
    expect(
      proposerMission(
        {
          compteId: "meridien",
          du: null,
          au: null,
          emiseLe: new Date("2026-10-03"),
          intitule: "Prestation du mois",
        },
        [mission("m1", "Perrin", "2026-01-01", null), mission("m2", "Dubreuil", "2026-01-01", null)],
      ),
    ).toEqual([]);
  });

  it("garde une mission prolongée par un avenant signé", () => {
    // La fin qui fait foi est celle des avenants signés : une mission
    // prolongée jusqu'en mars couvre bien une facture de février.
    const propositions = proposerMission(
      {
        compteId: "meridien",
        du: new Date("2027-02-01"),
        au: new Date("2027-02-28"),
        emiseLe: new Date("2027-03-02"),
        intitule: "Prestation février",
      },
      [mission("m1", "Perrin", "2026-01-01", new Date("2027-03-31").toISOString())],
    );

    expect(propositions[0]).toMatchObject({ cible: { id: "m1" } });
  });
});

// -----------------------------------------------------------------------------
//  Le service
// -----------------------------------------------------------------------------

/** Un export de CRA déposé, en octets. */
async function exportCra(lignes: (string | number)[][]): Promise<ExportFinancier> {
  const classeur = new ExcelJS.Workbook();
  const feuille = classeur.addWorksheet("Export");
  feuille.addRow(["Salarié", "ContractId", "Mois", "Jours payés"]);
  for (const ligne of lignes) feuille.addRow(ligne);

  const brut = (await classeur.xlsx.writeBuffer()) as unknown as Buffer;
  const contenu = brut.buffer.slice(
    brut.byteOffset,
    brut.byteOffset + brut.byteLength,
  ) as ArrayBuffer;

  return { outil: "PAYFIT", nom: "paie.xlsx", tailleOctets: contenu.byteLength, contenu };
}

describe("qui peut rapprocher", () => {
  it("refuse un ingénieur d'affaires, en lecture comme en écriture", async () => {
    // Rapprocher déplace du chiffre d'affaires d'un compte vers un autre : ce
    // n'est pas l'écran d'un ingénieur d'affaires, et la liste elle-même ne
    // doit pas lui montrer les factures des équipes voisines.
    const moi = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(moi.id, { ...contexteDuCode("MANAGER") });

    expect(attendreEchec(await listerARapprocher(contexte)).code).toBe("DROIT");
    expect(
      attendreEchec(
        await confirmerRapprochement(
          {
            typeRapprochement: "CONSULTANT",
            sourceExterne: "PAYFIT",
            cleExterne: "c-001",
            cibleId: "peu-importe",
          },
          contexte,
        ),
      ).code,
    ).toBe("DROIT");
  });
});

describe("confirmer un consultant", () => {
  it("rattache le CRA déjà synchronisé, et le journal garde la trace", async () => {
    const contexte = await direction();
    const consultant = await creerCandidatEnBase({
      prenom: "Nathan",
      nom: "Perrin",
      statut: "CONSULTANT",
    });

    attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexte,
        await exportCra([["Nathan Perrin", "c-001", "2026-09", "20,5"]]),
      ),
    );

    const bilan = attendreReussite(
      await confirmerRapprochement(
        {
          typeRapprochement: "CONSULTANT",
          sourceExterne: "PAYFIT",
          cleExterne: "c-001",
          libelleExterne: "Nathan Perrin",
          cibleId: consultant.id,
        },
        contexte,
      ),
    );

    expect(bilan.lignesRattachees).toBe(1);

    const cra = await db.craMensuel.findUniqueOrThrow({
      where: { sourceExterneId: "PAYFIT:cra:c-001:2026-09" },
    });
    expect(cra.candidatId).toBe(consultant.id);

    // Un rapprochement est une décision humaine : il est journalisé, à la
    // différence des miroirs, qui sont des copies.
    const journal = await db.journalModification.findMany({
      where: { objet: "RAPPROCHEMENT" },
    });
    expect(journal).toHaveLength(1);
    expect(journal[0].action).toBe("CREATION");
    expect(journal[0].auteurId).toBe(contexte.utilisateurId);
  });

  it("vaut pour les mois suivants, sans qu'on le redemande", async () => {
    // LA promesse de cette étape : un rapprochement qu'il faudrait refaire
    // chaque mois ne serait pas fait.
    const contexte = await direction();
    const consultant = await creerCandidatEnBase({ nom: "Perrin", statut: "CONSULTANT" });

    attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexte,
        await exportCra([["Nathan Perrin", "c-001", "2026-09", "20"]]),
      ),
    );
    attendreReussite(
      await confirmerRapprochement(
        {
          typeRapprochement: "CONSULTANT",
          sourceExterne: "PAYFIT",
          cleExterne: "c-001",
          cibleId: consultant.id,
        },
        contexte,
      ),
    );

    // Le mois d'octobre arrive. Personne ne reconfirme quoi que ce soit.
    const bilan = attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-10" },
        contexte,
        await exportCra([["Nathan Perrin", "c-001", "2026-10", "21"]]),
      ),
    );

    expect(bilan.creees).toBe(1);
    expect(bilan.rattachees).toBeGreaterThan(0);

    const octobre = await db.craMensuel.findUniqueOrThrow({
      where: { sourceExterneId: "PAYFIT:cra:c-001:2026-10" },
    });
    expect(octobre.candidatId).toBe(consultant.id);

    // Et plus rien n'attend : la liste est vide.
    const reste = attendreReussite(await listerARapprocher(contexte));
    expect(reste.salaries).toEqual([]);
  });

  it("corrige une erreur de cible, et re-pointe ce qui était rattaché", async () => {
    // Il n'y a pas de fonction pour supprimer une règle : se tromper se répare
    // en confirmant la bonne cible, ce qui déplace du même coup tout ce qui
    // avait été rattaché.
    const contexte = await direction();
    const bon = await creerCandidatEnBase({ nom: "Perrin", statut: "CONSULTANT" });
    const mauvais = await creerCandidatEnBase({ nom: "Dubreuil", statut: "CONSULTANT" });

    attendreReussite(
      await synchroniserFinance(
        { objet: "CRA", mois: "2026-09" },
        contexte,
        await exportCra([["Nathan Perrin", "c-001", "2026-09", "20"]]),
      ),
    );

    const demande = {
      typeRapprochement: "CONSULTANT",
      sourceExterne: "PAYFIT",
      cleExterne: "c-001",
    };

    attendreReussite(await confirmerRapprochement({ ...demande, cibleId: mauvais.id }, contexte));
    attendreReussite(await confirmerRapprochement({ ...demande, cibleId: bon.id }, contexte));

    const cra = await db.craMensuel.findUniqueOrThrow({
      where: { sourceExterneId: "PAYFIT:cra:c-001:2026-09" },
    });
    expect(cra.candidatId).toBe(bon.id);

    // Une seule règle, corrigée — pas deux règles contradictoires.
    expect(await db.rapprochementFinancier.count()).toBe(1);
    // Et la correction se lit : création, puis modification du consultant.
    const journal = await db.journalModification.findMany({
      where: { objet: "RAPPROCHEMENT" },
      orderBy: { creeLe: "asc" },
    });
    expect(journal.map((ligne) => ligne.action)).toEqual(["CREATION", "MODIFICATION"]);
    expect(journal[1].champ).toBe("candidatId");
  });

  it("refuse de rapprocher une fiche anonymisée", async () => {
    // Y rattacher un CRA reconstituerait par la bande ce que l'anonymisation a
    // effacé.
    const contexte = await direction();
    const candidat = await creerCandidatEnBase({ nom: "Perrin", statut: "CONSULTANT" });
    await db.candidat.update({
      where: { id: candidat.id },
      data: { anonymiseLe: MAINTENANT },
    });

    const refus = attendreEchec(
      await confirmerRapprochement(
        {
          typeRapprochement: "CONSULTANT",
          sourceExterne: "PAYFIT",
          cleExterne: "c-001",
          cibleId: candidat.id,
        },
        contexte,
      ),
    );

    expect(refus.message).toContain("anonymisée");
  });
});

describe("la liste de ce qui attend", () => {
  it("regroupe par contrat, compte les mois, et propose", async () => {
    const contexte = await direction();
    await creerCandidatEnBase({ prenom: "Nathan", nom: "Perrin", statut: "CONSULTANT" });

    for (const mois of ["2026-08", "2026-09"]) {
      attendreReussite(
        await synchroniserFinance(
          { objet: "CRA", mois },
          contexte,
          await exportCra([["Nathan Perrin", "c-001", mois, "20"]]),
        ),
      );
    }

    const liste = attendreReussite(await listerARapprocher(contexte));

    expect(liste.salaries).toHaveLength(1);
    expect(liste.salaries[0]).toMatchObject({
      salarieExterneId: "c-001",
      salarieExterneNom: "Nathan Perrin",
      moisEnAttente: 2,
    });
    expect(liste.salaries[0].propositions[0].motif).toBe("NOM_EXACT");
    // Les options du choix manuel viennent du service, pas de l'écran.
    expect(liste.options.consultants).toHaveLength(1);
  });
});

describe("rapprocher une facture d'une mission", () => {
  /** Un compte, un consultant, une mission : de quoi facturer. */
  async function unPlacement() {
    const moi = await creerUtilisateur("DIRECTEUR");
    const compte = await creerCompte("Méridien Tech");
    const candidat = await creerCandidatEnBase({ nom: "Perrin", statut: "CONSULTANT" });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: moi.id });
    const mission = await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: moi.id,
      demarragePrevuLe: new Date("2026-01-05T00:00:00"),
      finPrevueLe: new Date("2027-01-05T00:00:00"),
    });
    return { contexte: contexteDe(moi.id, { ...contexteDuCode("DIRECTEUR") }), compte, mission };
  }

  async function uneFacture(
    reference: string | null,
    compteId: string | null,
    numero = "F-114",
  ) {
    return db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: MAINTENANT,
        sourceExterneId: cleFacture("QONTO", numero),
        numero,
        compteId,
        reference,
        emiseLe: new Date("2026-10-01T00:00:00"),
        prestationDu: new Date("2026-09-01T00:00:00"),
        prestationAu: new Date("2026-09-30T00:00:00"),
        montantHtCentimes: 1_271_000,
        montantTtcCentimes: 1_525_200,
        lignes: {
          create: [
            {
              sourceExterne: "QONTO",
              synchroniseLe: MAINTENANT,
              sourceExterneId: `${cleFacture("QONTO", numero)}:ligne:1`,
              rang: 1,
              intitule: "Prestation Data Engineer",
              quantiteCentiemes: 2050,
              prixUnitaireCentimes: 62_000,
              montantHtCentimes: 1_271_000,
            },
          ],
        },
      },
    });
  }

  it("mémorise par la référence, et rattache aussi les lignes", async () => {
    const { contexte, compte, mission } = await unPlacement();
    await uneFacture("MIS-0042", compte.id);

    const bilan = attendreReussite(
      await confirmerRapprochement(
        {
          typeRapprochement: "MISSION",
          sourceExterne: "QONTO",
          cleExterne: "MIS-0042",
          cibleId: mission.id,
        },
        contexte,
      ),
    );

    // La facture ET sa ligne : un total et son détail ne doivent pas désigner
    // deux missions différentes.
    expect(bilan.lignesRattachees).toBe(2);

    const facture = await db.factureClient.findFirstOrThrow({
      where: { numero: "F-114" },
      include: { lignes: true },
    });
    expect(facture.missionId).toBe(mission.id);
    expect(facture.lignes[0].missionId).toBe(mission.id);
  });

  it("reconnaît la même référence écrite autrement", async () => {
    // Une référence de bon de commande arrive en « MIS-0042 », « mis-0042 » ou
    // « MIS 0042 » selon le mois : la clé est normalisée.
    const { contexte, compte, mission } = await unPlacement();
    await uneFacture("MIS-0042", compte.id, "F-200");

    attendreReussite(
      await confirmerRapprochement(
        {
          typeRapprochement: "MISSION",
          sourceExterne: "QONTO",
          cleExterne: "  mis-0042  ",
          cibleId: mission.id,
        },
        contexte,
      ),
    );

    const facture = await db.factureClient.findFirstOrThrow({ where: { numero: "F-200" } });
    expect(facture.missionId).toBe(mission.id);
  });

  it("désigne la mission d'une facture sans référence, sans créer de règle", async () => {
    // Sans référence il n'y a AUCUNE clé stable : fabriquer une règle sur le
    // numéro de facture remplirait la table de règles mortes.
    const { contexte, compte, mission } = await unPlacement();
    const facture = await uneFacture(null, compte.id, "F-300");

    attendreReussite(await affecterMissionAFacture(facture.id, mission.id, contexte));

    const apres = await db.factureClient.findUniqueOrThrow({
      where: { id: facture.id },
      include: { lignes: true },
    });
    expect(apres.missionId).toBe(mission.id);
    expect(apres.lignes[0].missionId).toBe(mission.id);
    expect(await db.rapprochementFinancier.count()).toBe(0);
  });

  it("renvoie vers la règle quand la facture porte une référence", async () => {
    const { contexte, compte, mission } = await unPlacement();
    const facture = await uneFacture("MIS-0042", compte.id, "F-400");

    const refus = attendreEchec(
      await affecterMissionAFacture(facture.id, mission.id, contexte),
    );

    expect(refus.message).toContain("référence");
  });

  it("annonce qu'une facture sans référence n'est pas mémorisable", async () => {
    const { contexte, compte } = await unPlacement();
    await uneFacture(null, compte.id, "F-500");

    const liste = attendreReussite(await listerARapprocher(contexte));
    const facture = liste.factures.find((ligne) => ligne.numero === "F-500")!;

    expect(facture.memorisable).toBe(false);
    expect(facture.sourceExterne).toBe("QONTO");
    // La mission est proposée : c'est la seule du compte sur la période.
    expect(facture.propositions[0].motif).toBe("SEULE_MISSION");
  });
});

describe("confirmer un client", () => {
  it("rattache toutes ses factures, présentes et à venir", async () => {
    const contexte = await direction();
    const compte = await creerCompte("Méridien Tech");

    for (const numero of ["F-1", "F-2"]) {
      await db.factureClient.create({
        data: {
          sourceExterne: "QONTO",
          synchroniseLe: MAINTENANT,
          sourceExterneId: cleFacture("QONTO", numero),
          numero,
          tiersExterneId: "cli-1",
          tiersExterneNom: "MERIDIEN TECH SAS",
          emiseLe: new Date("2026-10-01T00:00:00"),
          montantHtCentimes: 500_000,
          montantTtcCentimes: 600_000,
        },
      });
    }

    const bilan = attendreReussite(
      await confirmerRapprochement(
        {
          typeRapprochement: "CLIENT",
          sourceExterne: "QONTO",
          cleExterne: "cli-1",
          libelleExterne: "MERIDIEN TECH SAS",
          cibleId: compte.id,
        },
        contexte,
      ),
    );

    expect(bilan.lignesRattachees).toBe(2);
    expect(await db.factureClient.count({ where: { compteId: compte.id } })).toBe(2);
  });

  it("rattache aussi les factures sans identifiant client, par leur nom", async () => {
    // Tous les exports ne portent pas d'identifiant de client : la clé se
    // replie alors sur le nom. Ne chercher que `tiersExterneId` écrivait bien
    // la règle et ne rattachait RIEN — l'écran annonçait un succès et la ligne
    // revenait. Le défaut ne s'est vu qu'en cliquant dans le navigateur.
    const contexte = await direction();
    const compte = await creerCompte("Méridien Tech");

    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: MAINTENANT,
        sourceExterneId: cleFacture("QONTO", "F-sans-id"),
        numero: "F-sans-id",
        // Aucun identifiant chez l'outil : seul le nom le désigne.
        tiersExterneId: null,
        tiersExterneNom: "MERIDIEN TECH SAS",
        emiseLe: new Date("2026-10-01T00:00:00"),
        montantHtCentimes: 1_271_000,
        montantTtcCentimes: 1_525_200,
      },
    });

    const bilan = attendreReussite(
      await confirmerRapprochement(
        {
          typeRapprochement: "CLIENT",
          sourceExterne: "QONTO",
          // L'écran envoie le nom quand il n'a pas d'identifiant.
          cleExterne: "MERIDIEN TECH SAS",
          libelleExterne: "MERIDIEN TECH SAS",
          cibleId: compte.id,
        },
        contexte,
      ),
    );

    expect(bilan.lignesRattachees).toBe(1);
    const facture = await db.factureClient.findFirstOrThrow({ where: { numero: "F-sans-id" } });
    expect(facture.compteId).toBe(compte.id);

    // Et la ligne a bien quitté la liste d'attente.
    const reste = attendreReussite(await listerARapprocher(contexte));
    expect(reste.clients).toEqual([]);
  });

  it("classe les clients en attente par enjeu, pas par nombre de factures", async () => {
    // On rapproche d'abord ce qui pèse sur les chiffres.
    const contexte = await direction();

    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: MAINTENANT,
        sourceExterneId: cleFacture("QONTO", "petit-1"),
        tiersExterneId: "cli-petit",
        tiersExterneNom: "Petit client",
        emiseLe: new Date("2026-10-01T00:00:00"),
        montantHtCentimes: 100_000,
        montantTtcCentimes: 120_000,
      },
    });
    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        synchroniseLe: MAINTENANT,
        sourceExterneId: cleFacture("QONTO", "gros-1"),
        tiersExterneId: "cli-gros",
        tiersExterneNom: "Gros client",
        emiseLe: new Date("2026-10-02T00:00:00"),
        montantHtCentimes: 5_000_000,
        montantTtcCentimes: 6_000_000,
      },
    });

    const liste = attendreReussite(await listerARapprocher(contexte));

    expect(liste.clients.map((client) => client.tiersExterneNom)).toEqual([
      "Gros client",
      "Petit client",
    ]);
    expect(liste.clients[0].montantHtCentimes).toBe(5_000_000);
  });
});
