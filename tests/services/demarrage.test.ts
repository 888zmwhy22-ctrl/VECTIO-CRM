/**
 * =============================================================================
 *  Le démarrage R+ → (Propal) → RH+ → D+ par le BM qui porte la mission (lot 11b)
 * =============================================================================
 *  Situation de départ, toujours la même : Camille (BM A) a sourcé le
 *  candidat et le suit ; Bruno (BM B) porte le besoin, donc la mission née au
 *  R+. Les deux sont sous Diane, la direction. Bruno ne voit PAS le candidat
 *  dans son périmètre — c'est précisément ce qui le bloquait avant ce lot.
 * =============================================================================
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { racineDocuments } from "@/lib/documents/stockage-local";
import { lireEvenementsActivite } from "@/lib/services/indicateurs";
import { PERIMETRE_TOTAL } from "@/lib/perimetre";
import * as demarrage from "@/lib/services/demarrage";
import { manqueLeve } from "@/lib/services/manques";
import * as missions from "@/lib/services/missions";
import * as positionnements from "@/lib/services/positionnements";
import * as candidats from "@/lib/services/candidats";
import { lireFicheCandidat } from "@/lib/services/candidats";
import {
  attendreEchec,
  attendreReussite,
  candidatPretPourEc1,
  contexteDUn,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
  joindrePiecesDeVigilance,
  enProduction,
} from "../outils";

// Une panne au milieu de la transaction, à la demande : on remplace le corps
// du D+ par une version qui lève quand le drapeau est levé.
const panne = vi.hoisted(() => ({ active: false }));
vi.mock("@/lib/services/missions", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/services/missions")>();
  return {
    ...original,
    ecrireDPlus: async (...args: Parameters<typeof original.ecrireDPlus>) => {
      if (panne.active) throw new Error("Panne simulée au milieu du D+");
      return original.ecrireDPlus(...args);
    },
  };
});

const PDF = new TextEncoder().encode("%PDF-1.4 contrat de test");
const fichierPdf = (nom: string) => ({ nom, tailleOctets: PDF.byteLength, contenu: PDF });

function compterFichiers(dossier = racineDocuments()): number {
  return existsSync(dossier)
    ? readdirSync(dossier).reduce(
        (total, nom) =>
          total + (statSync(path.join(dossier, nom)).isDirectory() ? compterFichiers(path.join(dossier, nom)) : 1),
        0,
      )
    : 0;
}

/** Un R+ de Bruno sur le candidat de Camille, candidat arrivé à l'EC2 avec deux « go ». */
async function situation(options: { surchargeCandidat?: Parameters<typeof candidatPretPourEc1>[0]; avecGo?: boolean } = {}) {
  const diane = await creerUtilisateur("FOUNDER", { prenom: "Diane" });
  const camille = await creerUtilisateur("MANAGER", { prenom: "Camille", responsableId: diane.id });
  const bruno = await creerUtilisateur("MANAGER", { prenom: "Bruno", responsableId: diane.id });
  const compte = await creerCompte("Méridien Tech");

  const candidat = await candidatPretPourEc1({
    proprietaireId: camille.id,
    etape: "EC2",
    statut: "EN_PROCESS",
    ...options.surchargeCandidat,
  });
  if (options.avecGo !== false) {
    for (const niveau of [1, 2]) {
      await db.entretien.create({
        data: { candidatId: candidat.id, niveau, dateEntretien: new Date("2026-10-01T10:00:00"), compteRendu: "Bien", avis: "GO" },
      });
    }
  }

  const besoin = await db.besoin.create({
    data: { titre: "Data Engineer", compteId: compte.id, proprietaireId: bruno.id, statut: "OUVERT", entite: "mistral" },
  });
  const contexteBruno = contexteDUn(bruno);
  // Le positionnement est fait par Bruno : le candidat est dans le vivier commun.
  const positionnement = attendreReussite(
    await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id }, contexteBruno),
  );
  attendreReussite(
    await positionnements.changerEtapePositionnement(
      positionnement.id,
      { etape: "R_PLUS", tjmVendu: 650, demarragePrevuLe: "2026-12-01" },
      contexteBruno,
    ),
  );
  const mission = await db.mission.findUniqueOrThrow({ where: { positionnementId: positionnement.id } });
  return { diane, camille, bruno, compte, candidat, besoin, positionnement, mission, contexteBruno };
}

