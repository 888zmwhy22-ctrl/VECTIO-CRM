/**
 * =============================================================================
 *  Les deux bases du poste : la démo et la réelle
 * =============================================================================
 *  Le Mac de Louis porte deux bases dans le même conteneur PostgreSQL :
 *
 *    - `vectio_dev`    — la DÉMO : le jeu de démonstration, qu'on peut vider,
 *                        recharger, abîmer. C'est celle des autres postes.
 *    - `vectio_reelle` — la RÉELLE : les vraies données saisies avant la mise
 *                        en ligne, restaurées dans Azure le jour J. Aucune
 *                        commande destructrice ne l'accepte (règle 12).
 *
 *  Lancement :
 *    npm run base                  quelle base est active, et ce qu'elle contient
 *    npm run base:demo             travailler sur la démo
 *    npm run base:reelle           travailler sur la base réelle
 *    npm run base:creer-reelle     créer la base réelle (une fois, sur UN poste)
 *    npm run db:mettre-a-jour      appliquer les nouvelles migrations aux deux
 *
 *  BASCULER, C'EST RÉÉCRIRE UNE LIGNE DU `.env` — `DATABASE_URL`, et avec elle
 *  `DOSSIER_DOCUMENTS` : les CV déposés sur la base réelle ne doivent pas se
 *  mêler à ceux de la démo, ni disparaître avec eux. Rien d'autre ne change :
 *  le code ignore toujours sur quelle base il tourne (règle 13), seul le
 *  bandeau en bas de l'écran le dit.
 *
 *  ⚠️ APRÈS UNE BASCULE, RELANCER `npm run dev`. L'application garde sa
 *  connexion ouverte d'un rechargement à l'autre (`src/lib/db.ts`) : sans
 *  redémarrage, elle continuerait d'écrire dans l'ANCIENNE base. Le bandeau,
 *  lui, interroge la connexion réelle — il dit donc la vérité dans les deux cas.
 * =============================================================================
 */

import "dotenv/config";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { creerClientPrisma } from "../src/lib/client-prisma";
import {
  BASE_DEMO,
  BASE_REELLE,
  MARQUE_BASE_REELLE,
  estBaseLocale,
} from "../src/lib/garde-base-locale";
import { lireIdentiteDeLaBase } from "../src/lib/garde-base-reelle";

const FICHIER_ENV = path.resolve(".env");

/** Où vont les documents de chaque base (stockage local, `.gitignore`). */
const DOSSIERS_DOCUMENTS: Record<string, string> = {
  [BASE_DEMO]: ".documents",
  [BASE_REELLE]: ".documents-reelle",
};

/**
 * L'adresse d'une autre base du MÊME serveur : mêmes hôte, port et
 * identifiants que l'adresse active, autre nom. Les paramètres d'adresse sont
 * retirés — un `?db=` resté là l'emporterait sur le nom (voir
 * `mentionneLaBaseReelle`).
 */
function adresseDe(nom: string): string {
  const actuelle = process.env.DATABASE_URL;
  if (!actuelle || !estBaseLocale(actuelle)) {
    throw new Error(
      "La base active n'est pas sur ce poste : les bases démo et réelle n'existent qu'en local.",
    );
  }
  const url = new URL(actuelle);
  url.pathname = `/${nom}`;
  url.search = "";
  return url.toString();
}

/** Réécrit une variable du `.env`, ou l'ajoute à la fin si elle n'y est pas. */
function ecrireVariable(contenu: string, nom: string, valeur: string): string {
  const ligne = `${nom}="${valeur}"`;
  const motif = new RegExp(`^${nom}=.*$`, "m");
  return motif.test(contenu) ? contenu.replace(motif, ligne) : `${contenu.trimEnd()}\n${ligne}\n`;
}

/** Identité de la base, ou `null` si elle n'existe pas encore. */
async function identite(url: string) {
  const client = creerClientPrisma(url);
  try {
    return await lireIdentiteDeLaBase(client);
  } catch (erreur) {
    // 3D000 : « la base n'existe pas ». Toute autre erreur (Docker éteint,
    // mot de passe) doit remonter telle quelle, pas passer pour une absence.
    if (String(erreur).includes("3D000") || String(erreur).includes("does not exist")) return null;
    throw erreur;
  } finally {
    await client.$disconnect();
  }
}

/**
 * `prisma migrate deploy` : AJOUTE les migrations manquantes, n'efface rien.
 * C'est la seule commande de migration que `prisma.config.ts` laisse passer
 * sur la base réelle, et la même que le déploiement en ligne.
 */
