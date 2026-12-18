/**
 * =============================================================================
 *  Recherche insensible aux accents (18/12/2026, décision de Louis)
 * =============================================================================
 *  « Neomi » trouve « Néomi », et l'inverse. PostgreSQL tient des colonnes
 *  GÉNÉRÉES sans accents (`…SansAccents`) ; la saisie passe par `sansAccents`.
 *  Les deux tables de correspondance — celle de la migration et celle du code
 *  — sont CONFRONTÉES ici, lettre par lettre : si l'une change sans l'autre,
 *  une recherche cesse de trouver en silence.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT } from "@/lib/filtres-prospection";
import { listerComptes } from "@/lib/services/comptes";
import { listerContacts } from "@/lib/services/contacts";
import * as prospection from "@/lib/services/prospection";
import { ACCENTS_RETIRES, sansAccents } from "@/lib/utils";
import { contexteDUn, creerCompte, creerContact, creerUtilisateur, unique } from "../outils";

const ids = (lignes: { id: string }[]) => lignes.map((l) => l.id);

describe("la table du code et celle de la base disent la même chose", () => {
  it("chaque lettre accentuée, minuscule et majuscule, œ et æ compris", async () => {
    const echantillons = [ACCENTS_RETIRES, ACCENTS_RETIRES.toUpperCase(), "Œuvre Ærodrome", "Société GÉNÉRALE", "Zoë Çağlar"];
    for (const nom of echantillons) {
      const compte = await creerCompte(nom);
      const lu = await db.compte.findUniqueOrThrow({ where: { id: compte.id }, select: { nomSansAccents: true } });
      expect(lu.nomSansAccents, nom).toBe(sansAccents(nom));
    }
  });
});

describe("« Neomi » trouve « Néomi »", () => {
  it("dans Comptes & contacts : un contact par son prénom, un compte par son nom, dans les deux sens", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const marque = unique();
    const compte = await creerCompte(`Société Générale ${marque}`);
    const neomi = await creerContact({ prenom: "Néomi", nom: `Hélène${marque}`, compteId: compte.id, proprietaireId: moi.id });
    const sansAccent = await creerContact({ prenom: "Neomi", nom: `Helene${marque}`, proprietaireId: moi.id });
    const ctx = contexteDUn(moi);

    for (const saisie of [`Neomi Helene${marque}`, `NÉOMI hélène${marque}`, `neomi ${marque}`]) {
      const { lignes } = await listerContacts({ recherche: saisie, societe: "toutes" }, ctx);
      expect(ids(lignes), saisie).toEqual(expect.arrayContaining([neomi.id, sansAccent.id]));
    }
    // Par le nom de l'entreprise, sans accent.
    expect(ids((await listerContacts({ recherche: `societe generale ${marque}`, societe: "toutes" }, ctx)).lignes)).toContain(neomi.id);
    expect(ids((await listerComptes({ recherche: `Societe Generale ${marque}` }, ctx)).lignes)).toContain(compte.id);
    // Un mot absent écarte toujours : c'est un ET.
    expect(ids((await listerContacts({ recherche: `Neomi Zzz${marque}`, societe: "toutes" }, ctx)).lignes)).not.toContain(neomi.id);
  });

  it("dans le Mode appel aussi", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const marque = unique();
    const compte = await creerCompte(`Énergie ${marque}`);
    const neomi = await creerContact({ prenom: "Néomi", nom: `Rivière${marque}`, compteId: compte.id, proprietaireId: moi.id, telephone: "01 23 45 67 89" });
    const selection = await prospection.selectionnerProspects({ ...FILTRES_PAR_DEFAUT, recherche: `Riviere${marque}` }, contexteDUn(moi));
    expect(selection.ordre).toContain(neomi.id);
    const parCompte = await prospection.selectionnerProspects({ ...FILTRES_PAR_DEFAUT, recherche: `ENERGIE ${marque}` }, contexteDUn(moi));
    expect(parCompte.ordre).toContain(neomi.id);
  });
});