const SAISIE = { demarrageReelLe: "2026-12-01", propositionContrat: "SALARIE", propositionSalaireCentimes: "5200000" };
const PIECES = { contrat: fichierPdf("contrat.pdf"), ordreDeMission: fichierPdf("odm.pdf") };

describe("le BM qui porte la mission fait démarrer le candidat d'un autre", () => {
  it("fait Propal, RH+ et D+ en un geste, sans demande d'accès", async () => {
    const { bruno, camille, candidat, mission, besoin, contexteBruno } = await situation();

    const demarree = attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));

    expect(demarree.statut).toBe("EN_COURS");
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.etape).toBe("RH_PLUS");
    expect(relu.rhPlusLe).not.toBeNull();
    expect(relu.propositionSalaireCentimes).toBe(5_200_000);
    expect(relu.statut).toBe("CONSULTANT");
    // Le porteur du candidat ne change JAMAIS.
    expect(relu.proprietaireId).toBe(camille.id);
    // Lot « Variable » : le porteur au D+ est figé — c'est Bruno, qui porte
    // le besoin, et non Camille, qui a sourcé.
    expect(demarree.porteurAuDPlusId).toBe(bruno.id);
    expect((await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } })).statut).toBe("D_PLUS");
    expect(await db.accesCompte.count()).toBe(0);
    expect(await db.accordDemarrage.count()).toBe(0);

    // Les pièces sont rangées : le contrat chez la personne, l'ordre de mission sur la mission.
    const documents = await db.document.findMany({ where: { candidatId: candidat.id, type: { in: ["CONTRAT", "ORDRE_MISSION"] } } });
    expect(documents.find((d) => d.type === "CONTRAT")?.missionId).toBeNull();
    expect(documents.find((d) => d.type === "ORDRE_MISSION")?.missionId).toBe(mission.id);

    // Propal puis RH+ : deux lignes distinctes au journal.
    const etapes = await db.journalModification.findMany({
      where: { objet: "CANDIDAT", objetId: candidat.id, champ: "etape" },
      orderBy: { creeLe: "asc" },
    });
    expect(etapes.map((ligne) => ligne.nouvelleValeur)).toEqual(expect.arrayContaining(["PROPAL", "RH_PLUS"]));
    void bruno;
  });

  it("le crédit va à chacun : R+ au positionnement, D+ à la mission, RH+ et sourcing au porteur du candidat", async () => {
    const { bruno, camille, candidat, mission, positionnement, contexteBruno } = await situation();
    attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));

    const evenements = await lireEvenementsActivite(PERIMETRE_TOTAL, {
      debut: new Date("2020-01-01T00:00:00"),
      fin: new Date("2030-01-01T00:00:00"),
      portee: "groupe",
    });
    const rPlus = evenements.filter((e) => e.indicateur === "R_PLUS");
    const dPlus = evenements.filter((e) => e.indicateur === "D_PLUS");
    expect(rPlus.map((e) => e.personneId)).toEqual([positionnement.proprietaireId]);
    expect(dPlus.map((e) => e.personneId)).toEqual([bruno.id]);
    expect((await db.mission.findUniqueOrThrow({ where: { id: mission.id } })).proprietaireId).toBe(bruno.id);
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.proprietaireId).toBe(camille.id);
  });

  it("le BM qui suit le candidat le voit toujours après le D+", async () => {
    const { camille, candidat, mission, contexteBruno } = await situation();
    attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));

    attendreReussite(await lireFicheCandidat(candidat.id, {}, contexteDUn(camille)));
  });

  it("n'exige pas la copie du titre de séjour par défaut", async () => {
    const { mission, contexteBruno } = await situation();
    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.titreSejourExige).toBe(false);
    attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));
  });

  it("l'exige quand l'autorisation de travail est un titre de séjour", async () => {
    const { mission, contexteBruno } = await situation({
      surchargeCandidat: { autorisationTravail: "TITRE_SEJOUR", titreSejourJusquau: new Date("2030-01-01T00:00:00") },
    });
    const refus = attendreEchec(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));
    expect(refus.message).toContain("titre de séjour");
    attendreReussite(
      await demarrage.demarrer(mission.id, SAISIE, { ...PIECES, titreSejour: fichierPdf("titre.pdf") }, contexteBruno),
    );
  });

  it("l'opposition au démarchage ne bloque pas, et ne figure pas dans les manques", async () => {
    const { candidat, mission, contexteBruno } = await situation();
    await db.candidat.update({ where: { id: candidat.id }, data: { optOut: true, optOutLe: new Date() } });

    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.manquesHorsPanneau.map((manque) => manque.libelle).join(" ")).not.toMatch(/démarchage|oppos/i);
    attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));
  });

  it("exige au moins l'EC1 « go » règle éteinte ; parcours express (lot S4), il est sauté", async () => {
    const { mission, contexteBruno } = await situation({ avecGo: false });
    // Lecture seule : en production, un dépôt de pièce serait refusé (SharePoint).
    const eteinte = await enProduction(async () => attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno)));
    expect(eteinte.manquesHorsPanneau.map((entree) => entree.code)).toContain("DEMARRAGE_ENTRETIENS");
    const express = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(express.manquesHorsPanneau.map((entree) => entree.code)).not.toContain("DEMARRAGE_ENTRETIENS");
  });

  it("lot S3 : la Propal à faire prend le statut recherché ; le montant ne retient pas le D+", async () => {
    const { candidat, mission, contexteBruno } = await situation();
    attendreReussite(await demarrage.demarrer(mission.id, { demarrageReelLe: "2026-12-01" }, PIECES, contexteBruno));
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect([relu.propositionContrat, relu.propositionSalaireCentimes, relu.statut]).toEqual([
      candidat.typeContrat,
      null,
      "CONSULTANT",
    ]);
  });

  it("un freelance sans EC1 « go » démarre : la sélection devient un rappel (lot S3)", async () => {
    const { candidat, mission, contexteBruno } = await situation({
      surchargeCandidat: { typeContrat: "FREELANCE", pretentionTjm: 600 },
      avecGo: false,
    });
    // Lot S3 (décision de Louis du 07/12/2026) : l'EC1 d'un freelance est un
    // RAPPEL — dit dans le panneau, il ne retient plus le D+.
    const refus = attendreEchec(await demarrage.demarrer(mission.id, { demarrageReelLe: "2026-12-01" }, PIECES, contexteBruno));
    expect(refus.message).not.toContain("EC1");
    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.aCompleterEnsuite.map((entree) => entree.code)).toContain("DEMARRAGE_ENTRETIENS");
    await joindrePiecesDeVigilance(candidat.id, mission.id);
    attendreReussite(await demarrage.demarrer(mission.id, { demarrageReelLe: "2026-12-01" }, PIECES, contexteBruno));
  });

  it("accepte un freelance avec son contrat, sans Propal ni RH+", async () => {
    const { candidat, mission, contexteBruno } = await situation({
      surchargeCandidat: { typeContrat: "FREELANCE", pretentionTjm: 600 },
    });
    // Lot 11b : un sous-traitant au-delà de 5 000 € HT ne démarre pas sans
    // ses pièces de vigilance.
    const refus = attendreEchec(await demarrage.demarrer(mission.id, { demarrageReelLe: "2026-12-01" }, PIECES, contexteBruno));
    expect(refus.message).toContain("attestation de vigilance URSSAF");
    // L'écran nomme CHAQUE pièce : même code, même mission, deux manques.
    const vigilance = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno)).manquesHorsPanneau.filter(
      (entree) => entree.code === "DEMARRAGE_VIGILANCE",
    );
    // 09/12/2026 : l'attestation fiscale et la RC Pro s'y ajoutent.
    expect(vigilance.map((entree) => entree.libelle)).toEqual([
      expect.stringContaining("URSSAF"),
      expect.stringContaining("immatriculation"),
      expect.stringContaining("fiscale"),
      expect.stringContaining("RC professionnelle"),
    ]);
    await joindrePiecesDeVigilance(candidat.id, mission.id);
    attendreReussite(await demarrage.demarrer(mission.id, { demarrageReelLe: "2026-12-01" }, PIECES, contexteBruno));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).etape).toBe("EC2");
  });
});

