/**
 * Retours de Sophie, partie A (19/12/2026) : « + Nouveau compte » depuis le
 * formulaire d'un besoin. Le nom seul crée le compte ; un nom de même clé
 * propose l'existant au lieu d'en ouvrir un second ; un nom voisin demande
 * « filiale ou entité distincte », comme à la création ordinaire.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { creerCompteRapide } from "@/lib/services/comptes";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

const unique = () => Math.random().toString(36).slice(2, 8).toUpperCase();

describe("« + Nouveau compte » depuis un besoin", () => {
  it("crée le compte par son nom seul, au nom de qui le saisit, journalisé", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const nom = `AVL ${unique()}`;
    const cree = attendreReussite(await creerCompteRapide({ nom }, contexteDUn(bm)));
    expect(cree.existant).toBe(false);
    const compte = await db.compte.findUniqueOrThrow({ where: { id: cree.id } });
    expect(compte).toMatchObject({ nom, proprietaireId: bm.id });
    expect(await db.journalModification.count({ where: { objet: "COMPTE", objetId: cree.id } })).toBeGreaterThan(0);
  });

  it("un nom de même clé propose l'existant, sans en créer un second", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const nom = `Ipsen ${unique()}`;
    const premier = attendreReussite(await creerCompteRapide({ nom }, contexteDUn(bm)));
    const avant = await db.compte.count();
    const second = attendreReussite(await creerCompteRapide({ nom: `${nom.toUpperCase()} SA` }, contexteDUn(bm)));
    expect(second).toMatchObject({ id: premier.id, existant: true });
    expect(await db.compte.count()).toBe(avant);
  });

  it("un nom voisin demande un choix ; « entité distincte » crée", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const base = `Thales${unique()}`;
    attendreReussite(await creerCompteRapide({ nom: base }, contexteDUn(bm)));
    const refus = attendreEchec(await creerCompteRapide({ nom: `${base} Avionics` }, contexteDUn(bm)));
    expect(refus.message).toMatch(/nom voisin/);
    const distincte = attendreReussite(await creerCompteRapide({ nom: `${base} Avionics`, decisionRessemblance: "DISTINCTE" }, contexteDUn(bm)));
    expect(distincte.existant).toBe(false);
  });

  it("un nom vide est refusé, et rien en « voir comme »", async () => {
    const bm = await creerUtilisateur("MANAGER");
    attendreEchec(await creerCompteRapide({ nom: "  " }, contexteDUn(bm)));
    const autre = await creerUtilisateur("COSMIC_FOUNDER");
    const observe = contexteDUn(bm, { observateur: { utilisateurId: autre.id, prenom: "O", nom: "B", depuisLe: new Date() } });
    attendreEchec(await creerCompteRapide({ nom: `Observé ${unique()}` }, observe));
  });
});
