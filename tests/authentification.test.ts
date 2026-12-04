/**
 * Le mode d'authentification (audit du 16/11/2026, défauts B2 et B3).
 *
 * Ce que ces tests tiennent : la production ne démarre qu'en mode « azure »
 * ET derrière Easy Auth ; le mode local n'existe que s'il est écrit ; une
 * requête sans en-tête d'identité valide ne passe pas le proxy en ligne.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  easyAuthActif,
  modeAuthentification,
  refusAuthentification,
  refusDeRequete,
  verifierLAdmission,
} from "@/lib/authentification";
import { encoderPrincipal } from "@/lib/principal-client";

const PROD = { NODE_ENV: "production" };
const DEV = { NODE_ENV: "development" };
const EASY_AUTH = { WEBSITE_AUTH_ENABLED: "True" };

describe("le mode n'existe que s'il est écrit exactement", () => {
  it.each([
    ["absente", undefined],
    ["vide", ""],
    ["mal écrite (majuscule)", "Azure"],
    ["mal écrite (espace)", "azure "],
    ["mal écrite (« local »)", "local"],
    ["inventée", "aucune"],
  ])("variable %s : aucun mode, refus de démarrer en production comme en développement", (_cas, valeur) => {
    expect(modeAuthentification({ AUTHENTIFICATION: valeur })).toBeNull();
    for (const env of [PROD, DEV]) {
      const refus = refusAuthentification({ ...env, ...EASY_AUTH, AUTHENTIFICATION: valeur });
      expect(refus).toContain("refuse de démarrer");
    }
  });

  it("une variable absente le dit, une variable mal écrite cite sa valeur", () => {
    expect(refusAuthentification({ ...PROD })).toContain("n'est pas renseignée");
    expect(refusAuthentification({ ...PROD, AUTHENTIFICATION: "Azure" })).toContain("« Azure »");
  });

  it("le mode local en production est refusé", () => {
    const refus = refusAuthentification({ ...PROD, ...EASY_AUTH, AUTHENTIFICATION: "locale" });
    expect(refus).toContain("NODE_ENV vaut « production »");
  });

  it("le mode local, écrit, est accepté hors production", () => {
    expect(refusAuthentification({ ...DEV, AUTHENTIFICATION: "locale" })).toBeNull();
  });

  it("le mode « azure » sans Easy Auth est refusé : l'en-tête serait falsifiable", () => {
    expect(easyAuthActif({})).toBe(false);
    expect(easyAuthActif({ WEBSITE_AUTH_ENABLED: "False" })).toBe(false);
    const refus = refusAuthentification({ ...PROD, AUTHENTIFICATION: "azure" });
    expect(refus).toContain("Easy Auth");
  });

  it("le mode « azure » derrière Easy Auth démarre", () => {
    expect(easyAuthActif({ WEBSITE_AUTH_ENABLED: "true" })).toBe(true);
    expect(refusAuthentification({ ...PROD, ...EASY_AUTH, AUTHENTIFICATION: "azure" })).toBeNull();
  });
});

describe("le proxy refuse une requête sans identité Easy Auth", () => {
  const valide = encoderPrincipal({ oid: "o", email: "louis@vectio.test", prenom: "Louis", nom: "D" });

  it("en-tête absent : 401", () => {
    expect(refusDeRequete("azure", "/tableau-de-bord", null)?.statut).toBe(401);
  });

  it("en-tête illisible ou sans adresse : 401", () => {
    expect(refusDeRequete("azure", "/tableau-de-bord", "pas-du-base64")?.statut).toBe(401);
    const sansAdresse = btoa(JSON.stringify({ auth_typ: "aad", claims: [] }));
    expect(refusDeRequete("azure", "/api/v1/comptes", sansAdresse)?.statut).toBe(401);
  });

  it("en-tête valide : la requête passe", () => {
    expect(refusDeRequete("azure", "/tableau-de-bord", valide)).toBeNull();
  });

  it("la sonde /sante reste publique, comme dans excludedPaths", () => {
    expect(refusDeRequete("azure", "/sante", null)).toBeNull();
    expect(refusDeRequete(null, "/sante", null)).toBeNull();
  });

  it("mode inconnu : rien ne passe, même avec un en-tête", () => {
    expect(refusDeRequete(null, "/tableau-de-bord", valide)?.statut).toBe(503);
  });

  it("mode local : l'identité vient du cookie, le proxy ne refuse rien", () => {
    expect(refusDeRequete("locale", "/tableau-de-bord", null)).toBeNull();
  });
});

describe("une identité Microsoft n'est pas une invitation (04/12/2026)", () => {
  /**
   * L'application Entra n'exige pas d'attribution : tout compte du tenant
   * passe Easy Auth. Le proxy vérifie donc, à CHAQUE requête, que l'identité
   * désigne une fiche active et habilitée (`identiteNonAdmise`). Seules la
   * sonde et, en local, l'écran de connexion y échappent.
   */
  it("partout, pages comme API, l'admission est vérifiée", () => {
    for (const chemin of ["/", "/candidats/x", "/api/v1/comptes", "/mcp", "/documents/x", "/exports/contacts", "/api/annonces"]) {
      expect(verifierLAdmission("azure", chemin), chemin).toBe(true);
      expect(verifierLAdmission("locale", chemin), chemin).toBe(true);
    }
  });

  it("la sonde y échappe ; l'écran de connexion seulement sur le poste", () => {
    expect(verifierLAdmission("azure", "/sante")).toBe(false);
    expect(verifierLAdmission("locale", "/connexion")).toBe(false);
    expect(verifierLAdmission("azure", "/connexion")).toBe(true);
    expect(verifierLAdmission("locale", "/connexionx")).toBe(true);
  });

  it("le proxy appelle la vérification avant de laisser passer quoi que ce soit", () => {
    const proxy = readFileSync("src/proxy.ts", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const verification = proxy.indexOf("identiteNonAdmise(");
    expect(proxy).toContain("verifierLAdmission(mode, requete.nextUrl.pathname)");
    expect(verification).toBeGreaterThan(-1);
    expect(verification).toBeLessThan(proxy.indexOf("NextResponse.next("));
    expect(proxy).toContain("MESSAGE_SANS_ACCES");
  });
});