describe("le SIRET du client au premier D+ (corrections terrain V1, point 10)", () => {
  it("est proposé dans le panneau, puis écrit sur le compte avec le D+", async () => {
    const { mission, contexteBruno } = await situation();
    await db.compte.update({ where: { id: mission.compteId }, data: { siret: null, siren: null } });

    // Lot S3 : un rappel, qui ne retient pas le D+ — le champ reste offert.
    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.siretExige).toBe(true);
    expect(etat.aCompleterEnsuite.map((entree) => entree.code)).toContain("DEMARRAGE_SIRET");

    attendreReussite(await demarrage.demarrer(mission.id, { ...SAISIE, siretCompte: "732 829 320 00074" }, PIECES, contexteBruno));
    const compte = await db.compte.findUniqueOrThrow({ where: { id: mission.compteId } });
    expect([compte.siret, compte.siren]).toEqual(["73282932000074", "732829320"]);
  });
});

describe("la PTC (corrections terrain V1)", () => {
  it("est facultative : le D+ passe sans elle, et l'écran sait qu'elle manque", async () => {
    const { mission, contexteBruno } = await situation();
    expect(attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno)).ptc).toEqual({
      jointe: false,
      // Lot « Documents de mission » : aucune PTC générée pour ce besoin.
      generee: false,
    });
    attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));
  });

  it("déposée dans le geste, elle appartient à la MISSION", async () => {
    const { mission, contexteBruno } = await situation();
    attendreReussite(
      await demarrage.demarrer(mission.id, SAISIE, { ...PIECES, ptc: fichierPdf("ptc.pdf") }, contexteBruno),
    );
    const ptc = await db.document.findFirstOrThrow({ where: { type: "PTC", missionId: mission.id } });
    expect(ptc.missionId).toBe(mission.id);
  });
});

