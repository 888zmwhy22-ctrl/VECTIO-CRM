/**
 * =============================================================================
 *  « À faire » de l'administration (08/12/2026)
 * =============================================================================
 *  Une ligne apparaît quand quelque chose attend, disparaît quand c'est réglé
 *  (règle 20 : rien n'est stocké), et n'est calculée que pour une tuile
 *  visible, avec les droits du service qui fait foi.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { lireAFaireAdministration } from "@/lib/services/a-faire-administration";
import { contexteDe, contexteDuCode, creerUtilisateur } from "../outils";

const fondateur = async () => contexteDe((await creerUtilisateur("COSMIC_FOUNDER")).id);

describe("« À faire » de l'administration", () => {
  it("un signalement non traité fait une ligne, qui disparaît une fois traité", async () => {
    const contexte = await fondateur();
    await db.signalement.updateMany({ where: { traiteLe: null }, data: { traiteLe: new Date() } });
    const tuiles = new Set(["signalements"]);
    expect(await lireAFaireAdministration(contexte, tuiles)).toEqual([]);

    const signalement = await db.signalement.create({ data: { message: "La page plante", chemin: "/comptes" } });
    const avec = await lireAFaireAdministration(contexte, tuiles);
    expect(avec).toEqual([expect.objectContaining({ cle: "signalements", libelle: "1 problème signalé à traiter", href: "/administration/signalements" })]);

    await db.signalement.update({ where: { id: signalement.id }, data: { traiteLe: new Date() } });
    expect(await lireAFaireAdministration(contexte, tuiles)).toEqual([]);
  });

  it("rien n'est calculé pour une tuile que l'on ne voit pas", async () => {
    const contexte = await fondateur();
    await db.signalement.create({ data: { message: "Encore", chemin: "/besoins" } });
    expect(await lireAFaireAdministration(contexte, new Set())).toEqual([]);
    await db.signalement.updateMany({ where: { traiteLe: null }, data: { traiteLe: new Date() } });
  });

  it("le droit reste celui du service : un Business Manager ne lit rien, même en nommant les tuiles", async () => {
    const manager = await creerUtilisateur("MANAGER");
    await db.signalement.create({ data: { message: "Toujours", chemin: "/missions" } });
    const contexte = contexteDe(manager.id, contexteDuCode("MANAGER"));
    expect(await lireAFaireAdministration(contexte, new Set(["signalements", "rgpd", "acces", "validation-variable"]))).toEqual([]);
    await db.signalement.updateMany({ where: { traiteLe: null }, data: { traiteLe: new Date() } });
  });

  it("des coordonnées légales incomplètes nomment la société, et se taisent une fois complètes", async () => {
    const contexte = await fondateur();
    const tuiles = new Set(["organigramme"]);
    const societes = await db.societe.findMany({ where: { couvreLeGroupe: false } });
    const avant = await Promise.all(societes.map((societe) => db.societe.findUniqueOrThrow({ where: { code: societe.code } })));
    try {
      await db.societe.updateMany({
        where: { couvreLeGroupe: false },
        data: { raisonSociale: "Société de test", adresseSiege: "1 rue de Paris", siren: "123456789", representantNom: "Louis" },
      });
      expect(await lireAFaireAdministration(contexte, tuiles)).toEqual([]);

      const [premiere] = societes;
      await db.societe.update({ where: { code: premiere.code }, data: { siren: null } });
      const lignes = await lireAFaireAdministration(contexte, tuiles);
      expect(lignes).toHaveLength(1);
      expect(lignes[0]).toMatchObject({ cle: "organigramme", href: "/administration/organigramme" });
      expect(lignes[0].detail).toContain(premiere.nom);
    } finally {
      for (const societe of avant) {
        await db.societe.update({
          where: { code: societe.code },
          data: {
            raisonSociale: societe.raisonSociale,
            adresseSiege: societe.adresseSiege,
            siren: societe.siren,
            representantNom: societe.representantNom,
          },
        });
      }
    }
  });
});
