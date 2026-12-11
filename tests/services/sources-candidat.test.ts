/**
 * =============================================================================
 *  Recrutement : qui a sourcé, d'où vient le candidat (décision de Louis du
 *  09/12/2026)
 * =============================================================================
 *  Dans les deux sens, chaque fois :
 *    - « Sourcé par » est posé par qui crée la fiche (sourcing éclair, import,
 *      formulaire) ; seul un Founder le change ; il est distinct du porteur ;
 *    - la source est une source ACTIVE de la table ; « Job board » reste sur
 *      les fiches qui le portent, sans plus se choisir ;
 *    - la cooptation n'existe qu'avec la source « Cooptation » ;
 *    - la liste se règle par les Founders seuls, et tout se journalise ;
 *    - « Sourcés » compte par « Sourcé par », les autres étapes par le
 *      porteur ; « Par source » regroupe les mêmes faits par outil.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as candidats from "@/lib/services/candidats";
import * as sources from "@/lib/services/sources-candidat";
import * as sourcing from "@/lib/services/sourcing";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import * as originesEtSources from "@/lib/services/origines-et-sources";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import { executerImportCandidats } from "@/lib/import/moteur-import-candidats";
import { SOURCES_INITIALES, sourceDuLien } from "@/lib/referentiels";
import { codeDeSource } from "@/lib/services/sources-candidat";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
} from "../outils";

const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const DANS_LE_MOIS = new Date(2026, 10, 10, 10);

const IDENTITE = { prenom: "Inès", nom: "Garnier", email: "ines.garnier@exemple.test", telephone: "06 11 22 33 44" };

async function equipe() {
  const founder = await creerUtilisateur("FOUNDER", { prenom: "Fanny" });
  const bm = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Benoît" });
  const collegue = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Chloé" });
  return { founder, bm, collegue };
}

function sourcer(candidat: Record<string, unknown>, contexte: ReturnType<typeof contexteDUn>) {
  return sourcing.sourcerCandidat({ issue: "FICHE", candidat: { entite: "mistral", ...candidat } }, null, contexte, MAINTENANT);
}

describe("« Sourcé par » : posé par qui crée, changé par un Founder seul", () => {
  it("le sourcing éclair le pose sur qui source, distinct du porteur choisi", async () => {
    const { bm, collegue } = await equipe();
    const bilan = attendreReussite(
      await sourcer({ ...IDENTITE, source: "MALT", proprietaireId: collegue.id }, contexteDUn(bm)),
    )!;
    const fiche = await db.candidat.findUniqueOrThrow({ where: { id: bilan.candidatId } });
    expect(fiche.sourceParId).toBe(bm.id);
    expect(fiche.proprietaireId).toBe(collegue.id);
    expect(fiche.source).toBe("MALT");
  });

  it("un Business Manager ne se déclare pas « Sourcé par » un autre ; un Founder, si", async () => {
    const { founder, bm, collegue } = await equipe();
    const refus = attendreEchec(await sourcer({ ...IDENTITE, source: "LINKEDIN", sourceParId: collegue.id }, contexteDUn(bm)));
    expect(refus.message).toMatch(/Founder/);
    expect(await db.candidat.count()).toBe(0);

    const bilan = attendreReussite(
      await sourcer({ ...IDENTITE, source: "LINKEDIN", sourceParId: collegue.id }, contexteDUn(founder)),
    )!;
    expect((await db.candidat.findUniqueOrThrow({ where: { id: bilan.candidatId } })).sourceParId).toBe(collegue.id);
  });

  it("la modification garde « Sourcé par » quand le formulaire ne l'envoie pas, et le refuse à un BM", async () => {
    const { founder, bm, collegue } = await equipe();
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id, sourceParId: bm.id, source: "LINKEDIN" });
    const base = { prenom: candidat.prenom, nom: candidat.nom, source: "LINKEDIN", proprietaireId: bm.id };

    attendreReussite(await candidats.modifierCandidat(candidat.id, base, contexteDUn(bm)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).sourceParId).toBe(bm.id);

    attendreEchec(await candidats.modifierCandidat(candidat.id, { ...base, sourceParId: collegue.id }, contexteDUn(bm)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).sourceParId).toBe(bm.id);

    attendreReussite(await candidats.modifierCandidat(candidat.id, { ...base, sourceParId: collegue.id }, contexteDUn(founder)));
    const apres = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(apres.sourceParId).toBe(collegue.id);
    // Le porteur ne bouge pas.
    expect(apres.proprietaireId).toBe(bm.id);
    const ligne = await db.journalModification.findFirst({ where: { objetId: candidat.id, champ: "sourceParId" } });
    expect(ligne).toMatchObject({ ancienneValeur: bm.id, nouvelleValeur: collegue.id });
  });

  it("l'import pose « Sourcé par » sur qui importe, et lit l'outil (Malt, Welcome to the Jungle)", async () => {
    const { founder, bm } = await equipe();
    const lot = await db.importBatch.create({ data: { nomFichier: "suivi.xlsx", tailleOctets: 1, objet: "CANDIDAT" } });
    attendreReussite({
      succes: true,
      donnees: await executerImportCandidats({
        batchId: lot.id,
        entite: "mistral",
        lignes: [
          ["Paul", "Durand", "paul.durand@exemple.test", "Malt", bm.email],
          ["Lina", "Roux", "lina.roux@exemple.test", "Welcome to the jungle", bm.email],
        ],
        correspondance: { 0: "prenom", 1: "nom", 2: "email", 3: "source", 4: "proprietaire" },
        contexte: contexteDe(founder.id, { origine: "IMPORT", ...contexteDuCode("FOUNDER") }),
        maintenant: MAINTENANT,
      }),
    });
    const fiches = await db.candidat.findMany({ orderBy: { nom: "asc" }, select: { source: true, sourceParId: true, proprietaireId: true } });
    expect(fiches).toEqual([
      { source: "MALT", sourceParId: founder.id, proprietaireId: bm.id },
      { source: "WTTJ", sourceParId: founder.id, proprietaireId: bm.id },
    ]);
  });
});

describe("la source : une source active, « Job board » gardé sans se choisir", () => {
  it("une source archivée ou technique ne se choisit pas ; une inconnue non plus", async () => {
    const { bm } = await equipe();
    for (const source of ["JOBBOARD", "IMPORT_EXCEL", "INCONNUE"]) {
      const refus = attendreEchec(await sourcer({ ...IDENTITE, source }, contexteDUn(bm)));
      expect(refus.erreurs?.source, source).toBeDefined();
    }
    expect(await db.candidat.count()).toBe(0);
  });

  it("une fiche « Job board » se modifie sans être reclassée, et se reclasse à la main", async () => {
    const { bm } = await equipe();
    const candidat = await creerCandidatEnBase({ proprietaireId: bm.id, source: "JOBBOARD" });
    const base = { prenom: candidat.prenom, nom: candidat.nom, proprietaireId: bm.id };
    attendreReussite(await candidats.modifierCandidat(candidat.id, { ...base, source: "JOBBOARD", titre: "Dev" }, contexteDUn(bm)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).source).toBe("JOBBOARD");
    attendreReussite(await candidats.modifierCandidat(candidat.id, { ...base, source: "INDEED" }, contexteDUn(bm)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).source).toBe("INDEED");
    // Et l'on n'y revient pas : « Job board » est archivé.
    attendreEchec(await candidats.modifierCandidat(candidat.id, { ...base, source: "JOBBOARD" }, contexteDUn(bm)));
  });

  it("un lien LinkedIn ou Malt dit la source ; un autre lien, rien", () => {
    expect(sourceDuLien("https://www.linkedin.com/in/ines-garnier")).toBe("LINKEDIN");
    expect(sourceDuLien("https://www.malt.fr/profile/inesgarnier")).toBe("MALT");
    expect(sourceDuLien("https://exemple.test/malt.fr")).toBeNull();
    expect(sourceDuLien("Inès Garnier")).toBeNull();
  });

  it("la liste de départ est celle que Louis a donnée, « Job board » archivé", async () => {
    const actives = (await sources.lireSourcesCandidat()).filter((source) => !source.archivee).map((source) => source.libelle);
    expect(actives).toEqual([
      "LinkedIn",
      "Malt",
      "Collective",
      "HelloWork",
      "APEC",
      "Indeed",
      "Welcome to the Jungle",
      "Free-Work",
      "Candidature spontanée",
      "Cooptation",
      "Réseau personnel",
      "Salon / école",
      "Vivier interne",
      "Autre",
    ]);
    expect(SOURCES_INITIALES.find((source) => source.code === "JOBBOARD")?.archivee).toBe(true);
  });
});

describe("la cooptation : un collègue, un consultant ou un nom, avec la source « Cooptation » seulement", () => {
  it("garde le coopteur avec « Cooptation », le vide pour toute autre source", async () => {
    const { bm, collegue } = await equipe();
    const bilan = attendreReussite(
      await sourcer({ ...IDENTITE, source: "COOPTATION", coopteParUtilisateurId: collegue.id }, contexteDUn(bm)),
    )!;
    expect((await db.candidat.findUniqueOrThrow({ where: { id: bilan.candidatId } })).coopteParUtilisateurId).toBe(collegue.id);

    const autre = attendreReussite(
      await sourcer(
        { prenom: "Marc", nom: "Petit", email: "marc.petit@exemple.test", source: "LINKEDIN", coopteParNom: "Jean Dupont" },
        contexteDUn(bm),
      ),
    )!;
    expect((await db.candidat.findUniqueOrThrow({ where: { id: autre.candidatId } })).coopteParNom).toBeNull();
  });

  it("refuse deux coopteurs à la fois, et un « consultant » qui n'en est pas un", async () => {
    const { bm, collegue } = await equipe();
    attendreEchec(
      await sourcer({ ...IDENTITE, source: "COOPTATION", coopteParUtilisateurId: collegue.id, coopteParNom: "Jean" }, contexteDUn(bm)),
    );
    const pasConsultant = await creerCandidatEnBase({ statut: "EN_PROCESS" });
    attendreEchec(await sourcer({ ...IDENTITE, source: "COOPTATION", coopteParCandidatId: pasConsultant.id }, contexteDUn(bm)));
    const consultant = await creerCandidatEnBase({ statut: "CONSULTANT" });
    attendreReussite(await sourcer({ ...IDENTITE, source: "COOPTATION", coopteParCandidatId: consultant.id }, contexteDUn(bm)));
  });

  it("le nom libre d'un coopteur part à l'anonymisation", async () => {
    const { bm } = await equipe();
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const bilan = attendreReussite(await sourcer({ ...IDENTITE, source: "COOPTATION", coopteParNom: "Jean Dupont" }, contexteDUn(bm)))!;
    attendreReussite(await anonymiserCandidat(bilan.candidatId, contexteDUn(cosmic), MAINTENANT));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: bilan.candidatId } })).coopteParNom).toBeNull();
  });
});

describe("Administration › Sources des candidats : les Founders seuls, tout au journal", () => {
  it("un Business Manager ne touche à rien", async () => {
    const { bm } = await equipe();
    attendreEchec(await sources.ajouterSourceCandidat({ libelle: "Talent.io" }, contexteDUn(bm)));
    attendreEchec(await sources.modifierSourceCandidat({ code: "MALT", libelle: "Malt.fr" }, contexteDUn(bm)));
    attendreEchec(await sources.archiverSourceCandidat({ code: "MALT", archiver: true }, contexteDUn(bm)));
    expect((await sources.lireAdministrationSources(contexteDUn(bm))).succes).toBe(false);
    expect(await db.sourceCandidat.count()).toBe(SOURCES_INITIALES.length);
  });

  it("un Founder ajoute, renomme, archive — le code ne change pas, la fiche garde sa source", async () => {
    const { founder, bm } = await equipe();
    const { code } = attendreReussite(await sources.ajouterSourceCandidat({ libelle: "Talent.io" }, contexteDUn(founder)))!;
    expect(code).toBe("TALENT_IO");
    attendreEchec(await sources.ajouterSourceCandidat({ libelle: "talent.IO" }, contexteDUn(founder)));

    // La nouvelle source se choisit tout de suite.
    const bilan = attendreReussite(await sourcer({ ...IDENTITE, source: code }, contexteDUn(bm)))!;

    attendreReussite(await sources.modifierSourceCandidat({ code, libelle: "Talent.io (ex-Hired)" }, contexteDUn(founder)));
    attendreReussite(await sources.archiverSourceCandidat({ code, archiver: true }, contexteDUn(founder)));
    const fiche = await db.candidat.findUniqueOrThrow({ where: { id: bilan.candidatId } });
    expect(fiche.source).toBe(code);
    // Archivée : plus proposée, plus choisie.
    attendreEchec(
      await sourcer({ prenom: "Zoé", nom: "Blanc", email: "zoe.blanc@exemple.test", source: code }, contexteDUn(bm)),
    );
    const journal = await db.journalModification.findMany({ where: { objet: "SOURCE_CANDIDAT", objetId: code } });
    expect(journal.map((ligne) => ligne.champ)).toEqual(expect.arrayContaining(["libelle", "archiveLe"]));
  });

  it("un code se tire du libellé, sans collision", () => {
    expect(codeDeSource("Free-Work", new Set())).toBe("FREE_WORK");
    expect(codeDeSource("Free Work", new Set(["FREE_WORK"]))).toBe("FREE_WORK_2");
    expect(codeDeSource("École 42", new Set())).toBe("ECOLE_42");
  });
});

describe("tableau de bord : « Sourcés » par « Sourcé par », le reste par le porteur, et « Par source »", () => {
  async function candidatAvecRt(sourcePar: string, porteur: string, source: string) {
    const compte = await creerCompte(`Client ${Math.random()}`);
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur, entite: "mistral" });
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur, sourceParId: sourcePar, source });
    await db.candidat.update({ where: { id: candidat.id }, data: { creeLe: DANS_LE_MOIS } });
    await db.positionnement.create({
      data: { besoinId: besoin.id, candidatId: candidat.id, proprietaireId: porteur, etape: "RT", creeLe: DANS_LE_MOIS, rtLe: DANS_LE_MOIS },
    });
  }

  const lire = async (personne: { id: string; code: string }, equipe?: string) =>
    attendreReussite(
      await tableauDeBord.lireTableauDeBord({ periodicite: "MOIS", ...(equipe ? { equipe } : {}) }, contexteDUn(personne), MAINTENANT),
    )!;
  const compte = (tableau: Awaited<ReturnType<typeof lire>>, indicateur: string) =>
    tableau.recrutement.find((jauge) => jauge.indicateur === indicateur)?.realise;

  it("sourcé par Benoît, suivi par Chloé : Benoît compte le sourcé, Chloé le RT", async () => {
    const { founder, bm, collegue } = await equipe();
    await candidatAvecRt(bm.id, collegue.id, "MALT");

    expect([compte(await lire(bm), "SOURCE"), compte(await lire(bm), "RT")]).toEqual([1, 0]);
    expect([compte(await lire(collegue), "SOURCE"), compte(await lire(collegue), "RT")]).toEqual([0, 1]);

    // « Mon équipe » du Founder : chaque ligne a ses chiffres.
    const tableau = await lire(founder);
    const ligne = (id: string) => tableau.equipeTableau?.lignes.find((l) => l.id === id);
    expect(ligne(bm.id)?.recrutement.SOURCE.realise).toBe(1);
    expect(ligne(bm.id)?.recrutement.RT.realise).toBe(0);
    expect(ligne(collegue.id)?.recrutement.RT.realise).toBe(1);
    // Sans objectif : le chiffre seul.
    expect(ligne(bm.id)?.recrutement.SOURCE.cible).toBeNull();
  });

  it("« Par source » vit sur Indicateurs qualité : une ligne par outil actif, sourcés et RT du mois", async () => {
    const { founder, bm, collegue } = await equipe();
    await candidatAvecRt(bm.id, bm.id, "MALT");
    await candidatAvecRt(bm.id, collegue.id, "MALT");
    await candidatAvecRt(collegue.id, collegue.id, "LINKEDIN");
    await candidatAvecRt(collegue.id, collegue.id, "JOBBOARD");

    const lu = attendreReussite(await originesEtSources.lireOriginesEtSources({ societe: "groupe", mois: "2026-11" }, contexteDUn(founder), MAINTENANT))!;
    const ligne = (code: string) => lu.parSource.find((l) => l.code === code)?.compte;
    expect(ligne("MALT")).toMatchObject({ SOURCE: 2, RT: 2, R_PLUS: 0, RH_PLUS: 0 });
    expect(ligne("LINKEDIN")).toMatchObject({ SOURCE: 1, RT: 1 });
    // Une ancienne source qui a des faits apparaît ; une active sans fait aussi, à zéro.
    expect(ligne("JOBBOARD")).toMatchObject({ SOURCE: 1, RT: 1 });
    expect(ligne("APEC")).toMatchObject({ SOURCE: 0, RT: 0 });
    expect(lu.parSource[0].code).toBe("LINKEDIN");

    // Un autre mois ne compte rien.
    const octobre = attendreReussite(await originesEtSources.lireOriginesEtSources({ societe: "groupe", mois: "2026-10" }, contexteDUn(founder), MAINTENANT))!;
    expect(octobre.parSource.find((l) => l.code === "MALT")?.compte.SOURCE).toBe(0);

    // Le tableau de bord ne le porte plus ; un Business Manager ne le lit pas.
    expect("parSource" in (await lire(founder))).toBe(false);
    attendreEchec(await originesEtSources.lireOriginesEtSources({ societe: "groupe", mois: "2026-11" }, contexteDUn(bm), MAINTENANT));
  });
});
