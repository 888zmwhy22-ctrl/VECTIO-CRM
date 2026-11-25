/**
 * =============================================================================
 *  Initialiser la production — une seule fois, le jour J
 * =============================================================================
 *  DÉCISION DU 25/11/2026 : la production démarre VIDE. La base réelle du Mac
 *  n'est pas copiée. Le jour J, la mise en production applique les migrations
 *  (qui posent les sociétés, l'agence VECTIO, les habilitations, les postes et
 *  les réglages de départ), puis cette commande :
 *
 *    1. vérifie qu'elle vise bien la base de PRODUCTION (marque
 *       VECTIO-BASE-REELLE ou rôle `crm_prod`) — jamais la recette, jamais
 *       une base de démonstration ;
 *    2. refuse si la base a déjà un utilisateur : on n'initialise qu'une fois ;
 *    3. vérifie les données de départ posées par les migrations ;
 *    4. crée le compte fondateur, comme `creer-fondateur`.
 *
 *  Aucune donnée de démonstration : `db:seed` reste refusé sur la production
 *  (`exigerBaseJetable`, règle 12).
 *
 *  Lancement, depuis le Mac, l'adresse de la production collée sans
 *  s'afficher (docs/EXPLOITATION.md, section 3, étape 12) :
 *
 *    read -rs DATABASE_URL && export DATABASE_URL && \
 *      npm run initialiser-production -- --email prenom.nom@exemple.fr \
 *                                        --prenom Prénom --nom Nom
 *
 *  Comme `creer-fondateur`, elle n'appelle pas `exigerBaseLocale` : elle existe
 *  pour écrire dans la base EN LIGNE, et la nomme avant d'écrire. Tout le
 *  discernement vit dans le service (`services/initialisation-production.ts`).
 * =============================================================================
 */

import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { db } from "../src/lib/db";
import { baseVisee, mentionneLaBaseReelle } from "../src/lib/garde-base-locale";
import { lireIdentiteDeLaBase } from "../src/lib/garde-base-reelle";
import { initialiserLaProduction } from "../src/lib/services/initialisation-production";

const AIDE = `
Initialise la base de PRODUCTION, une seule fois : vérifie les données de départ
posées par les migrations, puis crée le compte fondateur (COSMIC FOUNDER).

  --email <adresse>    Adresse Microsoft du fondateur (obligatoire)
  --prenom <prénom>    Obligatoire
  --nom <nom>          Obligatoire

Refuse sur toute base qui n'est pas la production, et sur toute base qui a déjà
un utilisateur. Procédure : docs/EXPLOITATION.md, section 3, étape 12.
`;

function lireArguments(arguments_: string[]): Record<string, string> {
  const lus: Record<string, string> = {};
  for (let index = 0; index < arguments_.length; index += 2) {
    const clef = arguments_[index];
    const valeur = arguments_[index + 1];
    if (!clef?.startsWith("--") || valeur === undefined || valeur.startsWith("--")) {
      throw new Error(`Arguments attendus : --email, --prenom, --nom, chacun suivi de sa valeur.`);
    }
    lus[clef.slice(2)] = valeur;
  }
  return lus;
}

async function confirmer(question: string): Promise<boolean> {
  const lecture = createInterface({ input: process.stdin, output: process.stdout });
  const reponse = await lecture.question(question);
  lecture.close();
  return reponse.trim().toLowerCase() === "oui";
}

async function main() {
  const brut = process.argv.slice(2);
  if (brut.length === 0 || brut.includes("--aide")) {
    console.log(AIDE);
    return;
  }
  const options = lireArguments(brut);

  const hote = baseVisee();
  console.log(`\nBase visée : ${hote}`);

  // LA PRODUCTION, ET ELLE SEULE : son rôle dans l'adresse, ou la marque que
  // le serveur rend. Une recette ou une démonstration n'ont rien à faire ici.
  const identite = await lireIdentiteDeLaBase(db);
  if (!mentionneLaBaseReelle(process.env.DATABASE_URL) && identite.nature !== "reelle") {
    throw new Error(
      "Cette base n'est pas la production (ni le rôle crm_prod, ni la marque VECTIO-BASE-REELLE). Rien n'a été écrit.",
    );
  }

  if (!process.stdin.isTTY) {
    throw new Error("Ce terminal ne permet pas de confirmer : lancez la commande dans un vrai terminal.");
  }
  if (!(await confirmer(`Initialiser la PRODUCTION sur ${hote} ? (tapez « oui ») `))) {
    console.log("\nAbandon. Rien n'a été écrit.\n");
    return;
  }

  const resultat = await initialiserLaProduction({
    email: options.email,
    prenom: options.prenom,
    nom: options.nom,
  });

  if (!resultat.succes) {
    console.error(`\n❌ ${resultat.message}\n`);
    for (const [champ, messages] of Object.entries(resultat.erreurs ?? {})) {
      console.error(`   ${champ} : ${messages.join(" ")}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log("\nDonnées de départ, posées par les migrations :");
  for (const controle of resultat.donnees.controles) {
    console.log(`  ✓ ${controle.libelle} : ${controle.detail}`);
  }
  const { utilisateur, habilitation, changements } = resultat.donnees.ouverture;
  console.log(
    `\n✅ Production initialisée : ${utilisateur.prenom} ${utilisateur.nom} <${utilisateur.email}> porte « ${habilitation} ».`,
  );
  console.log(`   ${changements} ligne(s) de journal écrite(s), origine « Installation ».`);
  console.log("   Connectez-vous avec ce compte Microsoft : la fiche s'y rattache d'elle-même.\n");
}

main()
  .catch((erreur) => {
    console.error(`\n❌ ${erreur instanceof Error ? erreur.message : erreur}\n`);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