describe("les droits", () => {
  it("refuse une habilitation sans droit de placement", async () => {
    const { mission } = await situation();
    const alternant = await creerUtilisateur("ALTERNANT");
    await db.mission.update({ where: { id: mission.id }, data: { proprietaireId: alternant.id } });

    const refus = attendreEchec(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteDUn(alternant)));
    expect(refus.code).toBe("DROIT");
  });

  it("le mode « voir comme » n'écrit rien", async () => {
    const { diane, mission, contexteBruno, candidat } = await situation();
    const fichiersAvant = compterFichiers();
    const refus = attendreEchec(
      await demarrage.demarrer(mission.id, SAISIE, PIECES, {
        ...contexteBruno,
        observateur: { utilisateurId: diane.id, prenom: "Diane", nom: "Martin", depuisLe: new Date() },
      }),
    );
    expect(refus.code).toBe("DROIT");
    expect((await db.mission.findUniqueOrThrow({ where: { id: mission.id } })).statut).toBe("A_DEMARRER");
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).etape).toBe("EC2");
    expect(compterFichiers()).toBe(fichiersAvant);
  });
});

describe("une panne au milieu ne laisse rien derrière elle", () => {
  it("ni RH+ seul, ni document, ni fichier orphelin", async () => {
    const { mission, candidat, contexteBruno } = await situation();
    const fichiersAvant = compterFichiers();
    const documentsAvant = await db.document.count();

    panne.active = true;
    try {
      await expect(demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno)).rejects.toThrow("Panne simulée");
    } finally {
      panne.active = false;
    }

    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.etape).toBe("EC2");
    expect(relu.rhPlusLe).toBeNull();
    expect((await db.mission.findUniqueOrThrow({ where: { id: mission.id } })).statut).toBe("A_DEMARRER");
    expect(await db.document.count()).toBe(documentsAvant);
    expect(compterFichiers()).toBe(fichiersAvant);
  });
});

