/**
 * =============================================================================
 *  RH : une date d'entrée future s'enregistre, et sans date d'entrée aucun
 *  bilan n'est réclamé (19/12/2026)
 * =============================================================================
 *  Deux défauts de la page « Bilans et entretiens » :
 *   · un collaborateur qui démarre plus tard ne pouvait pas recevoir sa date
 *     d'entrée — l'écran ET le service la refusaient ;
 *   · sans date d'entrée, la campagne réclamait quand même un bilan annuel,
 *     alors qu'on ne sait pas si la personne était là l'année du bilan.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { bilanAttendu, DELAIS_ENTRETIEN_PAR_DEFAUT, prochainEntretien } from "@/lib/entretiens-parcours";
import * as rh from "@/lib/services/competences";
import { attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-12-10T10:00:00");

async function collaborateurSansDate() {
  const responsable = await creerUtilisateur("RESPONSABLE");
  const collaborateur = await creerUtilisateur("MANAGER", { responsableId: responsable.id, prenom: "Zoé" });
  const fondateur = contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
  return { responsable, collaborateur, fondateur, personne: { genre: "UTILISATEUR" as const, id: collaborateur.id } };
}

describe("sans base", () => {
  it("sans date d'entrée, aucun bilan n'est attendu", () => {
    expect(bilanAttendu(null, [], MAINTENANT)).toBeNull();
    expect(bilanAttendu(null, [], new Date("2027-03-01T10:00:00"))).toBeNull();
  });

  it("une date d'entrée future : ni bilan, ni entretien en retard", () => {
    const entree = new Date("2027-03-01T00:00:00");
    expect(bilanAttendu(entree, [], MAINTENANT)).toBeNull();
    expect(prochainEntretien(entree, [], [], DELAIS_ENTRETIEN_PAR_DEFAUT, MAINTENANT)).toMatchObject({
      manque: null,
      type: "PARCOURS",
      dueLe: new Date("2028-03-01T00:00:00"),
      alerte: false,
      enRetard: false,
    });
  });
});

describe("le dossier et les relances", () => {
  it("une date d'entrée en 2027 s'enregistre", async () => {
    const { personne, fondateur } = await collaborateurSansDate();
    attendreReussite(await rh.definirDateEntree(personne, { entreeLe: "2027-03-01" }, fondateur));
    const lu = await db.utilisateur.findUniqueOrThrow({ where: { id: personne.id } });
    expect(lu.entreeLe?.getFullYear()).toBe(2027);
  });

  it("sans date d'entrée : seulement « date d'entrée à renseigner », puis le bilan revient une fois la date saisie", async () => {
    const { responsable, personne, fondateur } = await collaborateurSansDate();
    const relancesDe = async () =>
      (await rh.lireRelancesRh(contexteDUn(responsable), MAINTENANT)).filter((r) => r.personne.id === personne.id).map((r) => r.quoi);

    expect(await relancesDe()).toEqual(["DATE_ENTREE"]);
    const dossier = attendreReussite(await rh.lireDossierRh(personne, fondateur, MAINTENANT));
    expect(dossier.bilanAttendu).toBeNull();

    attendreReussite(await rh.definirDateEntree(personne, { entreeLe: "2024-01-01" }, fondateur));
    expect(await relancesDe()).toContain("BILAN_A_OUVRIR");
    expect(await relancesDe()).not.toContain("DATE_ENTREE");
  });
});
