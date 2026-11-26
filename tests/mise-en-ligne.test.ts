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
import { createHash, X509Certificate } from "node:crypto";
import { describe, expect, it } from "vitest";
import { evaluerControles, type Controle } from "@/lib/controles-mise-en-ligne";
import { refusDepotSansSharePoint } from "@/lib/documents/stockage";
import {
  ADRESSE_FACTICE_SANS_BASE,
  adresseDeLaCliPrisma,
  BASE_PRODUCTION,
  exigerBaseLocale,
  mentionneLaBaseReelle,
  ROLE_PRODUCTION,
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

  // 25/11/2026 : chez Supabase, la base s'appelle `postgres`. C'est le RÔLE
  // `crm_prod` qui la désigne, et qui doit suffire à la protéger.
  const SUPABASE_PROD = "postgresql://crm_prod.abcdefghijklmnopqrst:x@aws-0-eu-west-3.pooler.supabase.com:5432/postgres?sslmode=require";
  const SUPABASE_RECETTE = "postgresql://crm_recette.tsrqponmlkjihgfedcba:x@aws-0-eu-west-3.pooler.supabase.com:5432/postgres?sslmode=require";

  it("chez Supabase, par son rôle : la CLI Prisma refuse d'y détruire quoi que ce soit", () => {
    expect(ROLE_PRODUCTION).toBe("crm_prod");
    expect(mentionneLaBaseReelle(SUPABASE_PROD)).toBe(true);
    expect(mentionneLaBaseReelle(SUPABASE_RECETTE)).toBe(false);
    for (const interdite of ["migrate dev", "migrate reset", "db push", "db execute"]) {
      expect(() => adresseDeLaCliPrisma(interdite, SUPABASE_PROD), interdite).toThrow(/BASE RÉELLE/);
    }
    expect(adresseDeLaCliPrisma("migrate deploy", SUPABASE_PROD)).toBe(SUPABASE_PROD);
    // Distante, la recette reste refusée aux commandes destructrices du poste.
    expect(() => exigerBaseLocale("db:seed", SUPABASE_RECETTE)).toThrow(/pas sur ce poste/);
  });
});

