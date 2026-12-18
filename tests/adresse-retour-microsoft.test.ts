/**
 * L'adresse de retour de la connexion Microsoft (diagnostic du 18/12/2026).
 *
 * Derrière App Service, la version construite reconstruit l'adresse de la
 * requête avec l'hôte et le port du CONTENEUR : Microsoft refusait alors la
 * connexion (AADSTS50011), l'adresse ne correspondant pas à celle déclarée.
 * L'adresse de retour doit être celle que le navigateur voit.
 */

import { describe, expect, it } from "vitest";
import { adresseDeRetourMicrosoft, originePublique } from "@/lib/graph/adresse-retour";

const DECLAREE = "https://vectio-crm-prod.azurewebsites.net/utilisateur/connexions/retour";

describe("adresse de retour Microsoft", () => {
  it("derrière App Service : l'hôte et le protocole du navigateur, jamais ceux du conteneur", () => {
    const enTetes = new Headers({ host: "vectio-crm-prod.azurewebsites.net", "x-forwarded-proto": "https" });
    expect(adresseDeRetourMicrosoft(enTetes, "https://a1b2c3d4e5f6:8080")).toBe(DECLAREE);
    expect(adresseDeRetourMicrosoft(enTetes, "http://localhost:8080")).toBe(DECLAREE);
  });

  it("un hôte transmis par un mandataire prime, et seule sa première valeur compte", () => {
    const enTetes = new Headers({
      host: "interne:8080",
      "x-forwarded-host": "crm.vectio-consulting.fr, autre",
      "x-forwarded-proto": "https,http",
    });
    expect(originePublique(enTetes, "http://interne:8080")).toBe("https://crm.vectio-consulting.fr");
  });

  it("sur le poste (`next dev`) : l'adresse de la requête, qui est déjà juste", () => {
    const enTetes = new Headers({ host: "localhost:3000" });
    expect(adresseDeRetourMicrosoft(enTetes, "http://localhost:3000")).toBe(
      "http://localhost:3000/utilisateur/connexions/retour",
    );
  });

  it("un protocole transmis farfelu est ignoré", () => {
    const enTetes = new Headers({ host: "localhost:3000", "x-forwarded-proto": "javascript" });
    expect(originePublique(enTetes, "http://localhost:3000")).toBe("http://localhost:3000");
  });
});
