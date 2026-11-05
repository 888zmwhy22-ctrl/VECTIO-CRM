/**
 * =============================================================================
 *  La base réelle du poste ne se détruit pas — et les tests n'y touchent pas
 * =============================================================================
 *  Le Mac de Louis porte, à côté de la démo, la base RÉELLE qui sera
 *  restaurée dans Azure le jour J (`docs/EXPLOITATION.md`, section 2 quinquies).
 *  Ces tests prouvent trois choses :
 *
 *    1. l'ADRESSE seule suffit à refuser, sous toutes ses graphies ;
 *    2. le SERVEUR est interrogé, et sa marque l'emporte sur le nom ;
 *    3. les vraies commandes — `db:vider`, `db:reset`, `db:seed` — refusent,
 *       même avec `--force`, et chaque script qui efface appelle la garde.
 *
 *  Et la quatrième, qui justifie tout le reste : les tests eux-mêmes tournent
 *  sur leur propre base, jamais sur la démo ni sur la réelle.
 * =============================================================================
 */

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  BASE_REELLE,
  MARQUE_BASE_REELLE,
  exigerBaseLocale,
  mentionneLaBaseReelle,
  natureDeLaBase,
} from "@/lib/garde-base-locale";
import { exigerBaseJetable, lireIdentiteDeLaBase } from "@/lib/garde-base-reelle";
import { URL_BASE_TEST } from "./base-de-test.mjs";

const SERVEUR = new URL(URL_BASE_TEST);
/** L'adresse de la base réelle sur le serveur des tests. */
function adresse(chemin: string): string {
  return `${SERVEUR.protocol}//${SERVEUR.username}:${SERVEUR.password}@${SERVEUR.host}${chemin}`;
}

describe("Les tests ont leur propre base", () => {
  it("le serveur sert une base de test, jamais la démo ni la réelle", async () => {
    const identite = await lireIdentiteDeLaBase(db);
    expect(identite.nom.endsWith("_test")).toBe(true);
    expect(identite.nature).toBe("test");
    expect(mentionneLaBaseReelle(URL_BASE_TEST)).toBe(false);
    expect(process.env.DATABASE_URL).toBe(URL_BASE_TEST);
  });
});

describe("L'adresse suffit à refuser la base réelle", () => {
  const graphies = [
    adresse(`/${BASE_REELLE}`),
    // Le pilote PostgreSQL de Node prend `?db=` à la place du chemin.
    adresse(`/vectio_dev?db=${BASE_REELLE}`),
    // Un nom encodé est décodé avant la connexion.
    adresse("/vectio%5Freelle"),
    adresse("/VECTIO_REELLE"),
  ];

  it.each(graphies)("refusée : %s", (url) => {
    expect(mentionneLaBaseReelle(url)).toBe(true);
    expect(() => exigerBaseLocale("essai", url)).toThrow(/BASE RÉELLE/);
  });

  it("la démo et la base de test restent acceptées", () => {
    expect(() => exigerBaseLocale("essai", adresse("/vectio_dev"))).not.toThrow();
    expect(() => exigerBaseLocale("essai", URL_BASE_TEST)).not.toThrow();
  });

  it("la nature d'une base se lit d'abord à sa marque", () => {
    expect(natureDeLaBase("vectio_dev", null)).toBe("demo");
    expect(natureDeLaBase(BASE_REELLE, null)).toBe("reelle");
    // Une base réelle RENOMMÉE garde sa marque : elle reste réelle.
    expect(natureDeLaBase("vectio_renommee", MARQUE_BASE_REELLE)).toBe("reelle");
    expect(natureDeLaBase("vectio_test", null)).toBe("test");
  });
});

/**
 * Le cas que l'adresse ne voit pas : une base dont le nom est anodin, mais que
 * le serveur déclare réelle. On pose la marque sur la base de TEST le temps du
 * contrôle — c'est la seule base qu'un test a le droit de toucher — et on
 * l'enlève quoi qu'il arrive.
 */
