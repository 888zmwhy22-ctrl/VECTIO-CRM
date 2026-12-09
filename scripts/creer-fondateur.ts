/**
 * =============================================================================
 *  Ouvrir le premier accès au CRM
 * =============================================================================
 *  LA COMMANDE QU'ON LANCE UNE FOIS DANS LA VIE D'UNE BASE. Depuis le lot 8,
 *  l'accès se donne sur invitation : une base fraîchement migrée n'a aucun
 *  utilisateur, donc personne pour inviter le premier. Cette commande crée ce
 *  premier accès — et refuse dès qu'il y en a un.
 *
 *  Lancement :
 *
 *    npm run creer-fondateur -- --email prenom.nom@exemple.fr \
 *                               --prenom Prénom --nom Nom
 *
 *  Réouverture, quand plus personne ne peut entrer (voir docs/EXPLOITATION.md) :
 *
 *    npm run creer-fondateur -- --email prenom.nom@exemple.fr --rouvrir
 *    npm run creer-fondateur -- --email nouvelle@exemple.fr --rouvrir \
 *                               --ancienne-adresse ancienne@exemple.fr
 *
 *  Le compte créateur (09/12/2026, docs/EXPLOITATION.md, section 5) :
 *
 *    npm run creer-fondateur -- --email prenom.nom@exemple.fr --marquer-createur
 *    npm run creer-fondateur -- --email prenom.nom@exemple.fr --lever-protection
 *    npm run creer-fondateur -- --email perdu@exemple.fr --desactiver-createur
 *
 *  ELLE N'EST PAS GARDÉE PAR `exigerBaseLocale`, et c'est le seul script du
 *  dépôt dans ce cas (règle 12). Les trois autres détruisent des données, donc
 *  n'ont rien à faire ailleurs que sur le poste ; celle-ci existe précisément
 *  pour ouvrir la base EN LIGNE le jour de la mise en service. À la place, elle
 *  nomme la base visée avant d'écrire — l'hôte, jamais l'URL, qui porte le mot
 *  de passe — et demande confirmation quand cette base n'est pas le poste.
 *
 *  Tout le discernement vit dans le service (`src/lib/services/premier-acces.ts`,
 *  règle 7) : ce fichier lit des arguments, affiche des phrases, et rien de plus.
 * =============================================================================
 */

import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { db } from "../src/lib/db";
import { baseVisee, estBaseLocale } from "../src/lib/garde-base-locale";
import { gererLeCompteCreateurEnBase, ouvrirLePremierAcces } from "../src/lib/services/premier-acces";

const AIDE = `
Ouvre le premier accès au CRM — l'habilitation COSMIC FOUNDER, rattachée au Groupe.

  --email <adresse>              Adresse Microsoft de la personne (obligatoire)
  --prenom <prénom>              Obligatoire pour créer une fiche
  --nom <nom>                    Obligatoire pour créer une fiche
  --rouvrir                      Autorise l'écriture sur une fiche existante
  --ancienne-adresse <adresse>   Fiche à retrouver quand son adresse a changé
  --force                        Ne pas demander confirmation sur une base en ligne

Le compte créateur (une seule de ces options, avec --email) :
  --marquer-createur             Pose la marque de créateur (COSMIC FOUNDER actif)
  --lever-protection             Lève la protection du compte créateur
  --desactiver-createur          Désactive le compte créateur PERDU et lève sa protection

Relancer la commande à l'identique ne touche à rien : elle le dit et s'arrête.
Procédure complète : docs/EXPLOITATION.md
`;

/**
 * Lecture des arguments, volontairement bête : `--clef valeur`, et des
 * drapeaux sans valeur. Pas de dépendance, pas d'abréviations — une commande
 * lancée une fois par base n'a pas besoin d'être rapide à taper, elle a besoin
 * d'être relisible dans un historique de terminal six mois plus tard.
 */