function appliquerMigrations(url: string) {
  execFileSync(
    process.execPath,
    [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" },
  );
}

async function compter(url: string): Promise<string> {
  const client = creerClientPrisma(url);
  try {
    const [utilisateurs, comptes, contacts, besoins] = await Promise.all([
      client.utilisateur.count(),
      client.compte.count(),
      client.contact.count(),
      client.besoin.count(),
    ]);
    return `${utilisateurs} utilisateur(s), ${comptes} compte(s), ${contacts} contact(s), ${besoins} besoin(s)`;
  } catch {
    return "structure absente ou incomplète (npm run db:mettre-a-jour)";
  } finally {
    await client.$disconnect();
  }
}

async function etat() {
  const active = await identite(process.env.DATABASE_URL!);
  if (!active) {
    console.log("\nLa base désignée par le .env n'existe pas.\n");
    return;
  }
  const libelle =
    active.nature === "reelle" ? "BASE RÉELLE" : active.nature === "demo" ? "base démo" : active.nom;
  console.log(`\nBase active : ${libelle} (${active.nom})`);
  console.log(`  ${await compter(process.env.DATABASE_URL!)}`);
  console.log(`  documents : ${process.env.DOSSIER_DOCUMENTS ?? ".documents"}`);

  const reelle = await identite(adresseDe(BASE_REELLE));
  if (!reelle) console.log(`\nLa base réelle n'existe pas encore : npm run base:creer-reelle`);
  console.log();
}

async function basculer(nom: string) {
  const url = adresseDe(nom);
  const cible = await identite(url);
  if (!cible) {
    throw new Error(
      nom === BASE_REELLE
        ? "La base réelle n'existe pas sur ce poste. Pour la créer (une seule fois, sur un seul poste) :\n  npm run base:creer-reelle"
        : `La base ${nom} n'existe pas. Démarrez la base locale : npm run db:local`,
    );
  }
  // Une base nommée `vectio_reelle` mais sans sa marque a été recréée à la main,
  // hors de `base:creer-reelle` : on la marque plutôt que de la laisser
  // dépendre de son seul nom.
  if (nom === BASE_REELLE && cible.commentaire !== MARQUE_BASE_REELLE) await marquer(url);

  // La base réelle reçoit les migrations à chaque bascule : on n'ouvre jamais
  // l'application sur une structure en retard sur le code.
  if (nom === BASE_REELLE) appliquerMigrations(url);

  let contenu = readFileSync(FICHIER_ENV, "utf8");
  contenu = ecrireVariable(contenu, "DATABASE_URL", url);
  contenu = ecrireVariable(contenu, "DOSSIER_DOCUMENTS", DOSSIERS_DOCUMENTS[nom]);
  writeFileSync(FICHIER_ENV, contenu);

  console.log(
    `\n✅ Base active : ${nom === BASE_REELLE ? "BASE RÉELLE" : "base démo"} (${nom}).`,
  );
  console.log(`   ${await compter(url)}`);
  console.log("\n   ⚠️  Relancez npm run dev (Ctrl+C, puis npm run dev) : sans cela,");
  console.log("       l'application reste branchée sur l'ancienne base.\n");
}

async function marquer(url: string) {
  const client = creerClientPrisma(adresseDe("postgres"));
  try {
    const nom = new URL(url).pathname.slice(1);
    await client.$executeRawUnsafe(`COMMENT ON DATABASE "${nom}" IS '${MARQUE_BASE_REELLE}'`);
  } finally {
    await client.$disconnect();
  }
}

/**
 * Crée la base réelle, la marque, puis lui applique les migrations.
 * IDEMPOTENTE, comme toute commande d'installation : relancée, elle ne fait
 * que vérifier. Elle ne vide jamais une base existante.
 */
async function creerReelle() {
  const url = adresseDe(BASE_REELLE);
  const existante = await identite(url);
  if (existante) {
    console.log("\nLa base réelle existe déjà : rien n'est recréé.");
  } else {
    const client = creerClientPrisma(adresseDe("postgres"));
    try {
      await client.$executeRawUnsafe(`CREATE DATABASE "${BASE_REELLE}"`);
    } finally {
      await client.$disconnect();
    }
    console.log(`\n✅ Base ${BASE_REELLE} créée.`);
  }
  await marquer(url);
  appliquerMigrations(url);
  console.log("\nPour l'utiliser :  npm run base:reelle");
  console.log("Puis, la première fois, ouvrez votre accès :  npm run creer-fondateur -- --email … --prenom … --nom …\n");
}

/** Les deux bases à jour du code, sans rien effacer ni recharger. */
async function mettreAJour() {
  for (const nom of [BASE_DEMO, BASE_REELLE]) {
    const url = adresseDe(nom);
    if (!(await identite(url))) {
      console.log(`\n${nom} : absente sur ce poste, ignorée.`);
      continue;
    }
    console.log(`\n${nom} :`);
    appliquerMigrations(url);
  }
  execFileSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "generate"], {
    stdio: "inherit",
  });
  console.log("\n✅ Bases à jour. Relancez npm run dev s'il tournait.\n");
}

const COMMANDES: Record<string, () => Promise<void>> = {
  etat,
  demo: () => basculer(BASE_DEMO),
  reelle: () => basculer(BASE_REELLE),
  "creer-reelle": creerReelle,
  "mettre-a-jour": mettreAJour,
};

const commande = COMMANDES[process.argv[2] ?? "etat"];
if (!commande) {
  console.error(`Commande inconnue. Possibles : ${Object.keys(COMMANDES).join(", ")}`);
  process.exit(1);
}
commande().catch((erreur) => {
  console.error(`\n❌ ${erreur instanceof Error ? erreur.message : erreur}\n`);
  process.exit(1);
});