async function avecLaMarque(controle: () => Promise<void>) {
  const nom = (await lireIdentiteDeLaBase(db)).nom;
  await db.$executeRawUnsafe(`COMMENT ON DATABASE "${nom}" IS '${MARQUE_BASE_REELLE}'`);
  try {
    await controle();
  } finally {
    await db.$executeRawUnsafe(`COMMENT ON DATABASE "${nom}" IS NULL`);
  }
}

describe("Le serveur est interrogé", () => {
  it("une base de test non marquée est jetable", async () => {
    await expect(exigerBaseJetable("essai", URL_BASE_TEST)).resolves.toBeUndefined();
  });

  it("une base marquée réelle est refusée, quel que soit son nom", async () => {
    await avecLaMarque(async () => {
      await expect(exigerBaseJetable("essai", URL_BASE_TEST)).rejects.toThrow(/BASE RÉELLE/);
    });
  });
});

/** Lance un vrai script du projet, comme `npm run` le ferait. */
function lancer(script: string, url: string, ...options: string[]) {
  const resultat = spawnSync(
    process.execPath,
    [path.resolve("node_modules/tsx/dist/cli.mjs"), script, ...options],
    { env: { ...process.env, DATABASE_URL: url }, encoding: "utf8", input: "" },
  );
  return { code: resultat.status, sortie: `${resultat.stdout}${resultat.stderr}` };
}

describe("Les commandes destructrices refusent la base réelle, même avec une option", () => {
  const commandes: [string, string[]][] = [
    ["scripts/vider-base.ts", ["--force"]],
    ["scripts/reinitialiser-base.ts", ["--force"]],
    ["prisma/seed.ts", []],
  ];

  it.each(commandes)("%s %s", (script, options) => {
    const { code, sortie } = lancer(script, adresse(`/${BASE_REELLE}`), ...options);
    expect(code).not.toBe(0);
    expect(sortie).toMatch(/BASE RÉELLE/);
  }, 30_000);

  it("db:vider --force refuse une base que SEUL le serveur déclare réelle", async () => {
    // Une fiche témoin : si la garde cédait, `db:vider` l'emporterait.
    await db.agence.create({ data: { nom: "Témoin de la garde" } });
    await avecLaMarque(async () => {
      const { code, sortie } = lancer("scripts/vider-base.ts", URL_BASE_TEST, "--force");
      expect(code).not.toBe(0);
      expect(sortie).toMatch(/BASE RÉELLE/);
    });
    expect(await db.agence.count({ where: { nom: "Témoin de la garde" } })).toBe(1);
  }, 30_000);
});

describe("Chaque script qui efface appelle la garde", () => {
  /**
   * Un script qui supprime des lignes, réinitialise une base ou recharge la
   * démonstration DOIT appeler `exigerBaseJetable`. Le test lit le code : un
   * script ajouté demain sans la garde le fait échouer, ce qu'aucune revue ne
   * garantirait.
   */
  const scripts = [
    ...readdirSync("scripts")
      .filter((nom) => nom.endsWith(".ts"))
      .map((nom) => path.join("scripts", nom)),
    "prisma/seed.ts",
  ];
  const destructeurs = scripts.filter((chemin) =>
    /deleteMany\(|"reset"|\.create\(|executerImport\(/.test(readFileSync(chemin, "utf8")),
  );

  it("la liste n'est pas vide (sinon le test ne prouverait rien)", () => {
    expect(destructeurs).toEqual(
      expect.arrayContaining(["scripts/vider-base.ts", "scripts/reinitialiser-base.ts", "prisma/seed.ts"]),
    );
  });

  it.each(destructeurs.filter((chemin) => chemin !== "scripts/creer-fondateur.ts"))(
    "%s appelle exigerBaseJetable",
    (chemin) => {
      const code = readFileSync(chemin, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code).toMatch(/await exigerBaseJetable\(/);
    },
  );
});
