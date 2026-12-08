/**
 * =============================================================================
 *  Non-régression de la table unique des coûts (point 7, 08/12/2026)
 * =============================================================================
 *  Réunir les quatre calculs du coût d'un consultant en un seul ne devait
 *  changer AUCUN chiffre affiché (décision de Louis). Ce script le prouve sur
 *  la base de démonstration, en deux temps :
 *
 *    npx tsx scripts/non-regression-couts.ts capturer <fichier.json>
 *      — AVANT la modification : le texte de chaque écran qui montre un coût
 *        ou une marge (fiches mission et consultant, espace Finance,
 *        prévisionnel, variable, objectifs), vu par le COSMIC FOUNDER et par
 *        un Business Manager ;
 *    npx tsx scripts/non-regression-couts.ts comparer <fichier.json>
 *      — APRÈS : les mêmes écrans, comparés ligne à ligne. Toute différence
 *        est nommée ; le script sort en échec s'il en trouve une.
 *
 *  Il ne vérifie aucune valeur en soi : il compare l'écran à lui-même, avant
 *  et après. Le serveur de développement doit tourner (`npm run dev`).
 *  Comme `test:ecrans`, il refuse une base qui n'est pas jetable : ouvrir le
 *  variable d'un autre écrit une trace au journal.
 * =============================================================================
 */

import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { creerClientPrisma } from "../src/lib/client-prisma";
import { exigerBaseJetable } from "../src/lib/garde-base-reelle";
import { encoderPrincipal } from "../src/lib/principal-client";

const db = creerClientPrisma();
const BASE = process.env.URL_ECRANS ?? "http://localhost:3000";
type Personne = { id: string; prenom: string; nom: string; email: string };

async function texteDe(chemin: string, personne: Personne): Promise<string> {
  const principal = encoderPrincipal({ oid: personne.id, email: personne.email, prenom: personne.prenom, nom: personne.nom });
  const reponse = await fetch(`${BASE}${chemin}`, {
    headers: { cookie: `vectio-principal=${encodeURIComponent(principal)}; vectio-entite=mistral`, "x-ms-client-principal": principal },
    redirect: "manual",
  });
  const html = await reponse.text();
  const debut = html.indexOf("<main");
  return `${reponse.status}\n${(debut >= 0 ? html.slice(debut) : html)
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;| | /g, " ")
    .split("\n")
    .map((ligne) => ligne.trim())
    .filter(Boolean)
    .join("\n")
    // LE JOURNAL DE LA FICHE change d'une capture à l'autre : ouvrir une fiche
    // qui montre un salaire y écrit une trace de consultation (règle 22).
    // On ne compare que ce qui précède sa carte et ce qui la suit.
    .replace(/Journal des modifications\n[\s\S]*?(?=\nRéclamations|\nDocuments|$)/, "Journal des modifications")}`;
}

async function ecrans(): Promise<{ chemin: string; personne: Personne }[]> {
  const ordre = { id: "asc" } as const;
  const [fondateur, bm] = await Promise.all([
    db.utilisateur.findFirst({ where: { actif: true, habilitation: { code: "COSMIC_FOUNDER" } }, orderBy: ordre }),
    db.utilisateur.findFirst({ where: { actif: true, habilitation: { code: "MANAGER" } }, orderBy: ordre }),
  ]);
  if (!fondateur || !bm) throw new Error("Il faut un COSMIC FOUNDER et un Business Manager dans la base de démonstration.");
  const [missions, consultants, personnes, societes] = await Promise.all([
    db.mission.findMany({ where: { archiveLe: null }, orderBy: ordre, select: { id: true } }),
    db.candidat.findMany({ where: { archiveLe: null, missions: { some: {} } }, orderBy: ordre, select: { id: true } }),
    db.utilisateur.findMany({ where: { actif: true }, orderBy: ordre, select: { id: true } }),
    db.societe.findMany({ orderBy: { code: "asc" }, select: { code: true } }),
  ]);
  const annee = new Date().getFullYear();
  const chemins = [
    ...missions.map((m) => `/missions/${m.id}`),
    ...consultants.map((c) => `/consultants/${c.id}`),
    ...["GROUPE", ...societes.map((s) => s.code)].flatMap((s) => [
      `/finance?societe=${s}&vue=MOIS&plage=12&fin=${annee}-12-15`,
      `/finance?societe=${s}&vue=ANNEE&plage=3&fin=${annee}-12-15`,
    ]),
    `/tableau-de-bord?onglet=finance&annee=${annee}`,
    `/tableau-de-bord?onglet=finance&annee=${annee - 1}`,
    "/tableau-de-bord?onglet=variable&vue=equipe",
    ...personnes.map((p) => `/tableau-de-bord?onglet=variable&personne=${p.id}`),
    "/pilotage/objectifs?periodicite=MOIS",
    "/pilotage/objectifs?periodicite=ANNEE",
  ];
  return [
    ...chemins.map((chemin) => ({ chemin, personne: fondateur })),
    ...[...missions.map((m) => `/missions/${m.id}`), ...consultants.map((c) => `/consultants/${c.id}`)].map((chemin) => ({ chemin, personne: bm })),
  ];
}

async function main() {
  await exigerBaseJetable("scripts/non-regression-couts.ts");
  const [mode, fichier] = process.argv.slice(2);
  if (!["capturer", "comparer"].includes(mode) || !fichier) {
    throw new Error("Usage : npx tsx scripts/non-regression-couts.ts capturer|comparer <fichier.json>");
  }
  const liste = await ecrans();
  const textes: Record<string, string> = {};
  for (const { chemin, personne } of liste) textes[`${personne.id} ${chemin}`] = await texteDe(chemin, personne);

  if (mode === "capturer") {
    writeFileSync(fichier, JSON.stringify(textes, null, 1));
    console.log(`${Object.keys(textes).length} écran(s) capturé(s) dans ${fichier}.`);
    return;
  }
  const avant = JSON.parse(readFileSync(fichier, "utf8")) as Record<string, string>;
  let differences = 0;
  for (const [cle, texte] of Object.entries(textes)) {
    if (avant[cle] === undefined) {
      console.log(`⚠️  ${cle} : absent de la capture.`);
      continue;
    }
    if (avant[cle] === texte) continue;
    differences++;
    const a = avant[cle].split("\n");
    const b = texte.split("\n");
    const i = a.findIndex((ligne, n) => ligne !== b[n]);
    console.log(`❌ ${cle}\n   avant : ${a.slice(i, i + 3).join(" | ")}\n   après : ${b.slice(i, i + 3).join(" | ")}`);
  }
  console.log(differences === 0 ? `✅ ${Object.keys(textes).length} écran(s) identiques.` : `❌ ${differences} écran(s) différent(s).`);
  if (differences > 0) process.exitCode = 1;
}

main()
  .catch((erreur) => {
    console.error(erreur);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
