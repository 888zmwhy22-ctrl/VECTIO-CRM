/**
 * =============================================================================
 *  Test de bout en bout du moteur d'import
 * =============================================================================
 *  Fabrique un fichier Excel imitant un export Evaboot enrichi par FullEnrich,
 *  puis le fait passer par toute la chaîne : lecture, détection automatique des
 *  colonnes, import, dédoublonnage.
 *
 *  Le fichier contient volontairement des cas tordus, ceux qui cassent les
 *  imports en production :
 *    - deux lignes pour la MÊME personne (doublon d'email) ;
 *    - deux graphies de la même entreprise (« Société Générale » / « SOCIETE GENERALE ») ;
 *    - une ligne sans nom ni prénom ;
 *    - un email manifestement invalide ;
 *    - une colonne « Company Linkedin Url » ET une colonne « Linkedin Url »,
 *      le piège classique de la détection automatique.
 *
 *  Lancement :  npm run test:import
 * =============================================================================
 */

import "dotenv/config";
import path from "node:path";
import { mkdir, rm } from "node:fs/promises";
import ExcelJS from "exceljs";
import { habilitationInitiale } from "../src/lib/habilitations-initiales";
import { creerClientPrisma } from "../src/lib/client-prisma";
import { exigerBaseJetable } from "../src/lib/garde-base-reelle";
import { proposerCorrespondance } from "../src/lib/import/champs-importables";
import { lireFichier } from "../src/lib/import/lecteur-fichier";
import { executerImport } from "../src/lib/import/moteur-import";

const db = creerClientPrisma();

/**
 * Contexte d'écriture du test : aucun auteur (le test ne se connecte pas),
 * origine « Import » comme un vrai import. Les lignes de journal qu'il produit
 * sont effacées au nettoyage, avec les fiches qu'il a créées.
 */
// `role: "ADMIN"` : le test exerce le moteur d'import, pas les droits. Les
// droits ont leurs propres tests (`tests/services/droits.test.ts`).
const CONTEXTE_TEST = {
  utilisateurId: null,
  habilitation: {
    id: null,
    nom: "COSMIC FOUNDER",
    permissions: new Set(habilitationInitiale("COSMIC_FOUNDER").permissions),
    portee: "GROUPE",
  },
  // Le test exerce le moteur, pas le cloisonnement : il voit tout le groupe.
  societes: { codes: [], toutLeGroupe: true },
  entite: "mistral",
  origine: "IMPORT",
} as const;

const DOSSIER_TEST = path.join(process.cwd(), ".test-import");
const CHEMIN_FICHIER = path.join(DOSSIER_TEST, "evaboot-demo.xlsx");

/** En-têtes tels qu'Evaboot + FullEnrich les produisent réellement. */
const EN_TETES = [
  "First Name",
  "Last Name",
  "Job Title",
  "Company",
  "Company Website",
  "Company Linkedin Url",
  "Linkedin Url",
  "Industry",
  "Company Size",
  "Location",
  "Work Email",
  "Mobile Phone",
];

const LIGNES = [
  ["Camille", "Rivière", "Chief Data Officer", "Société Générale", "societegenerale.com", "linkedin.com/company/societegenerale", "linkedin.com/in/camille-riviere", "Banque", "10001+", "Paris", "camille.riviere@sg-test.example", "+33 6 11 11 11 11"],
  ["Hugo", "Lemoine", "VP Engineering", "SOCIETE GENERALE", "societegenerale.com", "linkedin.com/company/societegenerale", "linkedin.com/in/hugo-lemoine", "Banque", "10001+", "Paris", "hugo.lemoine@sg-test.example", "+33 6 22 22 22 22"],
  // Doublon strict de Camille : même email, mais avec un poste différent.
  ["Camille", "Rivière", "CDO Groupe", "Société Générale", "", "", "", "", "", "", "camille.riviere@sg-test.example", ""],
  ["Léa", "Fontaine", "Head of Data Platform", "Decathlon", "decathlon.fr", "linkedin.com/company/decathlon", "linkedin.com/in/lea-fontaine", "Distribution", "10001+", "Lille", "lea.fontaine@dkt-test.example", "+33 6 33 33 33 33"],
  ["Malik", "Bouchard", "Data Engineer", "Decathlon", "decathlon.fr", "", "linkedin.com/in/malik-bouchard", "Distribution", "10001+", "Lille", "malik.bouchard@dkt-test.example", ""],
  // Ligne sans identité : doit être ignorée proprement.
  ["", "", "Stagiaire", "Decathlon", "", "", "", "", "", "", "", ""],
  // Email invalide : doit être écarté sans faire échouer la ligne.
  ["Sophie", "Nadeau", "DSI", "Michelin", "michelin.com", "", "linkedin.com/in/sophie-nadeau", "Industrie", "10001+", "Clermont-Ferrand", "pas-un-email", "+33 6 44 44 44 44"],
];