describe("le mode ne se lit qu'à un endroit", () => {
  it("aucun fichier ne lit process.env.AUTHENTIFICATION hors de src/lib/authentification.ts", async () => {
    const { execSync } = await import("node:child_process");
    const fichiers = execSync("git ls-files src scripts", { encoding: "utf8" }).split("\n").filter(Boolean);
    const fautifs = fichiers.filter(
      (f) =>
        /\.(ts|tsx)$/.test(f) &&
        f !== "src/lib/authentification.ts" &&
        readFileSync(f, "utf8").includes("process.env.AUTHENTIFICATION"),
    );
    expect(fautifs).toEqual([]);
  });

  it("le démarrage appelle la garde, après le fuseau", () => {
    const demarrage = readFileSync("src/instrumentation.ts", "utf8");
    expect(demarrage).toMatch(/exigerLeBonFuseau\(\)[\s\S]*exigerUneAuthentificationSure\(\)/);
  });

  it("le Bicep exige l'identifiant Entra et crée toujours Easy Auth", () => {
    // Lot 3b : un identifiant par site, et Easy Auth vit dans le module du site.
    const principal = readFileSync("infra/main.bicep", "utf8");
    for (const nom of ["identifiantClientEntraProd", "identifiantClientEntraRecette"]) {
      expect(principal).toMatch(
        new RegExp(`@minLength\\(36\\)\\s*\\n\\s*@maxLength\\(36\\)\\s*\\n(\\s*@description\\([^\\n]*\\)\\s*\\n)?\\s*param ${nom} string\\s*\\n`),
      );
    }
    const site = readFileSync("infra/modules/site.bicep", "utf8");
    expect(site).toMatch(/@minLength\(36\)\s*\n\s*@maxLength\(36\)\s*\n\s*param identifiantClientEntra string\s*\n/);
    expect(site).toMatch(/resource authentification 'Microsoft\.Web\/sites\/config@[^']+' = \{/);
  });
});
