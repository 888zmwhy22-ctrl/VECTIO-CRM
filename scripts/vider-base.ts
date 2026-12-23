/**
 * =============================================================================
 *  Vidage complet de la base
 * =============================================================================
 *  Supprime TOUTES les données (y compris le jeu de démonstration) sans toucher
 *  à la structure des tables. À utiliser pour démarrer sur une base vierge avant
 *  d'importer vos vrais fichiers de prospection.
 *
 *  Lancement :  npm run db:vider
 *
 *  ⚠️ Action irréversible. Une confirmation est demandée, sauf si l'on passe
 *     l'option `--force`.
 *
 *  C'est le SEUL endroit où des données métier sont supprimées physiquement :
 *  l'application, elle, ne fait qu'archiver. Ce script est un outil
 *  d'administration, lancé à la main, jamais une fonction de l'interface.
 * =============================================================================
 */

import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { creerClientPrisma } from "../src/lib/client-prisma";
import { exigerBaseJetable } from "../src/lib/garde-base-reelle";

const db = creerClientPrisma();

async function main() {
  // Seule commande qui supprime des données métier : elle s'arrête net si la
  // base visée n'est pas sur le poste, ou si c'est la base réelle — `--force`
  // n'y change rien, la garde passe AVANT la lecture des options. La
  // confirmation à taper ne protège que d'un geste distrait, pas d'un `.env`
  // qui désigne la mauvaise base.
  await exigerBaseJetable("npm run db:vider");

  const [
    nbComptes,
    nbContacts,
    nbBesoins,
    nbActivites,
    nbTaches,
    nbListes,
    nbImports,
    nbCandidats,
    nbPositionnements,
  ] =
    await Promise.all([
      db.compte.count(),
      db.contact.count(),
      db.besoin.count(),
      db.activite.count(),
      db.tache.count(),
      db.liste.count(),
      db.importBatch.count(),
      db.candidat.count(),
      db.positionnement.count(),
    ]);

  // Les fiches archivées sont comptées aussi : elles seront supprimées comme
  // les autres, et l'utilisateur doit le savoir avant de confirmer.
  console.log("\nContenu actuel de la base (fiches archivées comprises) :");
  console.log(`  ${nbContacts} contact(s)`);
  console.log(`  ${nbComptes} compte(s)`);
  console.log(`  ${nbBesoins} besoin(s)`);
  console.log(`  ${nbActivites} échange(s) et ${nbTaches} tâche(s)`);
  console.log(`  ${nbListes} liste(s)`);
  console.log(`  ${nbImports} import(s) historisé(s)`);
  console.log(`  ${nbCandidats} candidat(s) et ${nbPositionnements} positionnement(s)`);

  const total =
    nbComptes +
    nbContacts +
    nbBesoins +
    nbActivites +
    nbTaches +
    nbListes +
    nbImports +
    nbCandidats +
    nbPositionnements;
  if (total === 0) {
    console.log("\n✅ La base est déjà vide. Rien à faire.\n");
    return;
  }

  if (!process.argv.includes("--force")) {
    const lecture = createInterface({ input: process.stdin, output: process.stdout });
    const reponse = await lecture.question(
      "\n⚠️  Tout supprimer définitivement ? Tapez SUPPRIMER pour confirmer : ",
    );
    lecture.close();

    if (reponse.trim() !== "SUPPRIMER") {
      console.log("\nAnnulé. Aucune donnée n'a été touchée.\n");
      return;
    }
  }

  // L'ordre respecte les contraintes de clés étrangères : les tables de liaison
  // d'abord, les tables pivots ensuite. Échanges, tâches et besoins partent
  // AVANT les contacts et les comptes : leurs relations sont en `Restrict`, et
  // la base refuse de supprimer une fiche qui porte encore un historique.
  // Le journal décrit des fiches qui vont disparaître : il part avec elles.
  await db.journalModification.deleteMany();
  // Les miroirs financiers (lot 7) partent en TÊTE : ils pointent vers des
  // missions, des comptes et des candidats en `Restrict`, et ce sont des
  // copies — les vider ne perd rien qu'une synchronisation ne retrouve.
  await db.vueFinanciere.deleteMany();
  await db.membreCampagneFlunter.deleteMany();
  await db.campagneFlunter.deleteMany();
  await db.rdvFlunterTraite.deleteMany();
  await db.contactFlunter.deleteMany();
  await db.lectureFlunter.deleteMany();
  await db.appelFlunterInconnu.deleteMany();
  await db.rdvOutlookTraite.deleteMany();
  await db.provenanceAppelFlunter.deleteMany();
  await db.appelFlunterSansAuteur.deleteMany();
  await db.correspondanceFlunter.deleteMany();
  await db.referentRegion.deleteMany();
  await db.reservationTerritoire.deleteMany();
  await db.issueFlunter.deleteMany();
  await db.rapprochementFinancier.deleteMany();
  await db.paiement.deleteMany();
  await db.ligneFactureClient.deleteMany();
  await db.factureClient.deleteMany();
  await db.hnoCra.deleteMany();
  await db.craMensuel.deleteMany();
  await db.coutConsultant.deleteMany();
  await db.coutSaisi.deleteMany();
  await db.synchroFinanciere.deleteMany();
  await db.tache.deleteMany();
  await db.activite.deleteMany();
  await db.renouvellement.deleteMany();
  await db.majorationHno.deleteMany();
  await db.hnoMensuel.deleteMany();
  // Q3b : le dossier RH avant les documents (bilan signé, compte rendu : `Restrict`).
  await db.reponseBilan.deleteMany();
  await db.bilanAnnuel.deleteMany();
  await db.entretienParcours.deleteMany();
  await db.formation.deleteMany();
  await db.document.deleteMany();
  // Les réunions Teams et leurs propositions pointent vers un compte, un
  // contact et un organisateur en `Restrict` : elles manquaient ici.
  await db.propositionIA.deleteMany();
  await db.reunionTeams.deleteMany();
  // L'ouverture de compte (lot 9b) pointe vers son compte en `Restrict` :
  // c'est voulu — aucune donnée métier ne s'efface (règle 8), et cette trace
  // ne doit pas être le chemin par lequel on contournerait la règle. Elle part
  // donc ici, avec le reste, puisque c'est l'outil d'administration qui
  // supprime et lui seul.
  // Lot « Qualité ISO 9001 » : les actions avant leur réclamation, la réclamation
  // avant la mission, le compte et le candidat qu'elle désigne (`Restrict`).
  await db.pointSuivi.deleteMany();
  await db.enqueteSatisfaction.deleteMany();
  await db.noteEvaluation.deleteMany();
  await db.evaluationPrestataire.deleteMany();
  await db.pieceDossierIso.deleteMany();
  await db.actionQualite.deleteMany();
  await db.reclamation.deleteMany();
  await db.ouvertureDeCompte.deleteMany();
  // Les accords de démarrage (lot 11b) pointent vers leur mission en `Restrict`.
  await db.accordDemarrage.deleteMany();
  await db.joursVariable.deleteMany();
  await db.mission.deleteMany();
  await db.positionnement.deleteMany();
  // Lot « Intelligence de compte » : avant les candidats, comptes et contacts.
  await db.experienceCandidat.deleteMany();
  await db.referenceCandidat.deleteMany();
  await db.recrutementClient.deleteMany();
  await db.modeleMailNoGo.deleteMany();
  await db.entretien.deleteMany();
  await db.levierCandidat.deleteMany();
  await db.besoin.deleteMany();
  await db.candidat.deleteMany();
  await db.contactDansListe.deleteMany();
  await db.contactSociete.deleteMany();
  await db.tagSurContact.deleteMany();
  await db.tagSurCompte.deleteMany();
  await db.liberationReservation.deleteMany();
  await db.contact.deleteMany();
  await db.liste.deleteMany();
  await db.filtreProspection.deleteMany();
  await db.tag.deleteMany();
  await db.importBatch.deleteMany();
  // Un accès partagé désigne un compte (lot 9d). Les sociétés restent : ce
  // sont des réglages, comme les habilitations.
  await db.accesCompte.deleteMany();
  await db.compte.deleteMany();
  // Ces deux-là pointent vers des UTILISATEURS en `Restrict`, et manquaient à
  // cette liste : `db:vider` échouait dès qu'une connexion Microsoft ou un
  // appel d'IA existait. Trouvé en ajoutant l'ouverture de compte juste
  // au-dessus — le même oubli, deux lots plus tôt.
  await db.connexionMicrosoft.deleteMany();
  await db.appelIa.deleteMany();
  // Lot 10a : un objectif désigne une personne en `Restrict`.
  await db.objectif.deleteMany();
  // Lot « Objectifs : cohérence » : les versions avant l'objectif annuel,
  // l'un et l'autre avant les personnes qu'ils désignent.
  // Lot 10g : les challenges désignent des personnes en `Restrict`. Oubliés
  // jusqu'au 16/11/2026 : un challenge créé à l'écran faisait échouer le jeu
  // de démonstration.
  await db.challengeClassementFigeDetail.deleteMany();
  await db.challengeClassementFige.deleteMany();
  await db.challengeEquipeMembre.deleteMany();
  await db.challengeEquipe.deleteMany();
  await db.ajustementChallenge.deleteMany();
  await db.challengeParticipant.deleteMany();
  await db.challengeIndicateur.deleteMany();
  await db.challenge.deleteMany();
  await db.objectifSociete.deleteMany();
  await db.tauxEntonnoir.deleteMany();
  await db.objectifHebdomadaire.deleteMany();
  await db.objectifMensuel.deleteMany();
  await db.montantCharge.deleteMany();
  await db.posteCharge.deleteMany();
  await db.chargesMensuelles.deleteMany();
  await db.rythmeObjectif.deleteMany();
  await db.objectifAnnuel.deleteMany();
  await db.calendrierAnnee.deleteMany();
  // Plus d'anciens objectifs, plus de conversion faite : elle se refera.
  await db.parametresPilotage.updateMany({ data: { objectifsConvertisLe: null } });
  // Lot 10f : un point hebdo désigne une personne en `Restrict`, ses chiffres
  // et ses faits désignent le point.
  await db.pointHebdoChiffre.deleteMany();
  await db.pointHebdoFait.deleteMany();
  await db.pointHebdo.deleteMany();
  // Lot « Variable » : le poste de chacun et sa lettre d'objectifs désignent
  // une personne en `Restrict`. Les postes et les barèmes restent : ce sont
  // des réglages, comme les habilitations.
  await db.repriseVariable.deleteMany();
  await db.ligneVariableValidee.deleteMany();
  await db.validationVariable.deleteMany();
  await db.posteUtilisateur.deleteMany();
  await db.lettreObjectifs.deleteMany();
  await db.utilisateur.deleteMany();
  await db.agence.deleteMany();

  console.log("\n✅ Base vidée. Vous pouvez importer vos fichiers de prospection.\n");
}

main()
  .catch((erreur) => {
    console.error("❌ Échec du vidage :", erreur);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
