/**
 * « Nouveau contact » en saisie manuelle (15/12/2026) : une entreprise tapée
 * qui porte la clé d'un compte proposé le fait CHOISIR plutôt que créer un
 * doublon. Même `cleEntreprise` que la création (règle 43).
 */

import { describe, expect, it } from "vitest";
import { compteDeMemeCle } from "@/lib/entreprises";

const COMPTES = [
  { id: "a", libelle: "Ipsen" },
  { id: "b", libelle: "Groupe Méridien" },
  { id: "c", libelle: "Saint-Gobain" },
];

describe("compteDeMemeCle", () => {
  it("retrouve le compte de même clé : forme juridique, casse, accents, « Groupe », trait d'union", () => {
    expect(compteDeMemeCle("Ipsen SA", COMPTES)?.id).toBe("a");
    expect(compteDeMemeCle("MERIDIEN SAS", COMPTES)?.id).toBe("b");
    expect(compteDeMemeCle("saint gobain", COMPTES)?.id).toBe("c");
  });

  it("ne rattache ni un nom seulement voisin, ni un nom vide", () => {
    expect(compteDeMemeCle("Ipsen Pharma", COMPTES)).toBeNull();
    expect(compteDeMemeCle("Nébuleuse Quantique", COMPTES)).toBeNull();
    expect(compteDeMemeCle("   ", COMPTES)).toBeNull();
  });
});