function lireArguments(arguments_: string[]): Record<string, string | boolean> {
  const DRAPEAUX = new Set([
    "rouvrir",
    "force",
    "aide",
    "marquer-createur",
    "lever-protection",
    "desactiver-createur",
  ]);
  const lus: Record<string, string | boolean> = {};

  for (let index = 0; index < arguments_.length; index += 1) {
    const brut = arguments_[index];
    if (!brut.startsWith("--")) {
      throw new Error(`Argument inattendu : ${brut}`);
    }
    const clef = brut.slice(2);
    if (DRAPEAUX.has(clef)) {
      lus[clef] = true;
      continue;
    }
    const valeur = arguments_[index + 1];
    if (valeur === undefined || valeur.startsWith("--")) {
      throw new Error(`L'option --${clef} attend une valeur.`);
    }
    lus[clef] = valeur;
    index += 1;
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
  const options = lireArguments(process.argv.slice(2));

  if (options.aide || Object.keys(options).length === 0) {
    console.log(AIDE);
    return;
  }

  const hote = baseVisee();
  console.log(`\nBase visée : ${hote}`);

  // UNE BASE EN LIGNE SE REGARDE AVANT QU'ON Y ÉCRIVE. Rien n'est détruit ici,
  // mais une fiche créée ne se supprime pas (règle 8) : une adresse mal tapée
  // laisserait un compte désactivé pour toujours dans l'annuaire du CRM.
  if (!estBaseLocale()) {
    if (!options.force) {
      if (!process.stdin.isTTY) {
        throw new Error(
          "Cette base n'est pas sur ce poste et le terminal ne permet pas de confirmer : relancez avec --force si c'est bien la base voulue.",
        );
      }
      const accepte = await confirmer(
        `Cette base n'est pas sur ce poste. Ouvrir un accès sur ${hote} ? (tapez « oui ») `,
      );
      if (!accepte) {
        console.log("\nAbandon. Rien n'a été écrit.\n");
        return;
      }
    }
  }

  // LE COMPTE CRÉATEUR : une opération à part, qui n'ouvre aucun accès.
  const gestes = (
    [
      ["marquer-createur", "MARQUER"],
      ["lever-protection", "LEVER"],
      ["desactiver-createur", "DESACTIVER"],
    ] as const
  ).filter(([option]) => options[option] === true);
  if (gestes.length > 1) {
    throw new Error("Une seule opération sur le compte créateur à la fois.");
  }
  if (gestes.length === 1) {
    const geste = await gererLeCompteCreateurEnBase({ email: options.email, operation: gestes[0][1] });
    if (!geste.succes) {
      console.error(`\n❌ ${geste.message}\n`);
      process.exitCode = 1;
      return;
    }
    const { operation, utilisateur, changements } = geste.donnees;
    const qui = `${utilisateur.prenom} ${utilisateur.nom} <${utilisateur.email}>`;
    const phrases = {
      MARQUE: `✅ ${qui} est désormais le compte créateur du CRM, protégé.`,
      PROTECTION_LEVEE: `✅ La protection de créateur de ${qui} est levée.`,
      DESACTIVE: `✅ Le compte créateur ${qui} est désactivé, et sa protection levée.`,
      DEJA_FAIT: `✅ Rien à faire pour ${qui} : c'était déjà le cas.`,
    } as const;
    console.log(`\n${phrases[operation]}`);
    if (changements > 0) console.log(`   ${changements} ligne(s) de journal écrite(s), origine « Installation ».`);
    console.log();
    return;
  }

  const resultat = await ouvrirLePremierAcces({
    email: options.email,
    prenom: options.prenom,
    nom: options.nom,
    rouvrir: options.rouvrir === true,
    ancienneAdresse: options["ancienne-adresse"],
  });

  if (!resultat.succes) {
    // Le message du service suffit : il nomme la situation rencontrée et dit
    // quoi faire. Le reproduire autrement ici le ferait diverger.
    console.error(`\n❌ ${resultat.message}\n`);
    for (const [champ, messages] of Object.entries(resultat.erreurs ?? {})) {
      console.error(`   ${champ} : ${messages.join(" ")}`);
    }
    if (resultat.erreurs) console.error();
    process.exitCode = 1;
    return;
  }

  const { operation, utilisateur, habilitation, changements } = resultat.donnees;
  const qui = `${utilisateur.prenom} ${utilisateur.nom} <${utilisateur.email}>`;

  if (operation === "DEJA_FAIT") {
    console.log(`\n✅ Rien à faire : ${qui} porte déjà « ${habilitation} », rattaché(e) au Groupe.\n`);
    return;
  }

  if (operation === "RATTACHEMENT_GROUPE") {
    console.log(`\n✅ ${qui} porte déjà « ${habilitation} » : sa fiche est maintenant rattachée au Groupe.`);
    console.log(`   ${changements} ligne(s) de journal écrite(s), origine « Installation ».\n`);
    return;
  }

  console.log(
    operation === "CREATION"
      ? `\n✅ Accès créé : ${qui} porte « ${habilitation} ».`
      : `\n✅ Accès rouvert : ${qui} porte « ${habilitation} ».`,
  );
  console.log(`   ${changements} ligne(s) de journal écrite(s), origine « Installation ».`);
  console.log(
    "   Cette personne se connecte avec son compte Microsoft : sa fiche s'y rattachera",
  );
  console.log("   d'elle-même au premier passage, par l'adresse e-mail.\n");
}

main()
  .catch((erreur) => {
    console.error(`\n❌ ${erreur instanceof Error ? erreur.message : erreur}\n`);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