describe("l'accord, seulement en cas de conflit", () => {
  /** Le candidat est aussi en RT sur un autre besoin. */
  async function avecRtAilleurs() {
    const base = await situation();
    const autreCompte = await creerCompte("Banque Exemple");
    const autreBesoin = await db.besoin.create({
      data: { titre: "Autre", compteId: autreCompte.id, proprietaireId: base.camille.id, statut: "RT", entite: "mistral" },
    });
    await db.positionnement.create({
      data: { besoinId: autreBesoin.id, candidatId: base.candidat.id, etape: "RT", rtLe: new Date(), proprietaireId: base.camille.id },
    });
    return { ...base, autreBesoin };
  }

  it("un simple CV envoyé ailleurs n'est pas un conflit", async () => {
    const { camille, candidat, mission, contexteBruno } = await situation();
    const autreBesoin = await db.besoin.create({
      data: { titre: "Autre", compteId: (await creerCompte("Autre SA")).id, proprietaireId: camille.id, statut: "SHOOTE", entite: "mistral" },
    });
    await db.positionnement.create({
      data: { besoinId: autreBesoin.id, candidatId: candidat.id, etape: "SHOOTE", proprietaireId: camille.id },
    });

    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.conflits).toEqual([]);
    attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));
    expect(await db.accordDemarrage.count()).toBe(0);
  });

  it("un RT actif ailleurs bloque le D+ jusqu'à l'accord", async () => {
    const { camille, mission, contexteBruno } = await avecRtAilleurs();

    const refus = attendreEchec(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));
    expect(refus.message).toContain("l'accord de Camille Martin");

    const demande = attendreReussite(await demarrage.demanderAccordDemarrage(mission.id, contexteBruno));
    expect(demande.statut).toBe("EN_ATTENTE");
    // Une seconde demande rend la même ligne, sans en créer une autre.
    attendreReussite(await demarrage.demanderAccordDemarrage(mission.id, contexteBruno));
    expect(await db.accordDemarrage.count()).toBe(1);

    attendreEchec(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));

    // Bruno ne décide pas pour Camille.
    const refusBruno = attendreEchec(await demarrage.deciderAccordDemarrage(demande.id, { decision: "ACCORDE" }, contexteBruno));
    expect(["DROIT", "PERIMETRE"]).toContain(refusBruno.code);

    attendreReussite(await demarrage.deciderAccordDemarrage(demande.id, { decision: "ACCORDE" }, contexteDUn(camille)));
    attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));

    const journal = await db.journalModification.count({ where: { objet: "ACCORD_DEMARRAGE", objetId: demande.id } });
    expect(journal).toBeGreaterThan(0);
  });

  it("une autre mission en cours est un conflit", async () => {
    const { candidat, compte, besoin, mission, contexteBruno, camille } = await situation();
    await db.mission.create({
      data: {
        candidatId: candidat.id,
        compteId: compte.id,
        besoinId: besoin.id,
        proprietaireId: camille.id,
        tjmVendu: 500,
        demarragePrevuLe: new Date("2026-01-05T00:00:00"),
        statut: "EN_COURS",
        entite: "mistral",
      },
    });
    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.conflits).toHaveLength(1);
    expect(etat.conflits[0]).toContain("mission en cours");
  });

  it("un refus sans motif est accepté (décision du 07/12/2026)", async () => {
    const { camille, mission, contexteBruno } = await avecRtAilleurs();
    const demande = attendreReussite(await demarrage.demanderAccordDemarrage(mission.id, contexteBruno));
    attendreReussite(await demarrage.deciderAccordDemarrage(demande.id, { decision: "REFUSE" }, contexteDUn(camille)));
  });

  it("un refus porte un motif facultatif, qui se lit dans le panneau", async () => {
    const { camille, mission, contexteBruno } = await avecRtAilleurs();
    const demande = attendreReussite(await demarrage.demanderAccordDemarrage(mission.id, contexteBruno));

    attendreReussite(
      await demarrage.deciderAccordDemarrage(demande.id, { decision: "REFUSE", motif: "Il part chez Banque Exemple" }, contexteDUn(camille)),
    );

    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.accord?.statut).toBe("REFUSE");
    expect(etat.accord?.motif).toBe("Il part chez Banque Exemple");
    // Après un refus, une nouvelle demande est une nouvelle ligne.
    attendreReussite(await demarrage.demanderAccordDemarrage(mission.id, contexteBruno));
    expect(await db.accordDemarrage.count({ where: { missionId: mission.id } })).toBe(2);
  });

  it("qui suit le candidat (ou est au-dessus) confirme lui-même, et la ligne naît accordée", async () => {
    const { diane, mission, contexteBruno } = await avecRtAilleurs();
    // Diane est au-dessus de Camille ; donnons-lui la mission pour qu'elle démarre.
    await db.mission.update({ where: { id: mission.id }, data: { proprietaireId: diane.id } });
    const contexteDiane = contexteDUn(diane);

    const sansConfirmation = attendreEchec(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteDiane));
    expect(sansConfirmation.message).toContain("votre confirmation");
    attendreReussite(
      await demarrage.demarrer(mission.id, { ...SAISIE, confirmerMalgreConflit: "on" }, PIECES, contexteDiane),
    );

    const accord = await db.accordDemarrage.findFirstOrThrow({ where: { missionId: mission.id } });
    expect(accord.statut).toBe("ACCORDE");
    expect(accord.demandeParId).toBe(diane.id);
    expect(accord.decideParId).toBe(diane.id);
    void contexteBruno;
  });

  it("la case de confirmation ne vaut rien pour qui n'est pas dans la ligne", async () => {
    const { mission, contexteBruno } = await avecRtAilleurs();
    attendreEchec(await demarrage.demarrer(mission.id, { ...SAISIE, confirmerMalgreConflit: "on" }, PIECES, contexteBruno));
    expect(await db.accordDemarrage.count()).toBe(0);
  });

  it("Ma journée : chez le porteur d'abord, chez son n+1 après deux jours ouvrés", async () => {
    const { camille, diane, mission, contexteBruno } = await avecRtAilleurs();
    const demande = attendreReussite(await demarrage.demanderAccordDemarrage(mission.id, contexteBruno));

    const tout_de_suite = new Date();
    expect((await demarrage.lireAccordsADonner(contexteDUn(camille), tout_de_suite)).map((d) => d.id)).toEqual([demande.id]);
    expect(await demarrage.lireAccordsADonner(contexteDUn(diane), tout_de_suite)).toEqual([]);

    const dansUneSemaine = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    expect((await demarrage.lireAccordsADonner(contexteDUn(diane), dansUneSemaine)).map((d) => d.id)).toEqual([demande.id]);

    // Depuis la fiche du candidat, toute la ligne décide à tout moment.
    expect((await demarrage.lireAccordsDuCandidat(mission.candidatId, contexteDUn(diane))).peutDecider).toBe(true);
    expect((await demarrage.lireAccordsDuCandidat(mission.candidatId, contexteBruno)).peutDecider).toBe(false);
  });

  it("un porteur désactivé cède au suivant actif", async () => {
    const { camille, diane, mission, contexteBruno } = await avecRtAilleurs();
    await db.utilisateur.update({ where: { id: camille.id }, data: { actif: false } });
    const demande = attendreReussite(await demarrage.demanderAccordDemarrage(mission.id, contexteBruno));
    expect((await demarrage.lireAccordsADonner(contexteDUn(diane))).map((d) => d.id)).toEqual([demande.id]);
  });
});

