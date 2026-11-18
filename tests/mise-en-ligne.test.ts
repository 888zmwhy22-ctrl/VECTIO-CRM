/**
 * La mise en ligne (lot 3b) — ce qui se vérifie sans Azure.
 *
 *   - les contrôles disent la vérité dans chaque configuration, y compris
 *     celle d'App Service ;
 *   - en production, aucun document ne se dépose sur le disque de
 *     l'application tant que SharePoint n'est pas branché (I8) ;
 *   - la version se lit à un endroit, et `/sante` n'en donne qu'une empreinte
 *     que le workflow sait recalculer ;
 *   - le MFA se lit dans la revendication `amr`, et son absence ne vaut ni
 *     oui ni non ;
 *   - la base de production se protège comme la base réelle du Mac.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { evaluerControles, type Controle } from "@/lib/controles-mise-en-ligne";
import { refusDepotSansSharePoint } from "@/lib/documents/stockage";
import {
  ADRESSE_FACTICE_SANS_BASE,
  adresseDeLaCliPrisma,
  BASE_PRODUCTION,
  mentionneLaBaseReelle,
  natureDeLaBase,
} from "@/lib/garde-base-locale";
import { mfaALaConnexion } from "@/lib/principal-client";
import { libelleVersion } from "@/lib/version";
import { empreinteVersion } from "@/lib/version-serveur";

const APP_SERVICE = {
  ENVIRONNEMENT: "prod",
  AUTHENTIFICATION: "azure",
  WEBSITE_AUTH_ENABLED: "True",
  STOCKAGE_DOCUMENTS: "sharepoint",
  APPLICATIONINSIGHTS_CONNECTION_STRING: "InstrumentationKey=00000000-0000-0000-0000-000000000000",
  ApplicationInsightsAgent_EXTENSION_VERSION: "~3",
};

function etat(controles: Controle[], cle: string) {
  return controles.find((controle) => controle.cle === cle)?.etat;
}

describe("les contrôles de mise en ligne", () => {
  it("une production complète est verte partout", () => {
    const controles = evaluerControles(APP_SERVICE, { baseJoignable: true, mfa: true, fuseau: "Europe/Paris" });
    for (const cle of ["easy-auth", "mfa", "base", "fuseau", "documents", "supervision"]) {
      expect(etat(controles, cle), cle).toBe("ok");
    }
  });

  it("chaque manque se dit À CORRIGER, sans être deviné", () => {
    const controles = evaluerControles(
      { ...APP_SERVICE, STOCKAGE_DOCUMENTS: "local", ApplicationInsightsAgent_EXTENSION_VERSION: "" },
      { baseJoignable: false, mfa: false, fuseau: "UTC" },
    );
    for (const cle of ["mfa", "base", "fuseau", "documents", "supervision"]) {
      expect(etat(controles, cle), cle).toBe("refus");
    }
  });

  it("un MFA que le jeton ne dit pas est « à vérifier », jamais « bon »", () => {
    const controles = evaluerControles(APP_SERVICE, { baseJoignable: true, mfa: null, fuseau: "Europe/Paris" });
    expect(etat(controles, "mfa")).toBe("attention");
  });

  it("les droits Graph annoncés sont les quatre demandés, et les fonctions fermées sont nommées", () => {
    const graph = evaluerControles(APP_SERVICE, { baseJoignable: true, mfa: true, fuseau: "Europe/Paris" }).find(
      (controle) => controle.cle === "graph",
    );
    expect(graph?.detail).toContain("Calendars.Read");
    expect(graph?.detail).toContain("Pas encore demandés : Mail.Read");
  });
});

describe("I8 — pas de vrai CV sur le disque de l'application", () => {
  it("en production sans SharePoint, le dépôt est fermé", () => {
    expect(refusDepotSansSharePoint({ ENVIRONNEMENT: "prod", STOCKAGE_DOCUMENTS: "local" })).toMatch(/SharePoint/);
    expect(refusDepotSansSharePoint({ ENVIRONNEMENT: "prod" })).toMatch(/SharePoint/);
  });

  it("avec SharePoint, en recette ou sur le poste, il reste ouvert", () => {
    expect(refusDepotSansSharePoint({ ENVIRONNEMENT: "prod", STOCKAGE_DOCUMENTS: "sharepoint" })).toBeNull();
    expect(refusDepotSansSharePoint({ ENVIRONNEMENT: "recette", STOCKAGE_DOCUMENTS: "local" })).toBeNull();
    expect(refusDepotSansSharePoint({})).toBeNull();
  });
});

describe("la version", () => {
  it("se lit « Version commit · JJ/MM/AAAA »", () => {
    expect(libelleVersion("0.1.0+6e481a8", "2026-11-18")).toBe("Version 6e481a8 · 18/11/2026");
    expect(libelleVersion("local", "")).toBe("Version local");
  });

  it("/sante n'en donne qu'une empreinte, celle que le workflow recalcule avec sha256sum", () => {
    const version = "0.1.0+abc1234";
    const attendue = createHash("sha256").update(version).digest("hex").slice(0, 16);
    expect(empreinteVersion(version)).toBe(attendue);
    expect(empreinteVersion(version)).not.toContain("abc1234");
    // Ce que fait le workflow, à la lettre.
    const commeLeWorkflow = execFileSync("bash", ["-c", `printf '%s' "${version}" | shasum -a 256 | cut -c1-16`], {
      encoding: "utf8",
    }).trim();
    expect(commeLeWorkflow).toBe(attendue);
  });
});

describe("le MFA à la connexion", () => {
  function enTete(revendications: { typ: string; val: string }[]) {
    // L'en-tête tel qu'App Service le pose : du JSON en base64.
    const principal = { claims: [{ typ: "preferred_username", val: "a@vectio.test" }, ...revendications] };
    return Buffer.from(JSON.stringify(principal), "utf8").toString("base64");
  }

  it("« mfa » dans amr : oui ; « pwd » seul : non ; absente : on ne sait pas", () => {
    expect(mfaALaConnexion(enTete([{ typ: "amr", val: "pwd" }, { typ: "amr", val: "mfa" }]))).toBe(true);
    expect(
      mfaALaConnexion(enTete([{ typ: "http://schemas.microsoft.com/claims/authnmethodsreferences", val: "mfa" }])),
    ).toBe(true);
    expect(mfaALaConnexion(enTete([{ typ: "amr", val: "pwd" }]))).toBe(false);
    expect(mfaALaConnexion(enTete([]))).toBeNull();
    expect(mfaALaConnexion(null)).toBeNull();
    expect(mfaALaConnexion("pas du base64 !")).toBeNull();
  });
});

describe("la base de production se protège comme la base réelle", () => {
  it("par son nom dans l'adresse, et par sa nature", () => {
    expect(
      mentionneLaBaseReelle(`postgresql://crm_prod:x@psql-vectio-crm.postgres.database.azure.com:5432/${BASE_PRODUCTION}?sslmode=require`),
    ).toBe(true);
    expect(natureDeLaBase(BASE_PRODUCTION, null)).toBe("reelle");
    // La recette, elle, n'est pas la base réelle (mais reste distante, donc
    // refusée aux commandes destructrices par `exigerBaseLocale`).
    expect(mentionneLaBaseReelle("postgresql://crm_recette:x@psql-vectio-crm.postgres.database.azure.com/vectio_recette")).toBe(false);
  });
});

describe("les garde-fous de coût et de secrets de l'infrastructure (décisions du 18/11/2026)", () => {
  const infra = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "infra"], { encoding: "utf8" })
    .split("\n")
    .filter((fichier) => fichier.endsWith(".bicep") || fichier.endsWith(".bicepparam"))
    .map((fichier) => ({ fichier, contenu: readFileSync(fichier, "utf8") }));
  const tout = infra.map((f) => f.contenu).join("\n");

  it("aucune mise à l'échelle automatique, une seule instance", () => {
    expect(infra.length).toBeGreaterThan(3);
    expect(tout).not.toMatch(/autoscaleSettings/i);
    expect(tout).toMatch(/name: 'B2'\s*\n\s*tier: 'Basic'\s*\n\s*capacity: 1/);
  });

  it("PostgreSQL : pas d'augmentation automatique, 7 jours de sauvegarde, alerte disque à 80 %", () => {
    expect(tout).not.toMatch(/autoGrow: 'Enabled'/);
    expect(tout).toMatch(/autoGrow: 'Disabled'/);
    expect(tout).toMatch(/backupRetentionDays: 7\b/);
    expect(tout).toMatch(/metricName: 'storage_percent'[\s\S]{0,120}threshold: 80/);
    expect(tout).toMatch(/metricName: 'is_db_alive'/);
  });

  it("les journaux sont plafonnés à 0,5 Go par jour", () => {
    expect(tout).toMatch(/dailyQuotaGb: json\('0\.5'\)/);
  });

  it("aucun workflow GitHub ne lit un secret : l'identité est fédérée", () => {
    const workflows = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", ".github/workflows"], {
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);
    expect(workflows.length).toBeGreaterThan(0);
    for (const fichier of workflows) {
      // La LECTURE d'un secret, `${{ secrets.X }}` — pas le mot dans un commentaire.
      expect(readFileSync(fichier, "utf8"), fichier).not.toMatch(/\$\{\{\s*secrets\./);
    }
  });
});

describe("la CLI Prisma sans adresse de base (lot 3b : construire sans secret)", () => {
  // `prisma.config.ts` n'est qu'un appel à cette fonction : la tester, c'est
  // tester ce que la CLI accepte ou refuse.
  it("generate, validate, format et version passent sans adresse, avec l'adresse factice", () => {
    for (const commande of ["generate", "validate", "format", "version"]) {
      expect(adresseDeLaCliPrisma(commande, undefined), commande).toBe(ADRESSE_FACTICE_SANS_BASE);
      expect(adresseDeLaCliPrisma(commande, ""), commande).toBe(ADRESSE_FACTICE_SANS_BASE);
    }
    expect(mentionneLaBaseReelle(ADRESSE_FACTICE_SANS_BASE)).toBe(false);
  });

  it("toute commande qui parle à une base refuse sans adresse, comme avant", () => {
    for (const commande of ["migrate deploy", "migrate status", "migrate dev", "migrate reset", "db push", "db seed", "studio"]) {
      expect(() => adresseDeLaCliPrisma(commande, undefined), commande).toThrow(/DATABASE_URL est absente/);
    }
  });

  it("la garde de la base réelle et de la production est inchangée", () => {
    const reelle = "postgresql://vectio:x@localhost:5433/vectio_reelle";
    const production = "postgresql://crm_prod:x@psql-vectio-crm.postgres.database.azure.com:5432/vectio_prod?sslmode=require";
    for (const url of [reelle, production]) {
      for (const interdite of ["migrate dev", "migrate reset", "db push", "db execute"]) {
        expect(() => adresseDeLaCliPrisma(interdite, url), `${interdite} ${url}`).toThrow(/BASE RÉELLE/);
      }
      for (const sure of ["migrate deploy", "migrate status", "generate"]) {
        expect(adresseDeLaCliPrisma(sure, url), sure).toBe(url);
      }
    }
    // Une base jetable reste libre.
    expect(adresseDeLaCliPrisma("migrate reset", "postgresql://vectio:x@localhost:5433/vectio_test")).toContain("vectio_test");
  });

  it("prisma.config.ts passe bien par cette fonction, et rien d'autre ne décide", () => {
    const config = readFileSync("prisma.config.ts", "utf8");
    expect(config).toMatch(/adresseDeLaCliPrisma\(commandePrisma, process\.env\.DATABASE_URL\)/);
    expect(config).not.toMatch(/throw new Error/);
  });
});

describe("l'identité fédérée de GitHub (constat du 18/11/2026)", () => {
  it("le sujet attendu par Azure est celui que GitHub signe : identifiants numériques compris", () => {
    const socle = readFileSync("infra/socle.bicep", "utf8");
    // Le sujet se construit depuis le préfixe complet, jamais depuis
    // « compte/dépôt » seul : c'est ce qui faisait refuser la connexion
    // (AADSTS700213).
    expect(socle).toMatch(/subject: '\$\{sujetDepotGithub\}:environment:/);
    expect(socle).not.toMatch(/subject: 'repo:\$\{/);
    const guide = readFileSync("docs/EXPLOITATION.md", "utf8");
    expect(guide).toMatch(/sujetDepotGithub="repo:[^"@]+@\d+\/[^"@]+@\d+"/);
  });
});
