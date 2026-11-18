/**
 * Lot « Débloquer en un clic » : l'adresse de retour d'un « aller à ».
 *
 * Le retour est le seul paramètre d'adresse qui fait NAVIGUER : accepté sans
 * contrôle, un lien piégé ferait rebondir un utilisateur connecté vers un
 * autre site. Seul un chemin interne passe.
 */

import { describe, expect, it } from "vitest";
import {
  adresseAvecRetour,
  adresseDeReprise,
  adresseDeRetourSure,
  construireAllerA,
  lireRepriseDemandee,
} from "@/lib/reprise";
import { CATALOGUE_MANQUES } from "@/lib/manques";

describe("l'adresse de retour", () => {
  it("accepte un chemin interne, avec sa requête", () => {
    expect(adresseDeRetourSure("/besoins/b1?reprendre=positionnement%3Ap1")).toBe(
      "/besoins/b1?reprendre=positionnement%3Ap1",
    );
  });

  it.each([
    ["une adresse complète", "https://exemple.fr/"],
    ["un autre site, même protocole", "//exemple.fr/"],
    ["une barre inverse", "/\\exemple.fr"],
    ["un schéma", "javascript:alert(1)"],
    ["un retour à la ligne", "/besoins\n/x"],
    ["une tabulation", "/\t/exemple.fr"],
    ["un chemin relatif", "besoins/b1"],
    ["rien", ""],
    ["autre chose qu'un texte", 42],
  ])("refuse %s", (_cas, valeur) => {
    expect(adresseDeRetourSure(valeur)).toBeNull();
  });
});

describe("l'aller et le retour", () => {
  const definition = CATALOGUE_MANQUES.POSITIONNEMENT_MISSION_A_ANNULER;

  it("ouvre la bonne fiche, la bonne zone, le bon champ — et revient où l'on était", () => {
    const allerA = construireAllerA(definition, { code: "POSITIONNEMENT_MISSION_A_ANNULER", ficheId: "m1" });
    const complete = adresseAvecRetour(allerA, "/besoins/b1?portee=groupe", "positionnement:p1");

    expect(complete.startsWith("/missions/m1?")).toBe(true);
    expect(complete.endsWith("#annuler-mission")).toBe(true);

    const requete = new URLSearchParams(complete.slice(complete.indexOf("?") + 1, complete.indexOf("#")));
    const demande = lireRepriseDemandee(Object.fromEntries(requete.entries()));
    expect(demande).toEqual({
      retour: "/besoins/b1?portee=groupe&reprendre=positionnement%3Ap1",
      code: "POSITIONNEMENT_MISSION_A_ANNULER",
      ficheId: "m1",
      surligner: "motifAnnulation",
    });
  });

  it("le retour garde les filtres de l'écran d'origine et remplace une ancienne reprise", () => {
    expect(adresseDeReprise("/besoins?vue=kanban&reprendre=ancienne", "nouvelle")).toBe(
      "/besoins?vue=kanban&reprendre=nouvelle",
    );
  });

  it("sans retour sûr, aucune reprise n'est lue", () => {
    expect(
      lireRepriseDemandee({ retour: "https://exemple.fr", manque: "POSITIONNEMENT_MISSION_A_ANNULER", fiche: "m1" }),
    ).toBeNull();
  });
});