describe("le BM qui suit le candidat est prévenu", () => {
  it("« X démarre chez Y, passé par Z », calculé sur sept jours", async () => {
    const { camille, bruno, mission, contexteBruno } = await situation();
    const aujourdHui = new Date();
    const date = `${aujourdHui.getFullYear()}-${String(aujourdHui.getMonth() + 1).padStart(2, "0")}-${String(aujourdHui.getDate()).padStart(2, "0")}`;
    attendreReussite(await demarrage.demarrer(mission.id, { ...SAISIE, demarrageReelLe: date }, PIECES, contexteBruno));

    const avis = await demarrage.lireAvisDemarrage(contexteDUn(camille));
    expect(avis).toHaveLength(1);
    expect(avis[0].compte).toBe("Méridien Tech");
    expect(avis[0].passePar).toBe("Bruno Martin");
    // Bruno ne se prévient pas lui-même.
    expect(await demarrage.lireAvisDemarrage(contexteDUn(bruno))).toEqual([]);
  });
});

describe("le D+ « sec » passe par le même chemin", () => {
  it("demarrerMission vérifie aussi les conflits", async () => {
    const base = await situation();
    await db.candidat.update({ where: { id: base.candidat.id }, data: { etape: "RH_PLUS", rhPlusLe: new Date() } });
    await joindreDocument(base.candidat.id, "CONTRAT");
    await joindreDocument(base.candidat.id, "ORDRE_MISSION", base.mission.id);
    const autreBesoin = await db.besoin.create({
      data: { titre: "Autre", compteId: base.compte.id, proprietaireId: base.camille.id, statut: "RT", entite: "mistral" },
    });
    await db.positionnement.create({
      data: { besoinId: autreBesoin.id, candidatId: base.candidat.id, etape: "RT", rtLe: new Date(), proprietaireId: base.camille.id },
    });
    const refus = attendreEchec(await missions.demarrerMission(base.mission.id, { demarrageReelLe: "2026-12-01" }, base.contexteBruno));
    expect(refus.message).toContain("accord");
  });
});

