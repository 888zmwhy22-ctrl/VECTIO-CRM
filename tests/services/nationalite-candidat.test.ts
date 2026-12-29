/**
 * =============================================================================
 *  Nationalité sur la fiche candidat — en CHOIX depuis le 29/12/2026
 * =============================================================================
 *  Décision de Louis : Française · UE (hors France) · Hors UE, et « À
 *  préciser » pour les anciennes saisies libres qu'aucune règle ne range.
 *  (b) un choix fermé : rien d'autre ne s'enregistre, « À préciser » ne se
 *      pose pas ;
 *  (c) l'autorisation de travail et le titre de séjour RESTENT, inchangés,
 *      jamais déduits de la nationalité — et le verrou du RH+ / D+ tient ;
 *  (d) la reprise des textes libres ne perd rien : le texte reste, chaque
 *      fiche reprise a sa ligne au journal, et la migration range comme le
 *      code (`src/lib/nationalite.ts`).
 * =============================================================================
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { CHAMPS_CANDIDATS, proposerCorrespondance } from "@/lib/import/champs-importables";
import { executerImportCandidats } from "@/lib/import/moteur-import-candidats";
import {
  MOTIF_FRANCAISE,
  MOTIF_HORS_UE,
  MOTIF_HORS_UE_EXPLICITE,
  MOTIF_UE,
  categorieDeNationalite,
} from "@/lib/nationalite";
import { NATIONALITES, nationalitesSaisissables } from "@/lib/referentiels";
import { modifierCandidat, modifierChampCandidat } from "@/lib/services/candidats";
import * as recrutement from "@/lib/services/recrutement";
import { anonymiserCandidat } from "@/lib/services/rgpd-candidats";
import { exporterDonneesPersonne } from "@/lib/services/export-personne";
import type { Contexte } from "@/lib/services/contexte";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  contexteDUn,
  creerCandidatEnBase,
  creerUtilisateur,
  unique,
} from "../outils";

const REPRISE = "prisma/migrations/20261231500100_reprise_nationalite/migration.sql";

async function importer(lignes: string[][]) {
  const lot = await db.importBatch.create({ data: { nomFichier: "suivi.xlsx", tailleOctets: 1, objet: "CANDIDAT" } });
  return executerImportCandidats({
    batchId: lot.id,
    entite: "mistral",
    lignes,
    correspondance: { 0: "prenom", 1: "nom", 2: "email", 3: "nationalite" },
    contexte: contexteDe(null, { origine: "IMPORT", ...contexteDuCode("COSMIC_FOUNDER") }),
    maintenant: new Date("2026-12-29T10:00:00Z"),
  });
}

describe("(b) la nationalité est un choix fermé", () => {
  it("propose Française, UE, Hors UE — « À préciser » seulement à qui la porte déjà", () => {
    expect(nationalitesSaisissables(null).map((entree) => entree.valeur)).toEqual(["FRANCAISE", "UE", "HORS_UE"]);
    expect(nationalitesSaisissables("A_PRECISER").map((entree) => entree.valeur)).toEqual([
      "FRANCAISE",
      "UE",
      "HORS_UE",
      "A_PRECISER",
    ]);
    expect(NATIONALITES.map((entree) => entree.libelle)).toEqual(["Française", "UE (hors France)", "Hors UE", "À préciser"]);
  });

  it("se choisit sur place, journalisée ; refuse un texte libre, « À préciser » et le « voir comme »", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id, statut: "EN_PROCESS" });

    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "nationaliteCategorie", valeur: "FRANCAISE" }, contexteDUn(moi)));
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "nationaliteCategorie", valeur: "HORS_UE" }, contexteDUn(moi)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).nationaliteCategorie).toBe("HORS_UE");
    expect(await db.journalModification.count({ where: { objetId: candidat.id, champ: "nationaliteCategorie" } })).toBe(2);

    // Un texte libre n'est plus une nationalité : refusé, rien n'est écrit.
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "nationaliteCategorie", valeur: "Italienne" }, contexteDUn(moi)));
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "nationalite", valeur: "Italienne" }, contexteDUn(moi)));
    // « À préciser » ne se pose pas.
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "nationaliteCategorie", valeur: "A_PRECISER" }, contexteDUn(moi)));
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.nationaliteCategorie).toBe("HORS_UE");
    expect(relu.nationalite).toBeNull();

    const voirComme: Contexte = {
      ...contexteDUn(moi),
      observateur: { utilisateurId: autre.id, prenom: "A", nom: "M", depuisLe: new Date() },
    };
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "nationaliteCategorie", valeur: "UE" }, voirComme));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).nationaliteCategorie).toBe("HORS_UE");

    // Le formulaire « Modifier » qui ne porte pas le champ ne l'efface pas.
    attendreReussite(await modifierCandidat(candidat.id, { prenom: candidat.prenom, nom: candidat.nom }, contexteDUn(moi)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).nationaliteCategorie).toBe("HORS_UE");
  });

  it("une fiche « À préciser » la garde tant qu'on ne choisit pas", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id });
    await db.candidat.update({ where: { id: candidat.id }, data: { nationaliteCategorie: "A_PRECISER", nationalite: "Apatride" } });
    attendreReussite(await modifierCandidat(candidat.id, { prenom: candidat.prenom, nom: candidat.nom, proprietaireId: moi.id, nationaliteCategorie: "A_PRECISER" }, contexteDUn(moi)));
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "nationaliteCategorie", valeur: "HORS_UE" }, contexteDUn(moi)));
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.nationaliteCategorie).toBe("HORS_UE");
    // Le texte d'origine ne bouge pas.
    expect(relu.nationalite).toBe("Apatride");
  });

  it("l'import range la colonne « Nationalité », garde le texte, ne remplace pas un choix", async () => {
    expect(proposerCorrespondance(["Nationalité"], CHAMPS_CANDIDATS)).toEqual({ 0: "nationalite" });
    const m = unique();
    const vide = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine", email: `lea${m}@exemple.test` });
    const choisie = await creerCandidatEnBase({ prenom: "Marc", nom: "Petit", email: `marc${m}@exemple.test` });
    await db.candidat.update({ where: { id: choisie.id }, data: { nationaliteCategorie: "FRANCAISE" } });

    await importer([
      ["Léa", "Fontaine", `lea${m}@exemple.test`, "Espagnole"],
      ["Marc", "Petit", `marc${m}@exemple.test`, "Marocaine"],
      ["Nina", "Roux", `nina${m}@exemple.test`, "Apatride"],
    ]);

    const lea = await db.candidat.findUniqueOrThrow({ where: { id: vide.id } });
    expect([lea.nationaliteCategorie, lea.nationalite]).toEqual(["UE", "Espagnole"]);
    expect((await db.candidat.findUniqueOrThrow({ where: { id: choisie.id } })).nationaliteCategorie).toBe("FRANCAISE");
    const nina = await db.candidat.findFirstOrThrow({ where: { email: `nina${m}@exemple.test` } });
    expect([nina.nationaliteCategorie, nina.nationalite]).toEqual(["A_PRECISER", "Apatride"]);
  });
});

describe("(c) l'autorisation de travail reste un champ à part", () => {
  it("les colonnes existent toujours", () => {
    expect(Object.values(Prisma.CandidatScalarFieldEnum)).toEqual(
      expect.arrayContaining(["autorisationTravail", "titreSejourJusquau", "nationalite", "nationaliteCategorie"]),
    );
  });

  it("choisir une nationalité ne touche ni l'autorisation ni le titre de séjour", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id });
    await db.candidat.update({ where: { id: candidat.id }, data: { autorisationTravail: null, titreSejourJusquau: null } });
    for (const valeur of ["FRANCAISE", "UE", "HORS_UE"]) {
      attendreReussite(await modifierChampCandidat(candidat.id, { champ: "nationaliteCategorie", valeur }, contexteDUn(moi)));
      const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
      expect([relu.autorisationTravail, relu.titreSejourJusquau]).toEqual([null, null]);
    }
  });

  it.each(["FRANCAISE", "UE", "HORS_UE"])(
    "Nationalité %s : sans autorisation renseignée, le RH+ (donc le D+) reste bloqué ; avec, il passe",
    async (nationaliteCategorie) => {
      const candidat = await creerCandidatEnBase({ etape: "SOURCING" });
      const bloqueAuRhPlus = async () => {
        const annonce = attendreReussite(await recrutement.verifierPassage(candidat.id, contexteDe(null)));
        const rhPlus = annonce.sauts.find((saut) => saut.etape === "RH_PLUS");
        return (rhPlus?.manques ?? []).some((manque) => manque.code === "CANDIDAT_AUTORISATION_TRAVAIL" && !manque.rappel);
      };
      await db.candidat.update({ where: { id: candidat.id }, data: { nationaliteCategorie, autorisationTravail: null } });
      expect(await bloqueAuRhPlus()).toBe(true);
      await db.candidat.update({ where: { id: candidat.id }, data: { autorisationTravail: "UE" } });
      expect(await bloqueAuRhPlus()).toBe(false);
    },
  );
});

describe("(d) la reprise des textes libres ne perd rien", () => {
  it.each([
    ["Française", "FRANCAISE"],
    ["française / marocaine", "FRANCAISE"],
    ["Belge", "UE"],
    ["Néerlandaise", "UE"],
    ["Pays-Bas", "UE"],
    ["Marocaine", "HORS_UE"],
    ["Islandaise", "HORS_UE"],
    ["Hors UE", "HORS_UE"],
    ["non européenne", "HORS_UE"],
    ["Marocaine et Espagnole", "UE"],
    ["Apatride", "A_PRECISER"],
    ["  ", null],
  ])("« %s » se range %s", (texte, attendu) => {
    expect(categorieDeNationalite(texte)).toBe(attendu);
  });

  it("la migration contient les motifs du code, mot pour mot", () => {
    const sql = readFileSync(REPRISE, "utf8");
    for (const motif of [MOTIF_FRANCAISE, MOTIF_HORS_UE_EXPLICITE, MOTIF_UE, MOTIF_HORS_UE]) {
      expect(sql).toContain(`'${motif}'`);
    }
  });

  it("rejouée sur des fiches d'essai, elle range comme le code, garde le texte et journalise chaque fiche", async () => {
    const textes = ["Française", "Belge", "Marocaine", "Apatride", "Néerlandaise", "Hors UE", "Allemande / Turque"];
    const fiches = [];
    for (const nationalite of textes) {
      const fiche = await creerCandidatEnBase({});
      await db.candidat.update({ where: { id: fiche.id }, data: { nationalite, nationaliteCategorie: null } });
      fiches.push(fiche);
    }
    const sansTexte = await creerCandidatEnBase({});
    const dejaRange = await creerCandidatEnBase({});
    await db.candidat.update({ where: { id: dejaRange.id }, data: { nationalite: "Marocaine", nationaliteCategorie: "FRANCAISE" } });

    const sql = readFileSync(REPRISE, "utf8")
      .split("\n")
      .filter((ligne) => !ligne.trim().startsWith("--"))
      .join("\n");
    await db.$executeRawUnsafe(sql);

    for (const [rang, fiche] of fiches.entries()) {
      const relu = await db.candidat.findUniqueOrThrow({ where: { id: fiche.id } });
      // Rien n'est perdu : le texte d'origine reste.
      expect(relu.nationalite).toBe(textes[rang]);
      expect(relu.nationaliteCategorie).toBe(categorieDeNationalite(textes[rang]));
      const traces = await db.journalModification.findMany({ where: { objetId: fiche.id, champ: "nationaliteCategorie" } });
      expect(traces.map((trace) => [trace.origine, trace.nouvelleValeur])).toEqual([["MIGRATION", relu.nationaliteCategorie]]);
    }
    // Une fiche sans texte reste vide ; une fiche déjà rangée n'est pas touchée.
    expect((await db.candidat.findUniqueOrThrow({ where: { id: sansTexte.id } })).nationaliteCategorie).toBeNull();
    expect((await db.candidat.findUniqueOrThrow({ where: { id: dejaRange.id } })).nationaliteCategorie).toBe("FRANCAISE");
    expect(await db.journalModification.count({ where: { objetId: dejaRange.id, champ: "nationaliteCategorie" } })).toBe(0);
  });

  it("l'anonymisation vide le choix ET le texte ; l'export du droit d'accès rend les deux", async () => {
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const candidat = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });
    await db.candidat.update({ where: { id: candidat.id }, data: { nationalite: "Belge", nationaliteCategorie: "UE" } });

    const donnees = attendreReussite(await exporterDonneesPersonne({ genre: "CANDIDAT", id: candidat.id }, contexteDe(admin.id)));
    const ligne = donnees.sections.find((s) => s.cle === "fiche")!.lignes[0];
    expect([ligne.Nationalité, ligne["Nationalité (texte d'origine)"]]).toEqual(["UE (hors France)", "Belge"]);

    attendreReussite(await anonymiserCandidat(candidat.id, contexteDe(admin.id), new Date()));
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect([relu.nationalite, relu.nationaliteCategorie]).toEqual([null, null]);
  });
});