describe("la base chez Supabase, en attendant Azure (décision du 25/11/2026)", () => {
  const lire = (fichier: string) => readFileSync(fichier, "utf8");

  it("le serveur PostgreSQL Azure n'est créé que si baseAzure est vrai, et c'est faux par défaut", () => {
    const principal = lire("infra/main.bicep");
    expect(principal).toMatch(/param baseAzure bool = false/);
    expect(principal).toMatch(/module baseDeDonnees 'modules\/postgres\.bicep' = if \(baseAzure\)/);
    expect(lire("infra/parametres/principal.bicepparam")).toMatch(/readEnvironmentVariable\('BASE_AZURE', 'false'\)/);
    // Une alerte d'échéance de secret n'existe qu'au format CloudEvents.
    expect(lire("infra/modules/alertes.bicep")).toMatch(/eventDeliverySchema: 'CloudEventSchemaV1_0'\s*\n\s*destination: \{\s*\n\s*endpointType: 'MonitorAlert'/);
    // Sans serveur Azure, ses alertes n'ont rien à lire.
    expect(lire("infra/modules/alertes.bicep")).toMatch(/var alertesBase = alertesActives && !empty\(idServeurBase\)/);
  });

  it("l'application vérifie le certificat de la base : l'autorité de Supabase est livrée, jamais la vérification coupée", () => {
    expect(lire("infra/main.bicep")).toMatch(/baseAzure \? '' : '\/home\/site\/wwwroot\/certificats\/supabase-racine\.crt'/);
    expect(lire("infra/modules/site.bicep")).toMatch(/NODE_EXTRA_CA_CERTS: certificatBase/);
    expect(lire(".github/workflows/deploiement.yml")).toMatch(/cp -r certificats \.next\/standalone\/certificats/);
    expect(lire("src/lib/client-prisma.ts")).toMatch(/rejectUnauthorized: true/);
    expect(lire("src/lib/client-prisma.ts")).not.toMatch(/rejectUnauthorized: false/);
    // Le certificat livré est bien l'autorité racine de Supabase, et elle vit encore.
    const autorite = new X509Certificate(readFileSync("certificats/supabase-racine.crt"));
    expect(autorite.ca).toBe(true);
    expect(autorite.subject).toMatch(/CN=Supabase Root 2021 CA/);
    expect(new Date(autorite.validTo).getTime()).toBeGreaterThan(Date.now());
  });

  it("avant chaque mise en production : sauvegarde complète vers le stockage privé, PUIS migrations", () => {
    const bouton = lire(".github/workflows/mise-en-production.yml");
    const sauvegarde = bouton.indexOf("pg_dump --format=custom");
    const depot = bouton.indexOf("az storage blob upload --auth-mode login");
    const controle = bouton.indexOf("elle n'est pas complète");
    const migrations = bouton.lastIndexOf("npx prisma migrate deploy");
    expect(sauvegarde).toBeGreaterThan(0);
    expect(depot).toBeGreaterThan(sauvegarde);
    expect(controle).toBeGreaterThan(depot);
    expect(migrations).toBeGreaterThan(controle);
    // La toute première fois, la base est vide : on le constate (aucune table),
    // et on ne prend pas l'absence de sauvegarde pour un échec.
    const premiereFois = bouton.indexOf("Base de production vide (première mise en production)");
    expect(premiereFois).toBeGreaterThan(0);
    expect(premiereFois).toBeLessThan(sauvegarde);
    // Jamais dans un artefact GitHub : une sauvegarde contient des données personnelles.
    expect(bouton).not.toMatch(/upload-artifact[\s\S]{0,200}\.dump/);
  });

  it("le stockage des sauvegardes est privé et sans clé d'accès", () => {
    const stockage = lire("infra/modules/sauvegardes.bicep");
    expect(stockage).toMatch(/allowBlobPublicAccess: false/);
    expect(stockage).toMatch(/allowSharedKeyAccess: false/);
    expect(stockage).toMatch(/publicAccess: 'None'/);
    // La production seule y dépose ; la recette n'a rien.
    expect(lire("infra/main.bicep")).toMatch(/nomStockageSauvegardes: ''/);
  });

  it("le projet Supabase est fermé par script : rôles de l'API sans droit, contrôles relancés à la fin", () => {
    const roles = lire("infra/scripts/creer-les-roles-supabase.sh");
    expect(roles).toMatch(/REVOKE ALL ON SCHEMA public FROM PUBLIC;/);
    // La première migration crée le schéma « s'il n'existe pas » : sans ce
    // droit, une base construite par les migrations seules est refusée.
    expect(roles).toMatch(/GRANT CREATE ON DATABASE postgres TO \$\{ROLE\};/);
    expect(roles).toMatch(/REVOKE ALL ON SCHEMA public FROM anon, authenticated, service_role;/);
    expect(roles).toMatch(/ALTER DEFAULT PRIVILEGES FOR ROLE \$\{ROLE\} IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated/);
    // Supabase refuse à son administrateur de NOMMER un attribut réservé,
    // même pour le retirer : c'est le contrôle qui vérifie qu'il n'y en a pas.
    expect(roles).not.toMatch(/NOSUPERUSER|NOBYPASSRLS/);
    expect(lire("infra/scripts/verifier-la-base-supabase.sh")).toMatch(/rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb/);
    // Le bloc SQL est lu par bash : un accent grave y lancerait une commande.
    const blocSql = roles.slice(roles.indexOf("<<SQL"), roles.indexOf("\nSQL\n"));
    expect(blocSql).not.toContain("`");
    expect(roles).toMatch(/verifier-la-base-supabase\.sh" "\$ENV"/);
    const controle = lire("infra/scripts/verifier-la-base-supabase.sh");
    for (const verification of ["sslmode=verify-full", "sslmode=disable", "has_schema_privilege", "('service_role')) r(nom)", "auth.users", "storage.buckets", "supabase_realtime"]) {
      expect(controle, verification).toContain(verification);
    }
  });

  it("aucune clé Supabase, ni bibliothèque Supabase, dans le dépôt : le CRM ne parle qu'à PostgreSQL", () => {
    const paquet = JSON.parse(lire("package.json")) as { dependencies?: object; devDependencies?: object };
    const dependances = Object.keys({ ...paquet.dependencies, ...paquet.devDependencies });
    expect(dependances.filter((nom) => nom.includes("supabase"))).toEqual([]);
    const suivis = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
      .split("\n")
      .filter((fichier) => fichier && !fichier.startsWith("tests/") && /\.(ts|tsx|js|mjs|json|ya?ml|sh|bicep|bicepparam|env|example)$/.test(fichier));
    // Un jeton signé de Supabase (anon, service_role) commence toujours ainsi.
    const fautifs = suivis.filter((fichier) => /eyJhbGciOi|SUPABASE_(ANON|SERVICE_ROLE)_KEY|sb_(publishable|secret)_/.test(lire(fichier)));
    expect(fautifs).toEqual([]);
  });

  it("la copie d'une base vers une autre exige une cible vide et compare chaque table, dans les deux sens", () => {
    const copie = lire("scripts/transferer-la-base.sh");
    expect(copie).toMatch(/"vectio_dev>recette" \| "en-ligne>prod" \| "en-ligne>recette"\) ;;/);
    // La base réelle du Mac ne va pas en production (décision du 25/11/2026).
    expect(copie).not.toMatch(/"vectio_reelle>prod"/);
    expect(copie).toMatch(/Une copie exige une base vide/);
    expect(copie).toMatch(/--schema=public/);
    expect(copie).toMatch(/--single-transaction/);
    // Le schéma public existe déjà dans la cible ; chez Supabase, seul Supabase
    // peut le créer (constaté le 25/11/2026 : « permission denied »).
    expect(copie).toMatch(/sed -e '\/\^CREATE SCHEMA public;\$\/d'/);
    expect(copie).toMatch(/set -o pipefail/);
    // L'option de colonne propre à Supabase, qu'un PostgreSQL ordinaire refuse
    // (constaté au test de restauration du 25/11/2026) : le retour vers Azure
    // en dépend.
    expect(copie).toContain("-e '/ SET (pg_attver=[0-9]*);$/d'");
    expect(copie).toMatch(/\[ "\$AVANT" = "\$APRES" \]/);
    expect(lire("package.json")).toMatch(/"transferer-la-base": "bash scripts\/transferer-la-base\.sh"/);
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

  it("PostgreSQL Azure (le jour où il revient) : pas d'augmentation automatique, 7 jours de sauvegarde, alerte disque à 80 %", () => {
    expect(tout).not.toMatch(/autoGrow: 'Enabled'/);
    expect(tout).toMatch(/autoGrow: 'Disabled'/);
    expect(tout).toMatch(/backupRetentionDays: 7\b/);
    // Constat du 19/11/2026 : sans type imposé, Azure prend le SSD Premium v2,
    // incompatible avec Burstable (« SkuNotAvailable »).
    expect(tout).toMatch(/type: 'Premium_LRS'\s*\n\s*storageSizeGB: 32/);
    expect(tout).not.toMatch(/PremiumV2_LRS/);
    // Constat du 19/11/2026 : avec l'interface 2024-08-01, Azure refusait B1ms
    // en France Central ; le portail emploie 2025-08-01, et le crée.
    expect(tout).not.toMatch(/DBforPostgreSQL\/flexibleServers[^@']*@2024-/);
    expect(tout).toMatch(/DBforPostgreSQL\/flexibleServers@2025-08-01' = \{/);
    expect(tout).toMatch(/tier: 'P4'/);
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

describe("règle 40 — la production ne part que par le bouton « Mise en production »", () => {
  // Les noms qui désignent la production : son site, son coffre, sa base.
  const PRODUCTION = /vectio-crm-prod\b|kv-vectio-crm-prod|vectio_prod\b/;

  /**
   * Les SEULS fichiers du dépôt qui peuvent viser la production, chacun pour
   * une raison écrite :
   *   - le workflow du bouton, la seule porte ordinaire ;
   *   - le transfert du jour J, une fois, qui exige une base VIDE (règle 12).
   * `infra/` décrit l'hébergement et ses scripts se lancent dans Cloud Shell,
   * par Louis (règle 13) ; `src/` ne nomme la production que pour la PROTÉGER
   * (`garde-base-locale.ts`). Ni l'un ni l'autre n'est lu ici.
   */
  const AUTORISES = new Set([".github/workflows/mise-en-production.yml", "scripts/transferer-la-base.sh"]);

  function suivis(...dossiers: string[]): string[] {
    return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", ...dossiers], { encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
  }

  it("aucun autre workflow, script, commande npm ou commande de session ne la nomme", () => {
    const fichiers = [...suivis(".github/workflows", "scripts", ".claude/commands"), "package.json"];
    expect(fichiers.length).toBeGreaterThan(5);
    const fautifs = fichiers.filter((fichier) => !AUTORISES.has(fichier) && PRODUCTION.test(readFileSync(fichier, "utf8")));
    expect(fautifs).toEqual([]);
  });

  it("le bouton ne part que sur un clic, jamais sur une poussée", () => {
    const bouton = readFileSync(".github/workflows/mise-en-production.yml", "utf8");
    const declencheurs = bouton.slice(bouton.indexOf("\non:"), bouton.indexOf("\nconcurrency:"));
    expect(declencheurs).toMatch(/workflow_dispatch:/);
    expect(declencheurs).not.toMatch(/\b(push|pull_request|workflow_run|schedule):/);
  });
});

describe("règle 40 — hors heures de bureau, sauf correction urgente", () => {
  const SCRIPT = "scripts/livraison/horaires-mise-en-production.sh";

  function part(variables: Record<string, string>): boolean {
    try {
      execFileSync("bash", [SCRIPT], { env: { ...process.env, URGENCE: "", RETOUR: "", ...variables }, stdio: "pipe" });
      return true;
    } catch {
      return false;
    }
  }

  it("un mardi à 14 h, elle attend ; cochée « urgente », elle part", () => {
    expect(part({ JOUR: "2", HEURE: "14" })).toBe(false);
    expect(part({ JOUR: "2", HEURE: "14", URGENCE: "true" })).toBe(true);
  });

  it("le soir, la nuit et le week-end, elle part", () => {
    expect(part({ JOUR: "2", HEURE: "19" })).toBe(true);
    expect(part({ JOUR: "5", HEURE: "07" })).toBe(true);
    expect(part({ JOUR: "6", HEURE: "11" })).toBe(true);
    expect(part({ JOUR: "7", HEURE: "15" })).toBe(true);
    // Les bornes : 8 h est déjà une heure de bureau, 18 h aussi.
    expect(part({ JOUR: "1", HEURE: "08" })).toBe(false);
    expect(part({ JOUR: "1", HEURE: "18" })).toBe(false);
  });

  it("un retour arrière part à toute heure : c'est une panne", () => {
    expect(part({ JOUR: "3", HEURE: "10", RETOUR: "abc1234" })).toBe(true);
  });

  it("le workflow passe par ce contrôle avant de livrer", () => {
    const bouton = readFileSync(".github/workflows/mise-en-production.yml", "utf8");
    expect(bouton).toMatch(/urgence:\s*\n\s*description:[^\n]*\n\s*type: boolean/);
    expect(bouton).toContain(`run: bash ${SCRIPT}`);
    expect(bouton).toMatch(/production:\s*\n\s*name: Production\s*\n\s*needs: horaires/);
  });
});

describe("une recette à la fois, et toujours la plus récente (incident du 26/11/2026)", () => {
  const recette = readFileSync(".github/workflows/deploiement.yml", "utf8");
  const bouton = readFileSync(".github/workflows/mise-en-production.yml", "utf8");
  /** La position d'un texte, qui doit exister : un test d'ordre sur -1 ne prouverait rien. */
  const position = (texte: string, cherche: string) => {
    const i = texte.indexOf(cherche);
    expect(i, cherche).toBeGreaterThan(-1);
    return i;
  };

  it("un seul déploiement de recette tourne : file d'attente, jamais d'annulation de celui qui livre", () => {
    expect(recette).toMatch(/concurrency:\n\s+group: deploiement-recette\n\s+cancel-in-progress: false/);
  });

  it("un commit dépassé s'arrête avant de construire, de garder son paquet, de livrer, et pendant la vérification", () => {
    // Les appels, pas le commentaire qui décrit la fonction (`depasse "<moment>"`).
    const controles = [...recette.matchAll(/depasse "([^"<]+)"/g)].map((m) => m[1]);
    expect(controles).toEqual(["avant la construction", "après la construction", "avant la livraison", "pendant la vérification"]);
    expect(position(recette, 'depasse "avant la livraison"')).toBeLessThan(position(recette, "name: Livrer la recette"));
    expect(position(recette, 'depasse "après la construction"')).toBeLessThan(position(recette, "name: Garder le paquet"));
    // Toute étape après le premier contrôle saute quand le commit est dépassé.
    const apres = recette.slice(position(recette, "- uses: actions/checkout@v4"), position(recette, "id: verification"));
    for (const condition of apres.match(/^\s+if: .*$/gm) ?? []) expect(condition).toContain("env.DEPASSE != 'oui'");
  });

  it("dépassé n'est pas un échec : le contrôle sort en succès, et le résumé le dit", () => {
    expect(recette).toMatch(/if depasse "pendant la vérification"; then exit 0; fi/);
    expect(recette).toMatch(/Dépassé/);
  });

  it("seul un déploiement qui a vu sa version répondre laisse le marqueur que la production cherche", () => {
    expect(recette).toMatch(/if: steps\.verification\.outputs\.verifiee == 'oui'\n(.*\n)*?\s+name: recette-verifiee-\$\{\{ env\.COMMIT \}\}/);
    expect(bouton).toMatch(/recette-verifiee-/);
    // L'ancien choix — « le paquet du dernier run vert » — ne revient pas.
    expect(bouton).not.toMatch(/select\(\.name \| startswith\("paquet-"\)\)/);
  });

  it("la production refuse de partir pendant une livraison de recette", () => {
    expect(bouton).toMatch(/deploiement\.yml\/runs\?status=\$etat/);
    expect(bouton).toMatch(/for etat in in_progress queued waiting pending requested/);
  });
});