describe("création d'un candidat avec son CV", () => {
  it("dépose le CV dans la même opération", async () => {
    const auteur = await creerUtilisateur("RECRUTEUR");
    const candidat = attendreReussite(
      await candidats.creerCandidat({ prenom: "Léa", nom: "Garnier" }, contexteDUn(auteur), fichierPdf("cv.pdf")),
    );
    const documents = await db.document.findMany({ where: { candidatId: candidat.id } });
    expect(documents.map((d) => d.type)).toEqual(["CV"]);
  });

  it("refuse un faux PDF avant d'écrire quoi que ce soit", async () => {
    const auteur = await creerUtilisateur("RECRUTEUR");
    const avant = await db.candidat.count();
    const faux = { nom: "cv.pdf", tailleOctets: 4, contenu: new TextEncoder().encode("MZ..") };
    const refus = attendreEchec(await candidats.creerCandidat({ prenom: "Léa", nom: "Faux" }, contexteDUn(auteur), faux));
    expect(refus.message).toContain("CV refusé");
    expect(await db.candidat.count()).toBe(avant);
  });

  it("un doublon concurrent ne laisse aucun fichier", async () => {
    const auteur = await creerUtilisateur("RECRUTEUR");
    attendreReussite(await candidats.creerCandidat({ prenom: "Léa", nom: "Double", email: "lea.double@exemple.test" }, contexteDUn(auteur)));
    const fichiersAvant = compterFichiers();
    attendreEchec(
      await candidats.creerCandidat(
        { prenom: "Léa", nom: "Double", email: "lea.double@exemple.test" },
        contexteDUn(auteur),
        fichierPdf("cv.pdf"),
      ),
    );
    expect(compterFichiers()).toBe(fichiersAvant);
  });
});