async function fabriquerFichier() {
  await mkdir(DOSSIER_TEST, { recursive: true });
  const classeur = new ExcelJS.Workbook();
  const feuille = classeur.addWorksheet("Leads");
  feuille.addRow(EN_TETES);
  for (const ligne of LIGNES) feuille.addRow(ligne);
  await classeur.xlsx.writeFile(CHEMIN_FICHIER);
}

function afficherTitre(titre: string) {
  console.log(`\n${"─".repeat(72)}\n  ${titre}\n${"─".repeat(72)}`);
}

async function main() {
  // Le test écrit de vraies fiches avant de les reprendre : il reste cantonné
  // à une base jetable, pour ne jamais semer de contacts de test en ligne ni
  // dans la base réelle du poste.
  await exigerBaseJetable("npm run test:import");

  await fabriquerFichier();

  // ---------------------------------------------------------------------------
  //  1. Lecture + détection automatique
  // ---------------------------------------------------------------------------
  afficherTitre("1. Détection automatique des colonnes");

  const feuille = await lireFichier(CHEMIN_FICHIER);
  const correspondance = proposerCorrespondance(feuille.enTetes);

  for (const [index, enTete] of feuille.enTetes.entries()) {
    const cible = correspondance[index] ?? "— ignorée —";
    console.log(`  ${enTete.padEnd(24)} → ${cible}`);
  }

  // Le piège à vérifier absolument : les deux colonnes LinkedIn doivent aller
  // à deux endroits DIFFÉRENTS.
  const linkedinEntreprise = correspondance[EN_TETES.indexOf("Company Linkedin Url")];
  const linkedinPersonne = correspondance[EN_TETES.indexOf("Linkedin Url")];
  const piegeEvite =
    linkedinEntreprise === "compte.linkedinUrl" && linkedinPersonne === "linkedinUrl";
  console.log(
    `\n  Piège « Company Linkedin Url » vs « Linkedin Url » : ${piegeEvite ? "✅ évité" : "❌ ÉCHEC"}`,
  );

  // ---------------------------------------------------------------------------
  //  2. Import
  // ---------------------------------------------------------------------------
  afficherTitre("2. Exécution de l'import");

  const batch = await db.importBatch.create({
    data: { nomFichier: "evaboot-demo.xlsx", tailleOctets: 0, statut: "EN_COURS" },
    select: { id: true },
  });

  const resultat = await executerImport({
    batchId: batch.id,
    lignes: feuille.lignes,
    correspondance,
    contexte: CONTEXTE_TEST,
  });

  console.log(`  Lignes lues          : ${resultat.lignesTotal}`);
  console.log(`  Contacts créés       : ${resultat.contactsCrees}`);
  console.log(`  Contacts complétés   : ${resultat.contactsMaj}`);
  console.log(`  Entreprises créées   : ${resultat.comptesCrees}`);
  console.log(`  Lignes ignorées      : ${resultat.lignesIgnorees}`);
  if (resultat.erreurs.length > 0) {
    console.log("\n  Détail des lignes écartées :");
    for (const erreur of resultat.erreurs) {
      console.log(`    ligne ${erreur.ligne} → ${erreur.motif}`);
    }
  }

  // ---------------------------------------------------------------------------
  //  3. Réimport du MÊME fichier
  // ---------------------------------------------------------------------------
  //  C'est le scénario réel : on relance une recherche Sales Navigator un mois
  //  plus tard et le fichier se recoupe largement avec le précédent. Rien ne
  //  doit être dupliqué, ni côté contacts ni côté entreprises.
  afficherTitre("3. Réimport du même fichier (test anti-doublon inter-imports)");

  const batch2 = await db.importBatch.create({
    data: { nomFichier: "evaboot-demo.xlsx", tailleOctets: 0, statut: "EN_COURS" },
    select: { id: true },
  });

  const resultat2 = await executerImport({
    batchId: batch2.id,
    lignes: feuille.lignes,
    correspondance,
    contexte: CONTEXTE_TEST,
  });

  console.log(`  Contacts créés       : ${resultat2.contactsCrees}  (attendu : 0)`);
  console.log(`  Contacts complétés   : ${resultat2.contactsMaj}`);
  console.log(`  Entreprises créées   : ${resultat2.comptesCrees}  (attendu : 0)`);

  // ---------------------------------------------------------------------------
  //  4. Vérifications
  // ---------------------------------------------------------------------------
  afficherTitre("4. Vérifications");

  const verifications: { intitule: string; ok: boolean; detail: string }[] = [];

  // Dédoublonnage entreprise : « Société Générale » et « SOCIETE GENERALE »
  // ne doivent former qu'UNE seule fiche.
  const comptesSg = await db.compte.findMany({
    where: { nom: { contains: "G" } },
    select: { nom: true },
  });
  const nbSg = comptesSg.filter((c) =>
    c.nom.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes("societe generale"),
  ).length;
  verifications.push({
    intitule: "Dédoublonnage entreprise (2 graphies → 1 fiche)",
    ok: nbSg === 1,
    detail: `${nbSg} fiche(s) « Société Générale »`,
  });

  // Dédoublonnage contact : Camille apparaît 2 fois dans le fichier.
  const camilles = await db.contact.count({
    where: { email: "camille.riviere@sg-test.example" },
  });
  verifications.push({
    intitule: "Dédoublonnage contact (2 lignes, même email → 1 fiche)",
    ok: camilles === 1,
    detail: `${camilles} fiche(s)`,
  });

  // Non-écrasement : le poste de la 1re ligne doit avoir été conservé.
  const camille = await db.contact.findUnique({
    where: { email: "camille.riviere@sg-test.example" },
    select: { intitulePoste: true, seniorite: true, linkedinUrl: true, compte: { select: { nom: true, linkedinUrl: true } } },
  });
  verifications.push({
    intitule: "Non-écrasement (le poste initial est conservé)",
    ok: camille?.intitulePoste === "Chief Data Officer",
    detail: `poste = « ${camille?.intitulePoste} »`,
  });

  // Séniorité déduite du titre, faute de colonne dédiée.
  verifications.push({
    intitule: "Séniorité déduite de l'intitulé de poste",
    ok: camille?.seniorite === "C_LEVEL",
    detail: `« Chief Data Officer » → ${camille?.seniorite}`,
  });

  // Les deux URL LinkedIn ne doivent pas s'être mélangées.
  verifications.push({
    intitule: "URL LinkedIn personne ≠ URL LinkedIn entreprise",
    ok:
      camille?.linkedinUrl === "https://linkedin.com/in/camille-riviere" &&
      camille?.compte?.linkedinUrl === "https://linkedin.com/company/societegenerale",
    detail: `personne = ${camille?.linkedinUrl} | entreprise = ${camille?.compte?.linkedinUrl}`,
  });

  // Email invalide écarté, mais contact tout de même créé.
  const sophie = await db.contact.findFirst({
    where: { nom: "Nadeau" },
    select: { email: true, mobile: true },
  });
  verifications.push({
    intitule: "Email invalide écarté, contact conservé",
    ok: sophie !== null && sophie.email === null,
    detail: `email = ${sophie?.email} | mobile = ${sophie?.mobile}`,
  });

  // Ligne sans identité ignorée.
  verifications.push({
    intitule: "Ligne sans prénom ni nom ignorée",
    ok: resultat.lignesIgnorees === 1,
    detail: `${resultat.lignesIgnorees} ligne(s) ignorée(s)`,
  });

  // Réimport : aucune création en double.
  verifications.push({
    intitule: "Réimport — aucun contact dupliqué",
    ok: resultat2.contactsCrees === 0,
    detail: `${resultat2.contactsCrees} contact(s) créé(s) au 2e passage`,
  });
  verifications.push({
    intitule: "Réimport — aucune entreprise dupliquée",
    ok: resultat2.comptesCrees === 0,
    detail: `${resultat2.comptesCrees} entreprise(s) créée(s) au 2e passage`,
  });

  console.log();
  let echecs = 0;
  for (const v of verifications) {
    if (!v.ok) echecs++;
    console.log(`  ${v.ok ? "✅" : "❌"} ${v.intitule}`);
    console.log(`     ${v.detail}`);
  }

  // ---------------------------------------------------------------------------
  //  5. Nettoyage : on retire tout ce que ce test a introduit
  // ---------------------------------------------------------------------------
  const filtreContactsTest = { importBatchId: { in: [batch.id, batch2.id] } };
  const filtreComptesTest = {
    nom: { in: ["Société Générale", "SOCIETE GENERALE", "Decathlon", "Michelin"] },
  };
  const [contactsTest, comptesTest] = await Promise.all([
    db.contact.findMany({ where: filtreContactsTest, select: { id: true } }),
    db.compte.findMany({ where: filtreComptesTest, select: { id: true } }),
  ]);

  // Les lignes de journal de ces fiches de test partent avec elles : sinon,
  // chaque lancement laisserait des traces orphelines dans la base.
  await db.journalModification.deleteMany({
    where: { objetId: { in: [...contactsTest, ...comptesTest].map((fiche) => fiche.id) } },
  });
  await db.liberationReservation.deleteMany({ where: { contact: filtreContactsTest } });
  await db.contactSociete.deleteMany({ where: { contact: filtreContactsTest } });
  await db.contact.deleteMany({ where: filtreContactsTest });
  await db.importBatch.deleteMany({ where: { id: { in: [batch.id, batch2.id] } } });
  await db.compte.deleteMany({ where: filtreComptesTest });
  await rm(DOSSIER_TEST, { recursive: true, force: true });

  console.log(
    `\n${"═".repeat(72)}\n  ${echecs === 0 ? "✅ TOUS LES CONTRÔLES SONT PASSÉS" : `❌ ${echecs} CONTRÔLE(S) EN ÉCHEC`}\n${"═".repeat(72)}\n`,
  );

  process.exit(echecs === 0 ? 0 : 1);
}

main()
  .catch(async (erreur) => {
    console.error("❌ Le test a planté :", erreur);
    await rm(DOSSIER_TEST, { recursive: true, force: true });
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
