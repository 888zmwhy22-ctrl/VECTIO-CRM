/**
 * =============================================================================
 *  Inspection d'un fichier à importer (prospection ou suivi des candidats)
 * =============================================================================
 *  Affiche les colonnes d'un fichier et la correspondance que le CRM en
 *  déduirait, SANS exposer les données personnelles qu'il contient.
 *
 *  Les colonnes identifiantes (nom, email, téléphone, profil LinkedIn) sont
 *  masquées : on n'en montre que la forme, suffisante pour valider le mapping.
 *
 *  Lancement :  npm run fichier:analyser -- "C:\chemin\vers\fichier.xlsx"
 *  Candidats :  npm run fichier:analyser -- "C:\chemin\suivi.xlsx" --candidats
 *
 *  Une colonne mal reconnue ? Ajoutez son intitulé aux `alias` du champ dans
 *  `src/lib/import/champs-importables.ts`, puis relancez : c'est fait pour.
 * =============================================================================
 */

import "dotenv/config";
import { lireFichier } from "../src/lib/import/lecteur-fichier";
import {
  proposerCorrespondance,
  champsDeLObjet,
} from "../src/lib/import/champs-importables";
import { normaliser } from "../src/lib/utils";

/** Colonnes dont le contenu ne doit jamais s'afficher en clair. */
const MOTS_SENSIBLES = [
  "name", "nom", "prenom", "first", "last", "email", "mail",
  "phone", "tel", "mobile", "linkedin", "profile", "url",
  // Un fichier de suivi des candidats en dit plus long sur la personne.
  "portable", "telephone", "salaire", "pretention", "tjm", "remuneration",
  "commentaire", "note", "remarque", "observation", "sejour", "autorisation",
];

function estSensible(enTete: string): boolean {
  const n = normaliser(enTete);
  return MOTS_SENSIBLES.some((mot) => n.includes(mot));
}

/** Remplace le contenu par une empreinte : longueur et nature apparente. */
function masquer(valeur: string): string {
  if (!valeur) return "(vide)";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valeur)) return "(email valide)";
  if (/^https?:\/\//i.test(valeur) || valeur.includes("linkedin.com")) return "(URL)";
  if (/^[+0-9 ().-]{6,}$/.test(valeur)) return "(numéro de téléphone)";
  return `(texte, ${valeur.length} caractères)`;
}

async function main() {
  const arguments_ = process.argv.slice(2);
  const objet = arguments_.includes("--candidats") ? "CANDIDAT" : "CONTACT";
  const chemin = arguments_.find((argument) => !argument.startsWith("--"));
  if (!chemin) {
    console.error('Usage : npm run fichier:analyser -- "chemin\\du\\fichier.xlsx" [--candidats]');
    process.exit(1);
  }

  const champs = champsDeLObjet(objet);
  const feuille = await lireFichier(chemin);
  const correspondance = proposerCorrespondance(feuille.enTetes, champs);

  console.log(`\nFichier      : ${chemin}`);
  console.log(`Import de    : ${objet === "CANDIDAT" ? "candidats" : "contacts"}`);
  console.log(`Colonnes     : ${feuille.enTetes.length}`);
  console.log(`Lignes       : ${feuille.lignes.length}\n`);
  console.log("─".repeat(100));
  console.log(
    "  #  COLONNE".padEnd(42) + "EXEMPLE".padEnd(28) + "CHAMP CRM DÉDUIT",
  );
  console.log("─".repeat(100));

  let reconnues = 0;

  feuille.enTetes.forEach((enTete, index) => {
    const cle = correspondance[index];
    const champ = champs.find((c) => c.cle === cle);
    if (cle) reconnues++;

    // Premier exemple non vide de la colonne.
    const exempleBrut =
      feuille.lignes.map((l) => l[index]).find((v) => v && v.trim() !== "") ?? "";
    const exemple = estSensible(enTete)
      ? masquer(exempleBrut)
      : exempleBrut.slice(0, 24) || "(vide)";

    const numero = String(index + 1).padStart(3);
    const colonne = `${numero}  ${enTete}`.padEnd(42).slice(0, 42);
    const apercu = exemple.padEnd(28).slice(0, 28);
    const cible = champ ? `${champ.libelle} [${champ.groupe}]` : "— non reconnue —";

    console.log(`${colonne}${apercu}${cible}`);
  });

  console.log("─".repeat(100));
  console.log(
    `\n${reconnues}/${feuille.enTetes.length} colonnes reconnues automatiquement.\n`,
  );

  const nonReconnues = feuille.enTetes.filter((_, i) => !correspondance[i]);
  if (nonReconnues.length > 0) {
    console.log("Colonnes non reconnues (à arbitrer) :");
    for (const c of nonReconnues) console.log(`  · ${c}`);
    console.log();
  }
}

main().catch((erreur) => {
  console.error("Échec de l'analyse :", erreur);
  process.exit(1);
});
