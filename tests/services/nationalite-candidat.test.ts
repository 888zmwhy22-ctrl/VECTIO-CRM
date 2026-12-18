/**
 * =============================================================================
 *  Nationalité sur la fiche candidat (décision de Louis du 18/12/2026)
 * =============================================================================
 *  Une colonne de texte libre, qui INVERSE l'ancienne règle 16 (« jamais de
 *  colonne nationalité ») — voulu. Elle se modifie sur place comme les autres
 *  champs (droit sur la fiche, journalisée, rien en « voir comme »), l'import
 *  la reconnaît et ne remplit qu'une case vide (règle 5), l'anonymisation la
 *  vide et l'export du droit d'accès la rend (règle 16).
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { CHAMPS_CANDIDATS, proposerCorrespondance } from "@/lib/import/champs-importables";
import { executerImportCandidats } from "@/lib/import/moteur-import-candidats";
import { modifierCandidat, modifierChampCandidat } from "@/lib/services/candidats";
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
} from "../outils";

async function importer(lignes: string[][]) {
  const lot = await db.importBatch.create({ data: { nomFichier: "suivi.xlsx", tailleOctets: 1, objet: "CANDIDAT" } });
  return executerImportCandidats({
    batchId: lot.id,
    entite: "mistral",
    lignes,
    correspondance: { 0: "prenom", 1: "nom", 2: "email", 3: "nationalite" },
    contexte: contexteDe(null, { origine: "IMPORT", ...contexteDuCode("COSMIC_FOUNDER") }),
    maintenant: new Date("2026-12-18T10:00:00Z"),
  });
}

describe("la nationalité d'un candidat", () => {
  it("se saisit et se modifie sur place, journalisée ; jamais en « voir comme »", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id, statut: "EN_PROCESS" });

    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "nationalite", valeur: "Française" }, contexteDUn(moi)));
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "nationalite", valeur: "Italienne" }, contexteDUn(moi)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).nationalite).toBe("Italienne");
    const lignes = await db.journalModification.findMany({ where: { objetId: candidat.id, champ: "nationalite" } });
    expect(lignes).toHaveLength(2);

    const voirComme: Contexte = {
      ...contexteDUn(moi),
      observateur: { utilisateurId: autre.id, prenom: "A", nom: "M", depuisLe: new Date() },
    };
    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "nationalite", valeur: "Belge" }, voirComme));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).nationalite).toBe("Italienne");

    // Le formulaire « Modifier », qui ne porte pas le champ, ne l'efface pas.
    attendreReussite(await modifierCandidat(candidat.id, { prenom: candidat.prenom, nom: candidat.nom }, contexteDUn(moi)));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).nationalite).toBe("Italienne");
  });

  it("l'import reconnaît la colonne « Nationalité », remplit une case vide et n'écrase pas une valeur", async () => {
    expect(proposerCorrespondance(["Nationalité"], CHAMPS_CANDIDATS)).toEqual({ 0: "nationalite" });

    const vide = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine", email: "lea@exemple.test" });
    const remplie = await creerCandidatEnBase({ prenom: "Marc", nom: "Petit", email: "marc@exemple.test" });
    await db.candidat.update({ where: { id: remplie.id }, data: { nationalite: "Française" } });

    await importer([
      ["Léa", "Fontaine", "lea@exemple.test", "Espagnole"],
      ["Marc", "Petit", "marc@exemple.test", "Allemande"],
      ["Nina", "Roux", "nina@exemple.test", "Portugaise"],
    ]);

    expect((await db.candidat.findUniqueOrThrow({ where: { id: vide.id } })).nationalite).toBe("Espagnole");
    expect((await db.candidat.findUniqueOrThrow({ where: { id: remplie.id } })).nationalite).toBe("Française");
    expect((await db.candidat.findFirstOrThrow({ where: { email: "nina@exemple.test" } })).nationalite).toBe("Portugaise");
  });

  it("l'anonymisation la vide, et l'export du droit d'accès la contient", async () => {
    const admin = await creerUtilisateur("COSMIC_FOUNDER");
    const candidat = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });
    await db.candidat.update({ where: { id: candidat.id }, data: { nationalite: "Française" } });

    const donnees = attendreReussite(await exporterDonneesPersonne({ genre: "CANDIDAT", id: candidat.id }, contexteDe(admin.id)));
    expect(donnees.sections.find((s) => s.cle === "fiche")!.lignes[0].Nationalité).toBe("Française");

    attendreReussite(await anonymiserCandidat(candidat.id, contexteDe(admin.id), new Date()));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).nationalite).toBeNull();
  });
});
