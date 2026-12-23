/**
 * =============================================================================
 *  Préparation de chaque test
 * =============================================================================
 *  Chaque test part d'une base vide : un test qui dépendrait des données
 *  laissées par le précédent échouerait ou réussirait selon l'ordre
 *  d'exécution, ce qui est pire que pas de test du tout.
 * =============================================================================
 */

import { afterAll, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { POSTES_INITIAUX } from "@/lib/postes";
import { SOURCES_INITIALES } from "@/lib/referentiels";
import { baseVisee, estBaseLocale, nomDeLaBase } from "@/lib/garde-base-locale";

// Second verrou (le premier est dans `vitest.config.mts`) : on ne vide JAMAIS
// une base qui ne serait pas la base de test. Du temps de SQLite, il suffisait
// de vérifier que le CHEMIN du fichier contenait `.test/` ; une base PostgreSQL
// n'a pas de chemin. Deux conditions la remplacent, et aucune n'est
// contournable par mégarde : la base tourne sur le poste (ou sur la machine de
// build), et son nom se termine par `_test`.
if (!estBaseLocale() || !nomDeLaBase(process.env.DATABASE_URL).endsWith("_test")) {
  throw new Error(
    [
      "Tests interrompus : la base visée n'est pas une base de test.",
      `  base visée : ${baseVisee()}`,
      "  attendu    : une base locale dont le nom se termine par « _test »",
      "",
      "Démarrez la base locale avec `npm run db:local`.",
    ].join("\n"),
  );
}

beforeEach(async () => {
  // Ordre imposé par les clés étrangères : les liaisons d'abord, les objets
  // auxquels tout se rattache (comptes, utilisateurs) en dernier.
  await db.$transaction([
    db.journalModification.deleteMany(),
    db.animation.deleteMany(),
    db.sonAnimation.deleteMany(),
    db.membreCampagneFlunter.deleteMany(),
    db.campagneFlunter.deleteMany(),
    db.rdvFlunterTraite.deleteMany(),
    db.contactFlunter.deleteMany(),
    db.lectureFlunter.deleteMany(),
    db.appelFlunterInconnu.deleteMany(),
    db.rdvOutlookTraite.deleteMany(),
    db.provenanceAppelFlunter.deleteMany(),
    db.appelFlunterSansAuteur.deleteMany(),
    db.correspondanceFlunter.deleteMany(),
    db.referentRegion.deleteMany(),
    db.reservationTerritoire.deleteMany(),
    db.issueFlunter.deleteMany(),
    db.contactDansListe.deleteMany(),
    db.contactSociete.deleteMany(),
    db.tagSurContact.deleteMany(),
    db.tagSurCompte.deleteMany(),
    db.tache.deleteMany(),
    db.activite.deleteMany(),
    // Les propositions avant leur réunion, la réunion avant le compte et le
    // contact auxquels l'analyse l'a rapprochée (`onDelete: Restrict`).
    db.propositionIA.deleteMany(),
    db.reunionTeams.deleteMany(),
    // Les miroirs financiers (lot 7) avant les missions, les comptes et les
    // candidats vers lesquels leurs rapprochements pointent en `Restrict` :
    // les paiements avant les factures, les lignes avant leur facture.
    // Les règles de rapprochement en tête : elles pointent vers des
    // candidats, des comptes et des missions en `Restrict`.
    db.vueFinanciere.deleteMany(),
    db.rapprochementFinancier.deleteMany(),
    db.paiement.deleteMany(),
    db.ligneFactureClient.deleteMany(),
    db.factureClient.deleteMany(),
    db.hnoCra.deleteMany(),
    db.craMensuel.deleteMany(),
    db.coutConsultant.deleteMany(),
    db.coutSaisi.deleteMany(),
    db.synchroFinanciere.deleteMany(),
    // Les renouvellements avant les missions, les missions avant tout ce à
    // quoi elles se rattachent (besoin, candidat, compte, positionnement).
    db.renouvellement.deleteMany(),
    db.majorationHno.deleteMany(),
    db.hnoMensuel.deleteMany(),
    // Q3b : le dossier RH avant les documents (bilan signé, compte rendu : `Restrict`).
    // 09/12/2026 : les registres qualité et les visites médicales (indicateurs MGT-TAB-001).
    // Les réglages des 41 indicateurs restent (décor posé par la migration) ;
    // leur pilote est remis à vide, et les listes d'un besoin aussi restent.
    db.visiteMedicale.deleteMany(),
    db.enqueteInterne.deleteMany(),
    db.decisionQualite.deleteMany(),
    db.participantReunionQualite.deleteMany(),
    db.reunionQualite.deleteMany(),
    db.auditInterne.deleteMany(),
    db.miseAJourRisques.deleteMany(),
    db.saisieIndicateurQualite.deleteMany(),
    db.reglageIndicateurQualite.updateMany({ data: { piloteId: null, modifieParId: null, commentaire: null } }),
    db.reponseBilan.deleteMany(),
    db.bilanAnnuel.deleteMany(),
    db.entretienParcours.deleteMany(),
    db.formation.deleteMany(),
    // Lot I : ce que Claude a rendu, gardé, avant le CV, le besoin et le
    // candidat qu'il désigne (`Restrict`).
    db.rechercheProfilsIaLigne.deleteMany(),
    db.rechercheProfilsIa.deleteMany(),
    db.dossierCompetencesIa.deleteMany(),
    db.redactionDocumentsIa.deleteMany(),
    db.document.deleteMany(),
    // Les ouvertures de compte avant les missions ET les comptes : elles
    // pointent vers le compte en `Restrict`, volontairement — aucune donnée
    // métier ne s'efface (règle 8), et cette trace ne doit pas être le chemin
    // par lequel on contournerait la règle.
    // Lot « Qualité ISO 9001 » : les actions avant leur réclamation, la réclamation
    // avant la mission, le compte et le candidat qu'elle désigne (`Restrict`).
    db.pointSuivi.deleteMany(),
    db.enqueteSatisfaction.deleteMany(),
    db.noteEvaluation.deleteMany(),
    db.evaluationPrestataire.deleteMany(),
    db.pieceDossierIso.deleteMany(),
    db.actionQualite.deleteMany(),
    db.reclamation.deleteMany(),
    db.ouvertureDeCompte.deleteMany(),
    // Les accords de démarrage (lot 11b) pointent vers leur mission en `Restrict`.
    db.accordDemarrage.deleteMany(),
    // Les jours retenus pour le variable (08/12/2026) pointent vers leur mission.
    db.joursVariable.deleteMany(),
    db.mission.deleteMany(),
    db.positionnement.deleteMany(),
    // Lot « Intelligence de compte » : avant les candidats, comptes et contacts.
    db.experienceCandidat.deleteMany(),
    db.referenceCandidat.deleteMany(),
    db.recrutementClient.deleteMany(),
    db.modeleMailNoGo.deleteMany(),
    db.oppositionDemarchage.deleteMany(),
    db.parametresRgpd.deleteMany(),
    db.entretien.deleteMany(),
    db.levierCandidat.deleteMany(),
    db.besoin.deleteMany(),
    db.candidat.deleteMany(),
    db.liberationReservation.deleteMany(),
    db.contact.deleteMany(),
    db.liste.deleteMany(),
    db.filtreProspection.deleteMany(),
    db.tag.deleteMany(),
    db.importBatch.deleteMany(),
    db.correspondanceResponsableImport.deleteMany(),
    // Un accès partagé désigne un compte (lot 9d). Les rattachements aux
    // sociétés, eux, partent avec les personnes (`onDelete: Cascade`), et les
    // SOCIÉTÉS restent : comme les habilitations, c'est le décor de chaque test.
    db.accesCompte.deleteMany(),
    db.compte.deleteMany(),
    // Les connexions Microsoft avant les utilisateurs : une connexion pointe
    // vers la personne qui l'a ouverte, en `onDelete: Restrict`.
    db.connexionMicrosoft.deleteMany(),
    db.appelIa.deleteMany(),
    // Lot 10a : un objectif désigne une personne en `Restrict`.
    db.objectif.deleteMany(),
    db.objectifSociete.deleteMany(),
    db.objectifSocietePeriode.deleteMany(),
    db.tauxEntonnoir.deleteMany(),
    db.objectifHebdomadaire.deleteMany(),
    db.objectifMensuel.deleteMany(),
    db.montantCharge.deleteMany(),
    db.posteCharge.deleteMany(),
    db.chargesMensuelles.deleteMany(),
    db.rythmeObjectif.deleteMany(),
    db.objectifAnnuel.deleteMany(),
    db.calendrierAnnee.deleteMany(),
    // Lot 10g : le classement figé (et son détail) avant les challenges
    // eux-mêmes ; équipes, membres et participants avant les challenges et
    // les utilisateurs qu'ils désignent en `Restrict`.
    db.challengeClassementFigeDetail.deleteMany(),
    db.challengeClassementFige.deleteMany(),
    db.challengeEquipeMembre.deleteMany(),
    db.challengeEquipe.deleteMany(),
    db.ajustementChallenge.deleteMany(),
    db.challengeParticipant.deleteMany(),
    db.challengeIndicateur.deleteMany(),
    db.challenge.deleteMany(),
    // Lot 10f : les points hebdo, leurs chiffres et leurs faits.
    db.pointHebdoChiffre.deleteMany(),
    db.pointHebdoFait.deleteMany(),
    db.pointHebdo.deleteMany(),
    // Lot « Variable » : le poste de chacun avant les personnes ; les postes
    // créés par un test partent, les cinq de la migration restent (décor).
    db.repriseVariable.deleteMany(),
    db.ligneVariableValidee.deleteMany(),
    db.validationVariable.deleteMany(),
    db.posteUtilisateur.deleteMany(),
    db.baremePalier.deleteMany(),
    db.baremeComposante.deleteMany(),
    db.bareme.deleteMany(),
    db.fraisParametresFinanciers.deleteMany(),
    db.parametresFinanciers.deleteMany(),
    db.lettreObjectifs.deleteMany(),
    db.poste.deleteMany({ where: { code: { notIn: POSTES_INITIAUX.map((poste) => poste.code) } } }),
    // Lot B : la migration archive les postes autres que Business Manager. Le
    // moteur du variable sait encore les lire (l'historique validé) : les
    // tests le vérifient sur les cinq postes de départ, rendus actifs.
    db.poste.updateMany({ where: { code: { in: POSTES_INITIAUX.map((poste) => poste.code) } }, data: { archiveLe: null } }),
    // Les utilisateurs avant les agences : un utilisateur pointe vers son
    // agence, et une agence vers son responsable. On coupe d'abord le lien
    // qui part des personnes.
    db.utilisateur.deleteMany(),
    db.agence.deleteMany(),
    // Lot « Intelligence de compte » : les RÉGLAGES du score reviennent à ceux
    // de la migration — un test qui les change ne doit pas reclasser les
    // comptes du suivant.
    db.parametresPilotage.updateMany({
      data: { poidsSignaux: 25, poidsRelation: 20, poidsCouverture: 15, poidsNosGens: 15, poidsBesoins: 15, poidsDsi: 10 },
    }),
    // 09/12/2026 : les sources des candidats reviennent à celles de la
    // migration — un test qui en ajoute ou en archive ne change pas le suivant.
    db.sourceCandidat.deleteMany(),
    db.sourceCandidat.createMany({
      data: SOURCES_INITIALES.map((source) => ({
        code: source.code,
        libelle: source.libelle,
        ordre: source.ordre,
        archiveLe: source.archivee ? new Date(0) : null,
      })),
    }),
    db.directionAttendue.deleteMany(),
    db.directionAttendue.createMany({
      data: ["DIRECTION_GENERALE", "DSI", "DATA_DIGITAL", "ACHATS", "METIER"].map((famille, index) => ({
        famille,
        ordre: index + 1,
      })),
    }),
  ]);
});

afterAll(async () => {
  await db.$disconnect();
});