describe("débloquer le D+ en un clic (lot « Débloquer en un clic »)", () => {
  it("règle éteinte : les entretiens à mener s'ouvrent sur la fiche du candidat, et le retour suit le « go »", () =>
    enProduction(async () => {
    const { diane, candidat, mission, contexteBruno } = await situation({ avecGo: false });

    // Diane voit le candidat : le panneau lui offre la fiche, au bon endroit.
    const pourDiane = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteDUn(diane)));
    const entretiens = pourDiane.manquesHorsPanneau.find((manque) => manque.code === "DEMARRAGE_ENTRETIENS");
    expect(entretiens?.resolution?.mode).toBe("ALLER_A");
    const adresse = entretiens?.resolution?.mode === "ALLER_A" ? entretiens.resolution.adresse : "";
    expect(adresse.startsWith(`/candidats/${candidat.id}?`)).toBe(true);
    expect(adresse.endsWith("#processus")).toBe(true);

    // Bruno ne voit pas le candidat de Camille : pas de bouton, mais à qui demander.
    const pourBruno = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    const demande = pourBruno.manquesHorsPanneau.find((manque) => manque.code === "DEMARRAGE_ENTRETIENS");
    expect(demande?.resolution?.mode).toBe("DEMANDER");
    expect(demande?.resolution?.mode === "DEMANDER" && demande.resolution.aQui).toContain("Camille");

    // Le retour attend le « go » au DERNIER EC : un seul ne suffit pas.
    const leve = async () =>
      attendreReussite(await manqueLeve("DEMARRAGE_ENTRETIENS", candidat.id, contexteDUn(diane)));
    expect(await leve()).toBe(false);
    for (const niveau of [1, 2]) {
      await db.entretien.create({
        data: { candidatId: candidat.id, niveau, dateEntretien: new Date("2026-10-01T10:00:00"), compteRendu: "Bien", avis: "GO" },
      });
      expect(await leve()).toBe(niveau === 2);
    }
    }));

  it("les pièces et la Propal restent des champs du panneau : tout s'écrit en un geste", async () => {
    const { mission, contexteBruno } = await situation();
    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.manquesHorsPanneau).toEqual([]);

    // Lot S3 : seul le CONTRAT retient le D+ ; ordre de mission et Propal
    // sont des rappels, dits dans le panneau.
    expect(etat.aCompleterEnsuite.map((entree) => entree.code)).toContain("DEMARRAGE_ORDRE_DE_MISSION");
    const refus = attendreEchec(await demarrage.demarrer(mission.id, { demarrageReelLe: "2026-12-01" }, {}, contexteBruno));
    const codes = refus.manques?.map((manque) => manque.code) ?? [];
    // Une seule voix par manque : le contrat vient du RH+, une fois.
    expect(codes).toEqual(["DEMARRAGE_CONTRAT"]);
  });

  it("lot S3 : un candidat en veille ne retient plus le D+ — le D+ en fait un consultant", async () => {
    const { candidat, mission, contexteBruno } = await situation({ surchargeCandidat: { statut: "EN_VEILLE" } });

    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteBruno));
    expect(etat.manquesHorsPanneau.map((manque) => manque.code)).not.toContain("CANDIDAT_PAS_EN_PROCESS");
    expect(etat.aCompleterEnsuite.map((manque) => manque.code)).toContain("CANDIDAT_PAS_EN_PROCESS");

    attendreReussite(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).statut).toBe("CONSULTANT");
  });

  it("lot S3 : écarté par un « no go », le candidat reste un refus au D+", async () => {
    const { candidat, mission, contexteBruno } = await situation({ surchargeCandidat: { statut: "ECARTE" } });
    await db.entretien.create({
      data: { candidatId: candidat.id, niveau: 2, dateEntretien: new Date("2026-10-02T10:00:00"), compteRendu: "Non", avis: "NO_GO" },
    });
    const refus = attendreEchec(await demarrage.demarrer(mission.id, SAISIE, PIECES, contexteBruno));
    expect(refus.manques?.map((manque) => manque.code)).toContain("CANDIDAT_AVIS_NO_GO");
  });

  it("opposé au démarchage et hors process : rien ne se remet en process d'un clic", async () => {
    const { diane, candidat, mission } = await situation({ surchargeCandidat: { statut: "EN_VEILLE" } });
    await db.candidat.update({ where: { id: candidat.id }, data: { optOut: true, optOutLe: new Date() } });

    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexteDUn(diane)));
    const blocage = etat.manquesHorsPanneau.find((manque) => manque.code === "CANDIDAT_OPPOSE_DEMARCHAGE");
    expect(blocage?.nature).toBe("REFUS");
    expect(blocage?.resolution).toBeNull();
  });
});

