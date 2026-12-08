/**
 * Correctif du 08/12/2026 : « plus jamais de message sans détail ». Un refus
 * de validation nomme ses champs, en clair, jusque dans les listes.
 */
import { describe, expect, it } from "vitest";
import { libelleDuChamp } from "@/lib/libelles-champs";
import { messageDeValidation } from "@/lib/services/contexte";

describe("le nom lisible d'un champ refusé", () => {
  it("traduit un champ simple et un chemin de liste, le rang commençant à 1", () => {
    expect(libelleDuChamp("prenom")).toBe("Prénom");
    expect(libelleDuChamp("dossier.formations.1.annee")).toBe("Formation 2 › Année");
    expect(libelleDuChamp("dossier.experiences.0.missions.3")).toBe("Expérience 1 › Mission 4");
    // Un inconnu s'affiche tel quel : l'oubli ne cache jamais le champ.
    expect(libelleDuChamp("champInconnu")).toBe("champInconnu");
  });

  it("le message nomme les champs, quatre au plus, et dit combien d'autres", () => {
    expect(messageDeValidation({ prenom: ["Le prénom est obligatoire."] })).toBe("Certains champs sont invalides : Prénom (Le prénom est obligatoire).");
    const six = Object.fromEntries(["prenom", "nom", "email", "ville", "pays", "notes"].map((c) => [c, ["Invalide."]]));
    expect(messageDeValidation(six)).toMatch(/: Prénom \(Invalide\) ; Nom .* et 2 autre\(s\)\.$/);
    expect(messageDeValidation({ _global: ["Les dates se contredisent."] })).toBe("Les dates se contredisent.");
    expect(messageDeValidation({})).toBe("Certains champs sont invalides.");
  });
});
