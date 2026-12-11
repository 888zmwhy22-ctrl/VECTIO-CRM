/**
 * =============================================================================
 *  VECTIO CRM — Jeu de données de démonstration
 * =============================================================================
 *
 *  Ce script remplit la base avec des données FICTIVES mais réalistes, pour que
 *  l'application soit immédiatement explorable sans avoir à saisir quoi que ce
 *  soit. Il illustre notamment les deux organigrammes du modèle :
 *    - la hiérarchie d'entreprises (maison-mère → filiales) ;
 *    - la hiérarchie de personnes (qui reporte à qui).
 *
 *  Lancement :  npm run db:seed
 *  Remise à zéro complète :  npm run db:reset
 *
 *  ⚠️ Toutes les personnes ci-dessous sont inventées. Aucune donnée réelle.
 * =============================================================================
 */

import "dotenv/config";
import { creerClientPrisma } from "../src/lib/client-prisma";
import { exigerBaseJetable } from "../src/lib/garde-base-reelle";
import { clesDeDedoublonnage } from "../src/lib/dedoublonnage";
import { HABILITATIONS_INITIALES } from "../src/lib/habilitations-initiales";
import { POSTES_INITIAUX } from "../src/lib/postes";
import { clePeriode } from "../src/lib/periodes";
import { convertirObjectifs } from "../src/lib/services/conversion-objectifs";

const db = creerClientPrisma();

async function main() {
  // Des fiches fictives n'ont rien à faire dans une base en ligne, ni dans la
  // base réelle du poste, que ce script commencerait par VIDER : il refuse
  // l'une comme l'autre (voir `garde-base-reelle.ts`), avant toute écriture.
  await exigerBaseJetable("npm run db:seed");

  console.log("🌱 Initialisation du jeu de démonstration VECTIO CRM…");

  // ---------------------------------------------------------------------------
  // On repart d'une base propre. L'ordre de suppression respecte les contraintes
  // de clés étrangères : les tables de liaison d'abord, les tables pivots après.
  // Le journal part aussi : il décrirait des fiches qui n'existent plus. Le
  // jeu de démonstration, écrit directement en base, n'y laisse aucune ligne :
  // ses fiches affichent un journal vide jusqu'à leur première modification.
  // ---------------------------------------------------------------------------
  await db.journalModification.deleteMany();
  // Les miroirs financiers (lot 7) en tête : leurs rapprochements pointent
  // vers des missions, des comptes et des candidats en `onDelete: Restrict`.
  await db.vueFinanciere.deleteMany();
  await db.rapprochementFinancier.deleteMany();
  await db.paiement.deleteMany();
  await db.ligneFactureClient.deleteMany();
  await db.factureClient.deleteMany();
  await db.hnoCra.deleteMany();
  await db.craMensuel.deleteMany();
  await db.coutConsultant.deleteMany();
  await db.coutSaisi.deleteMany();
  await db.synchroFinanciere.deleteMany();
  await db.contactDansListe.deleteMany();
  await db.contactSociete.deleteMany();
  await db.tagSurContact.deleteMany();
  await db.tagSurCompte.deleteMany();
  await db.tache.deleteMany();
  await db.activite.deleteMany();
  // Recrutement : ce qui se rattache à un candidat ou à un besoin d'abord.
  // Les fichiers de `.documents/` ne sont pas touchés : ce sont des fichiers
  // de démonstration orphelins, sans conséquence.
  // Les traces TECHNIQUES qui pointent vers des fiches en `Restrict` : elles
  // ne sont pas des données métier, mais la base refuse de supprimer ce
  // qu'elles désignent tant qu'elles sont là. L'ouverture de compte (lot 9b)
  // est volontairement en `Restrict` — aucune donnée métier ne s'efface
  // (règle 8), et cette trace ne doit pas être le chemin qui contournerait la
  // règle ; seuls les outils d'administration la suppriment, ici et dans
  // `db:vider`.
  await db.propositionIA.deleteMany();
  await db.reunionTeams.deleteMany();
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
  await db.experienceCandidat.deleteMany();
  await db.entretien.deleteMany();
  await db.renouvellement.deleteMany();
  await db.majorationHno.deleteMany();
  // Lot A (08/12/2026) : les HNO du mois pointent vers leur mission.
  await db.hnoMensuel.deleteMany();
  // 09/12/2026 : registres qualité, saisies et visites médicales (indicateurs MGT-TAB-001).
  await db.visiteMedicale.deleteMany();
  await db.enqueteInterne.deleteMany();
  await db.decisionQualite.deleteMany();
  await db.participantReunionQualite.deleteMany();
  await db.reunionQualite.deleteMany();
  await db.auditInterne.deleteMany();
  await db.miseAJourRisques.deleteMany();
  await db.saisieIndicateurQualite.deleteMany();
  await db.reglageIndicateurQualite.updateMany({ data: { piloteId: null, modifieParId: null } });
  // Q3b : le dossier RH avant les documents (bilan signé, compte rendu : `Restrict`).
  await db.reponseBilan.deleteMany();
  await db.bilanAnnuel.deleteMany();
  await db.entretienParcours.deleteMany();
  await db.formation.deleteMany();
  await db.document.deleteMany();
  // Lots « Documents de mission » et « Dossier de compétences » : un modèle
  // déposé désigne sa société en `Restrict`, et un document généré sa version
  // (supprimé juste au-dessus). Oubliés au 03/12/2026 : un modèle déposé
  // avant le jeu de démonstration le faisait échouer sur les sociétés.
  await db.modeleDocumentVersion.deleteMany();
  await db.modeleDocument.deleteMany();
  await db.accordDemarrage.deleteMany();
  await db.joursVariable.deleteMany();
  await db.mission.deleteMany();
  await db.positionnement.deleteMany();
  await db.levierCandidat.deleteMany();
  await db.candidat.deleteMany();
  await db.besoin.deleteMany();
  await db.liberationReservation.deleteMany();
  await db.contact.deleteMany();
  await db.liste.deleteMany();
  await db.filtreProspection.deleteMany();
  await db.tag.deleteMany();
  await db.importBatch.deleteMany();
  // Lot 9d : un accès partagé désigne un compte.
  await db.accesCompte.deleteMany();
  await db.compte.deleteMany();
  // Elles pointent vers des UTILISATEURS en `Restrict`.
  await db.connexionMicrosoft.deleteMany();
  await db.appelIa.deleteMany();
  // Lot 10a : les objectifs désignent des personnes en `Restrict`.
  await db.objectif.deleteMany();
  // Lot 10g : les challenges désignent des personnes en `Restrict`. Oubliés
  // jusqu'au 16/11/2026 : un challenge créé à l'écran faisait échouer le jeu
  // de démonstration.
  await db.challengeClassementFigeDetail.deleteMany();
  await db.challengeClassementFige.deleteMany();
  await db.challengeEquipeMembre.deleteMany();
  await db.challengeEquipe.deleteMany();
  await db.challengeParticipant.deleteMany();
  await db.challengeIndicateur.deleteMany();
  await db.challenge.deleteMany();
  await db.rythmeObjectif.deleteMany();
  // Lot C (08/12/2026) : les objectifs de la semaine pointent vers leur objectif annuel.
  await db.objectifSociete.deleteMany();
  // 10/12/2026 : les objectifs tapés en semaine, trimestre ou année tiennent aussi la société.
  await db.objectifSocietePeriode.deleteMany();
  await db.tauxEntonnoir.deleteMany();
  await db.objectifHebdomadaire.deleteMany();
  await db.objectifAnnuel.deleteMany();
  await db.calendrierAnnee.deleteMany();
  await db.pointHebdoChiffre.deleteMany();
  await db.pointHebdoFait.deleteMany();
  await db.pointHebdo.deleteMany();
  // Lot 9d : les rattachements aux sociétés tiennent aux personnes.
  await db.utilisateurSociete.deleteMany();
  await db.societeReferent.deleteMany();
  // Lot « Variable » : le poste de chacun, sa lettre, et les barèmes de la
  // démonstration (recréés plus bas). Les postes eux-mêmes restent : la
  // migration les a posés, et le jeu de démonstration les retrouve.
  await db.repriseVariable.deleteMany();
  await db.ligneVariableValidee.deleteMany();
  await db.validationVariable.deleteMany();
  await db.posteUtilisateur.deleteMany();
  await db.lettreObjectifs.deleteMany();
  await db.baremePalier.deleteMany();
  await db.baremeComposante.deleteMany();
  await db.bareme.deleteMany();
  await db.utilisateur.deleteMany();
  await db.habilitation.deleteMany();
  await db.agence.deleteMany();
  await db.societe.deleteMany();

  // ---------------------------------------------------------------------------
  //  Sociétés (lot 9d) — avant tout le reste : agences, besoins, missions,
  //  comptes et contacts désignent leur société par son code.
  // ---------------------------------------------------------------------------
  await db.societe.createMany({
    data: [
      { code: "groupe", nom: "Groupe VECTIO", couvreLeGroupe: true, ordre: 0 },
      { code: "mistral", nom: "VECTIO MISTRAL", ordre: 1 },
      { code: "consulting", nom: "VECTIO CONSULTING", ordre: 2 },
    ],
  });

  // ---------------------------------------------------------------------------
  //  Utilisateurs et organisation en pyramide
  // ---------------------------------------------------------------------------
  //  L'ORDRE COMPTE, et il est contraint : une agence désigne son responsable,
  //  un utilisateur désigne son agence. On crée donc les personnes d'abord
  //  (sans agence), puis les agences, puis on rattache. C'est exactement ce
  //  que fait l'écran d'organigramme, dans le même ordre.
  //
  //  La pyramide obtenue, sur trois niveaux — de quoi vérifier que le
  //  périmètre descend bien au-delà du niveau immédiat (règle 17) :
  //
  //    Louis (administrateur) · Sabine (direction) — aucun responsable
  //     ├─ Thomas — responsable de l'agence MISTRAL Paris
  //     │   ├─ Camille  (ingénieure d'affaires)
  //     │   ├─ Nour     (ingénieur d'affaires)
  //     │   └─ Inès     (recruteuse)
  //     └─ Sofia  — responsable de l'agence CONSULTING Lyon
  //         ├─ Marc     (ingénieur d'affaires)
  //         └─ Elsa     (ingénieure d'affaires)
  //
  //  DEUX PERSONNES AU SOMMET, et c'est volontaire : Louis administre l'outil
  //  (habilitation COSMIC FOUNDER, la seule qui distribue les droits), Sabine
  //  le dirige (habilitation Founder, depuis qu'il ne reste que trois
  //  habilitations — 07/12/2026). Tous les autres sont Business Manager.
  //  Sans elle, l'habilitation Founder ne
  //  jeu de démonstration, et l'on ne pourrait pas vérifier qu'il voit tout
  //  sans pour autant pouvoir nommer un administrateur.
  //
  //  NI L'UN NI L'AUTRE N'A D'AGENCE : la direction est au-dessus d'elles.
  //
  //  ET NI L'UN NI L'AUTRE NE PORTE DE BESOIN NI DE MISSION. Ce n'est pas un
  //  détail d'habillage : un besoin porté par quelqu'un sans agence compte
  //  dans le total de son ENTITÉ mais dans AUCUNE agence, et la comparaison
  //  des agences du tableau de bord ne retombe alors pas sur le total du
  //  groupe. Les comptes et les contacts, eux, peuvent rester à la direction :
  //  ils ne sont pas cloisonnés.
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  //  Les habilitations livrées (lot 8)
  // ---------------------------------------------------------------------------
  //  Recréées depuis la MÊME grille que la migration
  //  (`src/lib/habilitations-initiales.ts`) : le jeu de démonstration doit
  //  montrer exactement ce qu'une installation neuve produit.
  // ---------------------------------------------------------------------------
  const habilitations = new Map<string, string>();
  for (const modele of HABILITATIONS_INITIALES) {
    const creee = await db.habilitation.create({
      data: {
        nom: modele.nom,
        description: modele.description,
        code: modele.code,
        portee: modele.portee,
        accueil: modele.accueil,
        vuePilotage: modele.vuePilotage,
        verrouillee: modele.verrouillee,
        nomAffiche: modele.nomAffiche ?? null,
        permissions: {
          create: modele.permissions.map((permission) => ({ permission })),
        },
      },
    });
    habilitations.set(modele.code, creee.id);
  }
  const habilitation = (code: string) => habilitations.get(code)!;

  const louis = await db.utilisateur.create({
    data: {
      email: "louis.dubarry@vectio-consulting.com",
      prenom: "Louis",
      nom: "Dubarry",
      // ADMIN parce que c'est lui qui administre l'outil ; son périmètre est
      // total, comme celui de la direction.
      habilitationId: habilitation("COSMIC_FOUNDER"),
      // Le compte créateur (09/12/2026) : en ligne, la marque se pose par
      // `creer-fondateur --marquer-createur` ; la démo la montre d'office.
      createurDuCrm: true,
    },
  });

  // Créée mais jamais référencée ensuite : la direction ne porte ni besoin ni
  // mission (voir plus haut). Elle existe pour qu'on puisse se connecter en
  // DIRECTION depuis le menu « Vous êtes » et vérifier ce que ce rôle voit.
  const sabine = await db.utilisateur.create({
    data: {
      email: "sabine.roussel@vectio-consulting.com",
      prenom: "Sabine",
      nom: "Roussel",
      // Périmètre total et vue groupe, mais aucun droit d'administration :
      // changer un rôle reste réservé à l'ADMIN.
      habilitationId: habilitation("FOUNDER"),
    },
  });

  const directionParis = await db.utilisateur.create({
    data: {
      email: "thomas.vidal@vectio-mistral.com",
      prenom: "Thomas",
      nom: "Vidal",
      habilitationId: habilitation("MANAGER"),
      responsableId: louis.id,
    },
  });

  const directionLyon = await db.utilisateur.create({
    data: {
      email: "sofia.benali@vectio-consulting.com",
      prenom: "Sofia",
      nom: "Benali",
      habilitationId: habilitation("MANAGER"),
      responsableId: louis.id,
    },
  });

  const commercial = await db.utilisateur.create({
    data: {
      email: "commercial.demo@vectio-consulting.com",
      prenom: "Camille",
      nom: "Moreau",
      habilitationId: habilitation("MANAGER"),
      responsableId: directionParis.id,
    },
  });

  const recruteuse = await db.utilisateur.create({
    data: {
      email: "recrutement.demo@vectio-consulting.com",
      prenom: "Inès",
      nom: "Garnier",
      habilitationId: habilitation("MANAGER"),
      responsableId: directionParis.id,
    },
  });


  // Le second ingénieur d'affaires de Paris : c'est lui qui rend visible le
  // cloisonnement À L'INTÉRIEUR d'une agence — Camille ne voit pas ses
  // affaires, bien qu'ils dépendent du même responsable.
  const commercialParis2 = await db.utilisateur.create({
    data: {
      email: "nour.belkacem@vectio-mistral.com",
      prenom: "Nour",
      nom: "Belkacem",
      habilitationId: habilitation("MANAGER"),
      responsableId: directionParis.id,
    },
  });

  // Dans l'autre agence, et dans l'autre entité : ces deux-là rendent visible
  // le cloisonnement entre agences, et alimentent la comparaison du tableau
  // de bord de direction.
  const commercialLyon = await db.utilisateur.create({
    data: {
      email: "marc.lefevre@vectio-consulting.com",
      prenom: "Marc",
      nom: "Lefèvre",
      habilitationId: habilitation("MANAGER"),
      responsableId: directionLyon.id,
    },
  });

  const commercialLyon2 = await db.utilisateur.create({
    data: {
      email: "elsa.fournier@vectio-consulting.com",
      prenom: "Elsa",
      nom: "Fournier",
      habilitationId: habilitation("MANAGER"),
      responsableId: directionLyon.id,
    },
  });

  const [agenceParis, agenceLyon] = await Promise.all([
    db.agence.create({
      data: { nom: "Paris", entite: "mistral", responsableId: directionParis.id },
    }),
    db.agence.create({
      data: { nom: "Lyon", entite: "consulting", responsableId: directionLyon.id },
    }),
  ]);

  // Louis rejoint l'agence VECTIO, celle du Groupe (lot 9d). Sabine reste SANS
  // agence : l'organigramme le signale comme un état normal pour la direction.
  const agenceGroupe = await db.agence.create({ data: { nom: "VECTIO", entite: "groupe" } });
  await db.utilisateur.update({ where: { id: louis.id }, data: { agenceId: agenceGroupe.id } });

  // LES SOCIÉTÉS DE CHACUN (lot 9d, règle 32) : Louis au Groupe, donc à tout ;
  // Paris chez Mistral, Lyon chez Consulting ; Sabine, directrice, dans les
  // deux — c'est le cas d'une personne qui vend pour les deux sociétés.
  await db.utilisateurSociete.createMany({
    data: [
      { utilisateurId: louis.id, societeCode: "groupe" },
      ...[directionParis, commercial, commercialParis2, recruteuse].map((personne) => ({
        utilisateurId: personne.id,
        societeCode: "mistral",
      })),
      ...[directionLyon, commercialLyon, commercialLyon2].map((personne) => ({
        utilisateurId: personne.id,
        societeCode: "consulting",
      })),
      { utilisateurId: sabine.id, societeCode: "mistral" },
      { utilisateurId: sabine.id, societeCode: "consulting" },
    ],
  });
  await db.societeReferent.createMany({
    data: ["groupe", "mistral", "consulting"].map((societeCode) => ({
      societeCode,
      utilisateurId: louis.id,
    })),
  });

  await Promise.all([
    db.utilisateur.updateMany({
      where: {
        id: {
          in: [
            directionParis.id,
            commercial.id,
            commercialParis2.id,
            recruteuse.id,
          ],
        },
      },
      data: { agenceId: agenceParis.id },
    }),
    db.utilisateur.updateMany({
      where: { id: { in: [directionLyon.id, commercialLyon.id, commercialLyon2.id] } },
      data: { agenceId: agenceLyon.id },
    }),
  ]);

  // ---------------------------------------------------------------------------
  //  Tags
  // ---------------------------------------------------------------------------
  const [tagGrandCompte, tagPrioriteQ4, tagSecteurBanque, tagDataIa] =
    await Promise.all([
      db.tag.create({ data: { nom: "Grand compte", couleur: "#A78BFA" } }),
      db.tag.create({ data: { nom: "Priorité Q4", couleur: "#F5A524" } }),
      db.tag.create({ data: { nom: "Banque / Assurance", couleur: "#38D9F5" } }),
      db.tag.create({ data: { nom: "Besoin Data & IA", couleur: "#34D877" } }),
    ]);

  // ---------------------------------------------------------------------------
  //  Comptes — avec une hiérarchie de groupe pour illustrer l'organigramme
  // ---------------------------------------------------------------------------
  const groupeMeridien = await db.compte.create({
    data: {
      nom: "Groupe Méridien",
      siteWeb: "https://groupe-meridien.example",
      secteur: "Banque & Assurance",
      effectif: "10 001+",
      chiffreAffaires: "> 1 Md€",
      ville: "Paris",
      codePostal: "75009",
      statut: "CLIENT",
      typeCompte: "CLIENT_FINAL",
      // Lot 10a : client depuis 2025, bien avant le CRM — sans cette case,
      // ses rendez-vous seraient étiquetés « prospect ».
      dejaClientAvantCrm: true,
      proprietaireId: louis.id,
      notes:
        "Compte historique. Référencement cadre signé en 2025, renouvelable tous les 3 ans.",
      tags: { create: [{ tagId: tagGrandCompte.id }, { tagId: tagSecteurBanque.id }] },
    },
  });

  const meridienTech = await db.compte.create({
    data: {
      nom: "Méridien Tech Services",
      siteWeb: "https://tech.groupe-meridien.example",
      secteur: "Services informatiques",
      effectif: "1 001-5 000",
      ville: "Issy-les-Moulineaux",
      codePostal: "92130",
      statut: "CLIENT",
      typeCompte: "CLIENT_FINAL",
      dejaClientAvantCrm: true,
      compteParentId: groupeMeridien.id,
      proprietaireId: louis.id,
      notes: "Filiale IT du groupe. C'est ici que se décident les achats de prestation.",
      tags: { create: [{ tagId: tagDataIa.id }] },
    },
  });

  const meridienAssurance = await db.compte.create({
    data: {
      nom: "Méridien Assurances",
      secteur: "Assurance",
      effectif: "5 001-10 000",
      ville: "Paris",
      codePostal: "75002",
      statut: "PROSPECT_QUALIFIE",
      typeCompte: "CLIENT_FINAL",
      compteParentId: groupeMeridien.id,
      proprietaireId: commercial.id,
      notes: "Filiale non encore adressée. Entrée possible via la DSI groupe.",
      tags: { create: [{ tagId: tagPrioriteQ4.id }] },
    },
  });

  const novaRetail = await db.compte.create({
    data: {
      nom: "Nova Retail",
      siteWeb: "https://nova-retail.example",
      secteur: "Distribution",
      effectif: "501-1 000",
      ville: "Lille",
      codePostal: "59000",
      statut: "PROSPECT_QUALIFIE",
      typeCompte: "CLIENT_FINAL",
      proprietaireId: commercial.id,
      notes: "Chantier de modernisation data annoncé en conférence. Timing favorable.",
      tags: { create: [{ tagId: tagDataIa.id }, { tagId: tagPrioriteQ4.id }] },
    },
  });

  const helioEnergie = await db.compte.create({
    data: {
      nom: "Hélio Énergie",
      siteWeb: "https://helio-energie.example",
      secteur: "Énergie",
      effectif: "201-500",
      ville: "Lyon",
      codePostal: "69003",
      statut: "PROSPECT",
      typeCompte: "CLIENT_FINAL",
      proprietaireId: commercial.id,
    },
  });

  const atlasConseil = await db.compte.create({
    data: {
      nom: "Atlas Conseil",
      secteur: "Conseil en management",
      effectif: "51-200",
      ville: "Paris",
      codePostal: "75008",
      statut: "PROSPECT",
      typeCompte: "CABINET_CONSEIL",
      // LE COMPTE CONSULTING DU JEU (lot 9d) : ouvert par Sofia, à Lyon. C'est
      // lui qu'un commercial Mistral découvre « déjà ouvert chez VECTIO
      // CONSULTING » sans en voir le détail, et pour lequel il demande l'accès.
      entite: "consulting",
      proprietaireId: directionLyon.id,
      notes: "Prescripteur potentiel sur les missions de transformation.",
    },
  });

  // ---------------------------------------------------------------------------
  //  Contacts — avec une chaîne hiérarchique chez Méridien Tech
  // ---------------------------------------------------------------------------

  // Le sommet de la chaîne : le DSI groupe.
  const dsiGroupe = await db.contact.create({
    data: {
      prenom: "Étienne",
      nom: "Vasseur",
      email: "etienne.vasseur@groupe-meridien.example",
      telephone: "+33 1 44 00 00 01",
      intitulePoste: "Directeur des Systèmes d'Information Groupe",
      departement: "Direction Générale",
      seniorite: "C_LEVEL",
      compteId: groupeMeridien.id,
      statut: "EN_DISCUSSION",
      scoreIcp: 95,
      source: "REFERENCE",
      proprietaireId: louis.id,
      notes: "Sponsor du référencement. Sensible aux sujets de souveraineté des données.",
      tags: { create: [{ tagId: tagGrandCompte.id }] },
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  // Reporte au DSI groupe.
  const dirData = await db.contact.create({
    data: {
      prenom: "Sarah",
      nom: "Benali",
      email: "sarah.benali@tech.groupe-meridien.example",
      mobile: "+33 6 12 00 00 02",
      intitulePoste: "Directrice Data & IA",
      departement: "Data",
      seniorite: "DIRECTEUR",
      compteId: meridienTech.id,
      managerId: dsiGroupe.id,
      statut: "INTERESSE",
      scoreIcp: 92,
      source: "IMPORT_EXCEL",
      proprietaireId: louis.id,
      notes:
        "Recherche un Data Engineer senior pour un chantier de migration vers un lakehouse.",
      tags: { create: [{ tagId: tagDataIa.id }, { tagId: tagPrioriteQ4.id }] },
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  // Reporte à la Directrice Data.
  await db.contact.create({
    data: {
      prenom: "Marc",
      nom: "Lefèvre",
      email: "marc.lefevre@tech.groupe-meridien.example",
      intitulePoste: "Responsable Plateforme Data",
      departement: "Data",
      seniorite: "MANAGER",
      compteId: meridienTech.id,
      managerId: dirData.id,
      statut: "CONTACTE",
      scoreIcp: 78,
      source: "IMPORT_EXCEL",
      proprietaireId: louis.id,
      notes: "Prescripteur technique. C'est lui qui valide les profils en entretien.",
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  await db.contact.create({
    data: {
      prenom: "Inès",
      nom: "Rousseau",
      email: "ines.rousseau@tech.groupe-meridien.example",
      intitulePoste: "Talent Acquisition Manager",
      departement: "Ressources Humaines",
      seniorite: "MANAGER",
      compteId: meridienTech.id,
      managerId: dsiGroupe.id,
      statut: "A_CONTACTER",
      scoreIcp: 60,
      source: "LINKEDIN",
      proprietaireId: commercial.id,
      notes: "Point d'entrée achat/RH. Utile pour le référencement fournisseur.",
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  await db.contact.create({
    data: {
      prenom: "Julien",
      nom: "Perrot",
      email: "julien.perrot@meridien-assurances.example",
      intitulePoste: "Chief Data Officer",
      departement: "Data",
      seniorite: "C_LEVEL",
      compteId: meridienAssurance.id,
      statut: "A_CONTACTER",
      scoreIcp: 88,
      source: "IMPORT_EXCEL",
      proprietaireId: commercial.id,
      tags: { create: [{ tagId: tagPrioriteQ4.id }] },
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  const ctoNova = await db.contact.create({
    data: {
      prenom: "Claire",
      nom: "Fontaine",
      email: "claire.fontaine@nova-retail.example",
      mobile: "+33 6 12 00 00 07",
      intitulePoste: "Chief Technology Officer",
      departement: "Technique",
      seniorite: "C_LEVEL",
      compteId: novaRetail.id,
      statut: "EN_DISCUSSION",
      scoreIcp: 90,
      source: "SALON",
      proprietaireId: commercial.id,
      notes: "Rencontrée au Big Data Paris. Budget 2027 en cours d'arbitrage.",
      tags: { create: [{ tagId: tagDataIa.id }] },
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  await db.contact.create({
    data: {
      prenom: "Thomas",
      nom: "Girard",
      email: "thomas.girard@nova-retail.example",
      intitulePoste: "Head of Engineering",
      departement: "Technique",
      seniorite: "DIRECTEUR",
      compteId: novaRetail.id,
      managerId: ctoNova.id,
      statut: "CONTACTE",
      scoreIcp: 74,
      source: "IMPORT_EXCEL",
      proprietaireId: commercial.id,
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  const respTransfo = await db.contact.create({
    data: {
      prenom: "Nadia",
      nom: "Chevalier",
      email: "nadia.chevalier@helio-energie.example",
      intitulePoste: "Responsable Transformation Numérique",
      departement: "Transformation",
      seniorite: "MANAGER",
      compteId: helioEnergie.id,
      statut: "NRP",
      scoreIcp: 55,
      source: "IMPORT_EXCEL",
      proprietaireId: commercial.id,
      notes: "3 relances sans retour. À retenter en janvier.",
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  await db.contact.create({
    data: {
      prenom: "Olivier",
      nom: "Danet",
      email: "olivier.danet@atlas-conseil.example",
      intitulePoste: "Associé",
      departement: "Direction",
      seniorite: "C_LEVEL",
      compteId: atlasConseil.id,
      // Un contact prend la société de son compte (règle 32).
      entite: "consulting",
      statut: "A_CONTACTER",
      scoreIcp: 68,
      source: "LINKEDIN",
      proprietaireId: directionLyon.id,
      societes: { create: [{ societeCode: "consulting" }] },
    },
  });

  // Un contact qui s'est opposé au démarchage : il doit apparaître barré dans
  // l'interface et n'être jamais inclus dans une campagne (obligation RGPD).
  await db.contact.create({
    data: {
      prenom: "Hélène",
      nom: "Marchand",
      email: "helene.marchand@helio-energie.example",
      intitulePoste: "Directrice Financière",
      departement: "Finance",
      seniorite: "DIRECTEUR",
      compteId: helioEnergie.id,
      statut: "PAS_INTERESSE",
      source: "IMPORT_EXCEL",
      proprietaireId: commercial.id,
      optOut: true,
      optOutLe: new Date(),
      notes: "A demandé par email à ne plus être contactée. Opposition enregistrée.",
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });

  // ---------------------------------------------------------------------------
  //  Listes de prospection
  // ---------------------------------------------------------------------------
  // `optOut: false` est INDISPENSABLE ici : une personne opposée au démarchage
  // ne doit jamais entrer dans une liste de campagne. Les garde-fous de l'import
  // et de la fiche contact appliquent déjà cette règle, mais ce script écrit
  // directement en base et les contourne — il doit donc la porter lui-même.
  const contactsDemarchables = await db.contact.findMany({
    where: { optOut: false },
    select: { id: true, seniorite: true },
  });

  await db.liste.create({
    data: {
      nom: "Décideurs Data — Q4 2026",
      description:
        "Directeurs et C-Level Data sur les comptes prioritaires du 4e trimestre.",
      couleur: "#5A8CFF",
      creeParId: louis.id,
      membres: {
        create: contactsDemarchables
          .filter((c) => c.seniorite === "C_LEVEL" || c.seniorite === "DIRECTEUR")
          .map((c) => ({ contactId: c.id })),
      },
    },
  });

  await db.liste.create({
    data: {
      nom: "Groupe Méridien — cartographie",
      description: "Tous les interlocuteurs identifiés au sein du groupe.",
      couleur: "#A78BFA",
      creeParId: louis.id,
    },
  });

  // ---------------------------------------------------------------------------
  //  Besoins clients
  // ---------------------------------------------------------------------------

  /** Décalage en jours par rapport à maintenant, pour des dates toujours crédibles. */
  function dansNJours(jours: number, heure = 9): Date {
    const date = new Date();
    date.setDate(date.getDate() + jours);
    date.setHours(heure, 0, 0, 0);
    return date;
  }

  function ilYAMois(mois: number): Date {
    const date = new Date();
    date.setMonth(date.getMonth() - mois);
    return date;
  }

  const besoinLakehouse = await db.besoin.create({
    data: {
      titre: "Data Engineer senior — migration lakehouse",
      description:
        "Migration de l'entrepôt historique vers une architecture lakehouse. " +
        "Équipe de 6 personnes déjà en place, renfort nécessaire sur l'ingestion.",
      compteId: meridienTech.id,
      contactId: dirData.id,
      seniorite: "SENIOR",
      competences: "Spark, Databricks, Python, dbt, Airflow",
      tjmMin: 550,
      tjmMax: 680,
      dateDebut: dansNJours(45),
      dureeMois: 12,
      lieu: "Issy-les-Moulineaux",
      teletravail: "HYBRIDE",
      // Lot 10a : un RT est en cours dessus (voir plus bas).
      statut: "RT",
      priorite: "HAUTE",
      proprietaireId: commercial.id,
      notes: "Budget validé. Sarah souhaite des profils disponibles sous 6 semaines.",
    },
  });

  const besoinArchitecte = await db.besoin.create({
    data: {
      titre: "Architecte Cloud AWS",
      description: "Refonte de la plateforme e-commerce, migration on-premise vers AWS.",
      compteId: novaRetail.id,
      contactId: ctoNova.id,
      seniorite: "DIRECTEUR",
      competences: "AWS, Terraform, Kubernetes, FinOps",
      tjmMin: 750,
      tjmMax: 900,
      dateDebut: dansNJours(90),
      dureeMois: 9,
      lieu: "Lille",
      teletravail: "PARTIEL",
      // Un CV est parti, puis a été refusé : le besoin reste « shooté ».
      statut: "SHOOTE",
      priorite: "NORMALE",
      proprietaireId: commercial.id,
      notes: "Budget 2027 en cours d'arbitrage. À relancer en novembre.",
    },
  });

  const besoinDataAnalyst = await db.besoin.create({
    data: {
      titre: "Data Analyst — pilotage de la performance",
      compteId: meridienAssurance.id,
      contactId: null,
      seniorite: "CONFIRME",
      competences: "Power BI, SQL, DAX",
      tjmMin: 450,
      tjmMax: 520,
      dureeMois: 6,
      lieu: "Paris",
      teletravail: "HYBRIDE",
      statut: "SHOOTE",
      priorite: "HAUTE",
      proprietaireId: commercial.id,
      notes: "Deux profils présentés le mois dernier. En attente de retour.",
    },
  });

  await db.besoin.create({
    data: {
      titre: "Chef de projet transformation numérique",
      compteId: helioEnergie.id,
      seniorite: "MANAGER",
      tjmMin: 600,
      tjmMax: 700,
      statut: "PERDU",
      priorite: "NORMALE",
      motifCloture: "PRIX",
      commentaireCloture: "TJM jugé trop élevé, prestataire déjà référencé retenu.",
      clotureLe: dansNJours(-21),
      proprietaireId: commercial.id,
    },
  });

  // Le besoin de l'AUTRE agence, dans l'AUTRE entité. Il est là pour rendre le
  // cloisonnement visible dès l'ouverture de l'application : connecté en
  // Camille, on ne le voit pas ; en Sofia (sa responsable) ou en Louis, oui.
  await db.besoin.create({
    data: {
      titre: "Ingénieur DevOps — plateforme de paiement",
      description:
        "Industrialisation des déploiements. Mission portée par l'agence de Lyon, " +
        "entité VECTIO CONSULTING.",
      compteId: novaRetail.id,
      seniorite: "CONFIRME",
      competences: "GitLab CI, Terraform, Kubernetes, Go",
      tjmMin: 520,
      tjmMax: 600,
      dateDebut: dansNJours(60),
      dureeMois: 12,
      lieu: "Lyon",
      teletravail: "HYBRIDE",
      entite: "consulting",
      statut: "OUVERT",
      priorite: "HAUTE",
      proprietaireId: commercialLyon.id,
      notes: "Besoin remonté par l'agence de Lyon. Camille ne doit pas le voir.",
    },
  });

  // ---------------------------------------------------------------------------
  //  Historique d'échanges
  // ---------------------------------------------------------------------------
  await db.activite.createMany({
    data: [
      {
        type: "RDV",
        sens: "SORTANT",
        sujet: "Cadrage du besoin Data Engineer",
        compteRendu:
          "Rendez-vous d'une heure avec Sarah Benali. Périmètre confirmé : 2 profils senior " +
          "sur 12 mois. Le budget est validé côté DSI. Elle veut des CV avant fin de mois.",
        dateActivite: dansNJours(-12, 14),
        contactId: dirData.id,
        compteId: meridienTech.id,
        besoinId: besoinLakehouse.id,
        auteurId: louis.id,
        // Lot 10a : un rendez-vous est un P+ quand il est pris, un RDV quand
        // il a eu lieu. Méridien Tech est client (avant le CRM) : étiquette
        // « client ». Le service le pose tout seul ; ici, on l'écrit à la
        // main puisque le jeu de démonstration écrit directement en base.
        etapeBusiness: "P_PLUS",
        etatRendezVous: "REALISE",
        rendezVousPrisLe: dansNJours(-19, 10),
        natureCompte: "CLIENT",
      },
      {
        type: "EMAIL",
        sens: "SORTANT",
        sujet: "Envoi de deux profils Data Engineer",
        compteRendu: "Deux CV transmis, anonymisés. Relance prévue sous une semaine.",
        dateActivite: dansNJours(-5, 10),
        contactId: dirData.id,
        compteId: meridienTech.id,
        besoinId: besoinLakehouse.id,
        auteurId: louis.id,
      },
      {
        type: "APPEL",
        sens: "ENTRANT",
        sujet: "Question sur la disponibilité des profils",
        compteRendu:
          "Marc Lefèvre rappelle pour savoir si les profils sont toujours disponibles. " +
          "Signal positif : il prépare les entretiens techniques.",
        dateActivite: dansNJours(-2, 16),
        contactId: dirData.id,
        compteId: meridienTech.id,
        besoinId: besoinLakehouse.id,
        auteurId: louis.id,
      },
      {
        type: "LINKEDIN",
        sens: "SORTANT",
        sujet: "Prise de contact après le salon Big Data",
        compteRendu: "Message de suite au salon. Réponse positive, un créneau à caler.",
        dateActivite: dansNJours(-20, 11),
        contactId: ctoNova.id,
        compteId: novaRetail.id,
        auteurId: commercial.id,
      },
      {
        type: "VISIO",
        sens: "SORTANT",
        sujet: "Présentation de VECTIO",
        compteRendu:
          "45 minutes de présentation. Claire Fontaine évoque un besoin d'architecte AWS " +
          "pour la refonte e-commerce. Budget pas encore arbitré.",
        dateActivite: dansNJours(-9, 15),
        contactId: ctoNova.id,
        compteId: novaRetail.id,
        besoinId: besoinArchitecte.id,
        auteurId: commercial.id,
        // Nova Retail n'a pas encore de D+ : le rendez-vous est celui d'un
        // prospect, et cette étiquette restera.
        etapeBusiness: "P_PLUS",
        etatRendezVous: "REALISE",
        rendezVousPrisLe: dansNJours(-15, 11),
        natureCompte: "PROSPECT",
      },
      {
        // Lot 10a : un P+ PRIS, à venir — il se comptera P+ cette semaine,
        // RDV le jour où il aura eu lieu.
        type: "RDV",
        sens: "SORTANT",
        sujet: "Premier rendez-vous — DSI Hélio Énergie",
        dateActivite: dansNJours(3, 10),
        contactId: respTransfo.id,
        compteId: helioEnergie.id,
        auteurId: commercial.id,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "PRIS",
        rendezVousPrisLe: dansNJours(-1, 16),
        natureCompte: "PROSPECT",
      },
      {
        // Un rendez-vous d'hier encore « pris » : il remonte dans la relance
        // du lendemain de Camille (« Ton RDV a-t-il eu lieu ? »).
        type: "VISIO",
        sens: "SORTANT",
        sujet: "Point d'étape — Atlas Conseil",
        dateActivite: dansNJours(-1, 14),
        compteId: atlasConseil.id,
        auteurId: commercial.id,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "PRIS",
        rendezVousPrisLe: dansNJours(-8, 9),
        natureCompte: "PROSPECT",
      },
      {
        // Et un pour Louis, qui ouvre la démonstration en COSMIC FOUNDER.
        type: "RDV",
        sens: "SORTANT",
        sujet: "Revue du référencement — Groupe Méridien",
        dateActivite: dansNJours(-2, 11),
        compteId: groupeMeridien.id,
        auteurId: louis.id,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "PRIS",
        rendezVousPrisLe: dansNJours(-10, 9),
        natureCompte: "CLIENT",
      },
      {
        // Un P+ annulé : il compte P+ (le rendez-vous a été obtenu), jamais RDV.
        type: "RDV",
        sens: "SORTANT",
        sujet: "Présentation VECTIO — Méridien Assurances",
        dateActivite: dansNJours(-6, 15),
        compteId: meridienAssurance.id,
        auteurId: commercialParis2.id,
        etapeBusiness: "P_PLUS",
        etatRendezVous: "ANNULE",
        rendezVousPrisLe: dansNJours(-13, 10),
        natureCompte: "PROSPECT",
      },
      {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Cold call — Hélio Énergie",
        compteRendu: "Standard franchi, message laissé à la DSI.",
        dateActivite: dansNJours(-16, 10),
        contactId: respTransfo.id,
        compteId: helioEnergie.id,
        auteurId: commercial.id,
        etapeBusiness: "COLD_CALL",
      },
      {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Cold call — Atlas Conseil",
        compteRendu: "Échange court. À rappeler au premier trimestre.",
        dateActivite: dansNJours(-11, 11),
        compteId: atlasConseil.id,
        auteurId: commercial.id,
        etapeBusiness: "COLD_CALL",
      },
      {
        type: "NOTE",
        sujet: "Référencement fournisseur à renouveler",
        compteRendu:
          "Le référencement cadre arrive à échéance en 2028. Anticiper le dossier " +
          "dès le premier trimestre 2027.",
        dateActivite: dansNJours(-30, 9),
        compteId: groupeMeridien.id,
        auteurId: louis.id,
      },
    ],
  });

  // ---------------------------------------------------------------------------
  //  Tâches — dont une volontairement en retard, pour montrer l'alerte
  // ---------------------------------------------------------------------------
  await db.tache.createMany({
    data: [
      {
        titre: "Relancer Sarah Benali sur les deux CV envoyés",
        description: "Sans retour depuis 5 jours. Proposer un créneau d'entretien.",
        echeanceLe: dansNJours(-1, 9),
        statut: "A_FAIRE",
        priorite: "HAUTE",
        contactId: dirData.id,
        compteId: meridienTech.id,
        besoinId: besoinLakehouse.id,
        assigneAId: louis.id,
      },
      {
        titre: "Préparer la proposition commerciale Nova Retail",
        echeanceLe: dansNJours(0, 17),
        statut: "A_FAIRE",
        priorite: "NORMALE",
        contactId: ctoNova.id,
        compteId: novaRetail.id,
        besoinId: besoinArchitecte.id,
        assigneAId: commercial.id,
      },
      {
        titre: "Appeler Julien Perrot (CDO Méridien Assurances)",
        description: "Premier contact. Entrée possible via Étienne Vasseur.",
        echeanceLe: dansNJours(2, 10),
        statut: "A_FAIRE",
        priorite: "NORMALE",
        compteId: meridienAssurance.id,
        assigneAId: commercial.id,
      },
      {
        titre: "Relancer Nadia Chevalier",
        description: "3 tentatives sans réponse. Dernier essai avant mise en veille.",
        echeanceLe: dansNJours(14, 9),
        statut: "A_FAIRE",
        priorite: "BASSE",
        compteId: helioEnergie.id,
        assigneAId: commercial.id,
      },
      {
        titre: "Envoyer le dossier de référencement à Atlas Conseil",
        echeanceLe: dansNJours(-6, 9),
        statut: "FAITE",
        priorite: "NORMALE",
        termineeLe: dansNJours(-6, 16),
        compteId: atlasConseil.id,
        assigneAId: louis.id,
      },
    ],
  });

  // ---------------------------------------------------------------------------
  //  Candidats — un vivier qui montre chaque situation de l'outil
  // ---------------------------------------------------------------------------
  //  Tous en Sourcing / Préqual et SANS CV : les étapes suivantes s'obtiennent
  //  dans l'application, en remplissant les conditions de passage — c'est ce
  //  qu'il faut essayer. Écrits directement en base comme le reste du jeu,
  //  donc sans ligne de journal.
  const candidatsDemo = [
    {
      // Presque prête pour l'EC1 : il ne manque que le CV.
      prenom: "Léa",
      nom: "Fontaine",
      email: "lea.fontaine@exemple.test",
      telephone: "06 11 22 33 44",
      titre: "Data Engineer",
      competences: "Spark, Python, Databricks, Airflow, SQL",
      seniorite: "SENIOR",
      anneesExperience: 7,
      disponibleLe: dansNJours(20),
      autorisationTravail: "UE",
      typeContrat: "SALARIE",
      pretentionSalaireCentimes: 5_800_000,
      localisation: "Lyon",
      statut: "EN_PROCESS",
      source: "LINKEDIN",
      dateCollecte: ilYAMois(2),
      dernierContactLe: dansNJours(-3),
      leviers: ["PROJET", "TELETRAVAIL"],
    },
    {
      // Titre de séjour qui expire bientôt : alerte sur sa fiche et au tableau de bord.
      prenom: "Karim",
      nom: "Benali",
      email: "karim.benali@exemple.test",
      linkedinUrl: "https://www.linkedin.com/in/karim-benali-demo",
      titre: "Architecte cloud",
      competences: "Azure, Terraform, Kubernetes, AKS",
      seniorite: "SENIOR",
      anneesExperience: 12,
      disponibleLe: dansNJours(45),
      autorisationTravail: "TITRE_SEJOUR",
      titreSejourJusquau: dansNJours(40),
      typeContrat: "FREELANCE",
      pretentionTjm: 750,
      localisation: "Paris",
      statut: "EN_PROCESS",
      source: "COOPTATION",
      dateCollecte: ilYAMois(2),
      dernierContactLe: dansNJours(-10),
      leviers: ["PROJET"],
    },
    {
      // Conservation échue : à traiter dans Administration → Conservation RGPD.
      prenom: "Sophie",
      nom: "Marchand",
      email: "sophie.marchand@exemple.test",
      titre: "Cheffe de projet Data",
      competences: "Power BI, gouvernance des données, agilité",
      seniorite: "CONFIRME",
      localisation: "Nantes",
      statut: "EN_VEILLE",
      source: "JOBBOARD",
      dateCollecte: ilYAMois(30),
      dernierContactLe: ilYAMois(26),
      leviers: [],
    },
    {
      // Échéance de conservation dans moins de 60 jours.
      prenom: "Thomas",
      nom: "Leroy",
      email: "thomas.leroy@exemple.test",
      titre: "Data Analyst",
      competences: "SQL, Python, Tableau",
      seniorite: "JUNIOR",
      localisation: "Bordeaux",
      statut: "EN_VEILLE",
      source: "CANDIDATURE",
      dateCollecte: ilYAMois(23),
      leviers: ["EVOLUTION"],
    },
  ];

  for (const { leviers, ...candidat } of candidatsDemo) {
    await db.candidat.create({
      data: {
        ...candidat,
        ...clesDeDedoublonnage(candidat),
        proprietaireId: recruteuse.id,
        leviers: { create: leviers.map((levier) => ({ levier })) },
      },
    });
  }

  // ---------------------------------------------------------------------------
  //  Consultants et missions — les quatre statuts du cycle de vie
  // ---------------------------------------------------------------------------
  //  Contrairement aux candidats ci-dessus, qui sont là pour qu'on EXERCE le
  //  processus de recrutement, ces deux-là sont déjà passés par tout : ils sont
  //  CONSULTANTS, et leurs missions montrent les quatre statuts d'un coup
  //  d'œil — à démarrer, en cours, terminée, annulée.
  //
  //  Écrit directement en base, donc SANS passer par le cycle de vie : les
  //  règles de passage (ordre de mission, RH+) ne s'appliquent pas ici. Pour
  //  les voir à l'œuvre, il faut faire un R+ puis un D+ dans l'application.
  // ---------------------------------------------------------------------------
  const profilsConsultants = [
    {
      prenom: "Nathan",
      nom: "Perrin",
      email: "nathan.perrin@exemple.test",
      titre: "Data Engineer senior",
      competences: "Spark, Databricks, Python, dbt",
      seniorite: "SENIOR",
      typeContrat: "SALARIE",
      pretentionSalaireCentimes: 5_600_000,
      // Rémunération contractuelle : visible seulement de qui porte la
      // permission des coûts. Un ingénieur d'affaires voit « — réservé », sur la fiche
      // comme dans le journal.
      salaireAnnuelCentimes: 5_400_000,
      localisation: "Paris",
    },
    {
      prenom: "Awa",
      nom: "Diop",
      email: "awa.diop@exemple.test",
      titre: "Ingénieure DevOps",
      competences: "Terraform, Kubernetes, GitLab CI, Go",
      seniorite: "CONFIRME",
      typeContrat: "FREELANCE",
      pretentionTjm: 560,
      localisation: "Lyon",
    },
    {
      prenom: "Yanis",
      nom: "Dubreuil",
      email: "yanis.dubreuil@exemple.test",
      titre: "Développeur back-end",
      competences: "Go, PostgreSQL, gRPC, Kafka",
      seniorite: "CONFIRME",
      typeContrat: "SALARIE",
      pretentionSalaireCentimes: 4_800_000,
      salaireAnnuelCentimes: 4_700_000,
      localisation: "Lyon",
    },
  ];

  const [nathan, awa, yanis] = await Promise.all(
    profilsConsultants.map((consultant) =>
      db.candidat.create({
        data: {
          ...consultant,
          ...clesDeDedoublonnage(consultant),
          etape: "RH_PLUS",
          statut: "CONSULTANT",
          autorisationTravail: "UE",
          consultantDepuisLe: ilYAMois(14),
          rhPlusLe: ilYAMois(15),
          dateCollecte: ilYAMois(16),
          dernierContactLe: dansNJours(-20),
          proprietaireId: recruteuse.id,
        },
      }),
    ),
  );

  // Une mission naît toujours d'un besoin, y compris dans le jeu de
  // démonstration : ces deux besoins gagnés portent l'historique.
  const besoinGagne = await db.besoin.create({
    data: {
      titre: "Data Engineer — socle de données clients",
      compteId: meridienTech.id,
      contactId: dirData.id,
      seniorite: "SENIOR",
      competences: "Spark, Databricks, Python",
      tjmMin: 600,
      tjmMax: 680,
      dureeMois: 18,
      lieu: "Issy-les-Moulineaux",
      statut: "D_PLUS",
      priorite: "NORMALE",
      proprietaireId: commercial.id,
    },
  });

  // Côté CONSULTING : sans mission en cours à Lyon, la comparaison des agences
  // du tableau de bord de direction n'aurait qu'une colonne utile.
  const besoinGagneLyon = await db.besoin.create({
    data: {
      titre: "Développeur back-end — plateforme de paiement",
      compteId: novaRetail.id,
      seniorite: "CONFIRME",
      competences: "Go, PostgreSQL, Kafka",
      tjmMin: 520,
      tjmMax: 580,
      dureeMois: 12,
      lieu: "Lyon",
      entite: "consulting",
      statut: "D_PLUS",
      priorite: "NORMALE",
      proprietaireId: commercialLyon.id,
    },
  });

  const besoinTermine = await db.besoin.create({
    data: {
      titre: "Data Engineer — reprise de l'historique",
      compteId: groupeMeridien.id,
      seniorite: "SENIOR",
      tjmMin: 550,
      tjmMax: 600,
      statut: "D_PLUS",
      priorite: "NORMALE",
      proprietaireId: commercial.id,
    },
  });

  // 1. EN COURS, prolongée une fois : la situation la plus fréquente.
  const missionEnCours = await db.mission.create({
    data: {
      candidatId: nathan.id,
      compteId: meridienTech.id,
      contactId: dirData.id,
      besoinId: besoinGagne.id,
      entite: "mistral",
      agenceId: agenceParis.id,
      // Porté par une ingénieure d'affaires, et non par la direction : c'est
      // ce qui donne de la matière au détail par personne du tableau de bord.
      proprietaireId: commercial.id,
      tjmVendu: 640,
      coutJournalier: 430,
      demarragePrevuLe: ilYAMois(14),
      demarrageReelLe: ilYAMois(14),
      // Fin proche : de quoi voir se déclencher les alertes de renouvellement.
      finPrevueLe: dansNJours(75),
      statut: "EN_COURS",
    },
  });

  await db.renouvellement.create({
    data: {
      missionId: missionEnCours.id,
      prendEffetLe: ilYAMois(8),
      finPrevueLe: dansNJours(75),
      tjmVendu: 640,
      signeLe: ilYAMois(9),
      notes: "Prolongation de 12 mois, tarif inchangé.",
    },
  });

  // Les alertes de renouvellement que le D+ aurait posées. Le jeu de
  // démonstration écrit directement en base, sans passer par le cycle de vie :
  // on les reproduit ici pour qu'elles apparaissent dans « À faire ».
  // Le palier de 90 jours est déjà passé (la fin est à 75 jours), donc absent
  // — exactement ce que ferait `synchroniserAlertesDeFin`.
  await db.tache.createMany({
    data: [60, 30].map((palier) => ({
      titre: `Renouvellement de Nathan Perrin chez Méridien Tech Services — à ${palier} jours de la fin`,
      description:
        palier === 60
          ? "Relancer : la décision se prend maintenant."
          : "Sans renouvellement, chercher la mission suivante.",
      echeanceLe: dansNJours(75 - palier),
      statut: "A_FAIRE",
      priorite: palier === 30 ? "HAUTE" : "NORMALE",
      missionId: missionEnCours.id,
      alerteJours: palier,
      compteId: meridienTech.id,
      besoinId: besoinGagne.id,
      candidatId: nathan.id,
      // Au PORTEUR de la mission, comme le ferait le D+.
      assigneAId: commercial.id,
    })),
  });

  // 2. À DÉMARRER : le client a dit oui, le consultant n'a pas commencé.
  await db.mission.create({
    data: {
      candidatId: awa.id,
      compteId: novaRetail.id,
      contactId: ctoNova.id,
      besoinId: besoinLakehouse.id,
      entite: "mistral",
      agenceId: agenceParis.id,
      proprietaireId: commercialParis2.id,
      tjmVendu: 600,
      coutJournalier: 420,
      demarragePrevuLe: dansNJours(20),
      finPrevueLe: dansNJours(385),
      statut: "A_DEMARRER",
    },
  });

  // 3. TERMINÉE : l'historique, d'où sortiront les statistiques de fin.
  await db.mission.create({
    data: {
      candidatId: nathan.id,
      compteId: groupeMeridien.id,
      besoinId: besoinTermine.id,
      entite: "mistral",
      agenceId: agenceParis.id,
      proprietaireId: commercial.id,
      tjmVendu: 580,
      coutJournalier: 410,
      demarragePrevuLe: ilYAMois(26),
      demarrageReelLe: ilYAMois(26),
      finPrevueLe: ilYAMois(15),
      finReelleLe: ilYAMois(15),
      statut: "TERMINEE",
      motifFin: "FIN_PROJET",
      commentaireFin: "Projet livré. Le client reprend la maintenance en interne.",
    },
  });

  // 3 bis. EN COURS à Lyon, pour que les deux entités aient du chiffre.
  const missionLyon = await db.mission.create({
    data: {
      candidatId: yanis.id,
      compteId: novaRetail.id,
      besoinId: besoinGagneLyon.id,
      entite: "consulting",
      agenceId: agenceLyon.id,
      proprietaireId: commercialLyon.id,
      tjmVendu: 560,
      coutJournalier: 395,
      demarragePrevuLe: ilYAMois(5),
      demarrageReelLe: ilYAMois(5),
      // Fin plus lointaine : elle alimente le palier « 90 jours » sans
      // encombrer le palier le plus urgent.
      finPrevueLe: dansNJours(250),
      statut: "EN_COURS",
    },
  });

  // 4. ANNULÉE AVANT DÉMARRAGE : ce qui se perd entre le « oui » du client et
  //    le premier jour du consultant, et qu'il faut pouvoir analyser.
  await db.mission.create({
    data: {
      candidatId: awa.id,
      compteId: helioEnergie.id,
      besoinId: besoinTermine.id,
      entite: "consulting",
      agenceId: agenceLyon.id,
      proprietaireId: commercialLyon2.id,
      tjmVendu: 560,
      coutJournalier: 390,
      demarragePrevuLe: ilYAMois(3),
      statut: "ANNULEE_AVANT_DEMARRAGE",
      motifAnnulation: "PROJET_GELE",
      commentaireFin: "Projet reporté à l'exercice suivant, deux semaines avant le démarrage.",
    },
  });


  // ---------------------------------------------------------------------------
  //  Pilotage financier — ce que Payfit et Qonto auraient remonté (lot 7)
  // ---------------------------------------------------------------------------
  //  CE JEU CONTIENT DES ANOMALIES, ET C'EST TOUT SON INTÉRÊT. Un jeu de
  //  démonstration parfait afficherait cinq écrans verts, et personne ne
  //  saurait si les contrôles fonctionnent. On place donc exprès :
  //
  //    · un CRA saisi mais NON VALIDÉ sur le dernier mois clos  → contrôle 1
  //    · un mois travaillé et JAMAIS FACTURÉ                    → contrôle 2
  //    · une facture ÉCHUE et impayée                           → contrôle 4
  //    · un écart de facturation SOUS le seuil (frais de
  //      déplacement) : il ne doit PAS déclencher d'alerte      → contrôle 3,
  //      vérifié par son silence
  //    · un client Qonto et un salarié Payfit NON RAPPROCHÉS    → l'écran
  //      « À rapprocher », et la ligne « CA non affecté »
  //
  //  Les contrôles 3 (écart significatif) et 5 (mission sans CRA depuis deux
  //  mois) ne se déclenchent pas ici : il faudrait un troisième consultant en
  //  mission, et gonfler le jeu pour une alerte de plus apprendrait moins que
  //  de voir les autres sur des données qu'on reconnaît. Leurs tests
  //  mécaniques, eux, couvrent les deux (`tests/services/finance-controles.test.ts`).
  //
  //  ÉCRIT DIRECTEMENT EN BASE, comme les missions ci-dessus : on ne passe pas
  //  par la synchronisation ni par le rapprochement. Pour les voir à l'œuvre,
  //  il faut déposer un export dans l'application.
  // ---------------------------------------------------------------------------

  /** Le mois « AAAA-MM » d'il y a `n` mois. Le mois 1 est le dernier CLOS. */
  function moisIlYA(n: number): string {
    // Le 15 du mois, loin des deux bords : ni un changement d'heure ni un mois
    // de 28 jours ne peuvent faire basculer le résultat.
    const date = new Date();
    date.setDate(15);
    date.setMonth(date.getMonth() - n);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }

  /** Les bornes d'un mois « AAAA-MM », en heure locale. */
  function bornesMois(mois: string): { debut: Date; fin: Date } {
    const [annee, numero] = mois.split("-").map(Number);
    return {
      debut: new Date(annee, numero - 1, 1, 9),
      fin: new Date(annee, numero, 0, 18),
    };
  }

  /** Le 5 du mois suivant : la date à laquelle on facture le mois écoulé. */
  function factureLe(mois: string): Date {
    const [annee, numero] = mois.split("-").map(Number);
    return new Date(annee, numero, 5, 10);
  }

  const moisDernier = moisIlYA(1);
  const moisAvant = moisIlYA(2);
  const moisEncoreAvant = moisIlYA(3);

  // Les contrats chez l'outil de paie. Le nom est celui que Payfit écrit, et
  // c'est par lui que le rapprochement se propose.
  const CONTRAT_NATHAN = "c-10428";
  const CONTRAT_YANIS = "c-10517";
  const CONTRAT_INCONNU = "c-10883";

  const synchronise = dansNJours(0, 7);

  /** Un CRA mensuel, tel que l'endpoint de Payfit l'aurait rendu. */
  async function craMensuel(options: {
    contrat: string;
    nom: string;
    mois: string;
    jours: number;
    statut?: string;
    candidatId?: string | null;
  }) {
    return db.craMensuel.create({
      data: {
        sourceExterne: "PAYFIT",
        sourceExterneId: `PAYFIT:cra:${options.contrat}:${options.mois}`,
        synchroniseLe: synchronise,
        salarieExterneId: options.contrat,
        salarieExterneNom: options.nom,
        candidatId: options.candidatId ?? null,
        mois: options.mois,
        // En CENTIÈMES de jour (règle 27) : 20,5 jours → 2050.
        quantiteCentiemes: Math.round(options.jours * 100),
        unite: "JOURS",
        statut: options.statut ?? "VALIDE",
      },
    });
  }

  /** Le coût employeur du mois, reconstitué du journal de paie. */
  async function coutDuMois(options: {
    contrat: string;
    nom: string;
    mois: string;
    euros: number;
    candidatId: string;
  }) {
    return db.coutConsultant.create({
      data: {
        sourceExterne: "PAYFIT",
        sourceExterneId: `PAYFIT:cout:${options.contrat}:${options.mois}`,
        synchroniseLe: synchronise,
        salarieExterneId: options.contrat,
        salarieExterneNom: options.nom,
        candidatId: options.candidatId,
        mois: options.mois,
        coutCentimes: options.euros * 100,
      },
    });
  }

  /** Une facture client, avec ses lignes de prestation. */
  async function factureClient(options: {
    numero: string;
    tiersId: string;
    tiersNom: string;
    tiersTva?: string;
    mois: string;
    compteId?: string | null;
    missionId?: string | null;
    reference?: string | null;
    statut?: string;
    echeanceJours?: number;
    payeLe?: Date | null;
    lignes: { intitule: string; jours: number; tjm: number }[];
  }) {
    const bornes = bornesMois(options.mois);
    const emiseLe = factureLe(options.mois);
    const echeance = new Date(emiseLe);
    echeance.setDate(echeance.getDate() + (options.echeanceJours ?? 30));

    const postes = options.lignes.map((ligne, index) => {
      const quantiteCentiemes = Math.round(ligne.jours * 100);
      const prixUnitaireCentimes = ligne.tjm * 100;
      return {
        rang: index + 1,
        intitule: ligne.intitule,
        quantiteCentiemes,
        unite: "jour",
        prixUnitaireCentimes,
        // Les deux cents s'annulent : jours × TJM en centimes, sans division.
        montantHtCentimes: ligne.tjm * quantiteCentiemes,
        tauxTvaCentiemes: 2000,
        sourceExterne: "QONTO",
        sourceExterneId: `QONTO:facture:${options.numero}:ligne:${index + 1}`,
        synchroniseLe: synchronise,
      };
    });

    const ht = postes.reduce((total, poste) => total + poste.montantHtCentimes, 0);
    const tva = Math.round(ht * 0.2);
    const statut = options.statut ?? (options.payeLe ? "PAYEE" : "A_PAYER");

    return db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        sourceExterneId: `QONTO:facture:${options.numero}`,
        synchroniseLe: synchronise,
        numero: options.numero,
        tiersExterneId: options.tiersId,
        tiersExterneNom: options.tiersNom,
        tiersNumeroTva: options.tiersTva ?? null,
        compteId: options.compteId ?? null,
        missionId: options.missionId ?? null,
        emiseLe,
        echeanceLe: echeance,
        // La période de prestation : c'est ELLE qui rattache la facture au bon
        // mois de CRA, pas la date d'émission.
        prestationDu: bornes.debut,
        prestationAu: bornes.fin,
        montantHtCentimes: ht,
        montantTvaCentimes: tva,
        montantTtcCentimes: ht + tva,
        devise: "EUR",
        statut,
        payeeLe: options.payeLe ?? null,
        montantPayeCentimes: options.payeLe ? ht + tva : 0,
        reference: options.reference ?? null,
        lignes: { create: postes },
      },
    });
  }

  // --- Les CRA, et ce qu'ils coûtent -----------------------------------------

  // Nathan, chez Méridien Tech Services : deux mois validés et facturés, puis
  // le dernier mois clos encore « saisi » — le retard de validation le plus
  // banal, et le contrôle 1 le dit.
  await craMensuel({
    contrat: CONTRAT_NATHAN,
    nom: "Nathan Perrin",
    mois: moisEncoreAvant,
    jours: 21,
    candidatId: nathan.id,
  });
  await craMensuel({
    contrat: CONTRAT_NATHAN,
    nom: "Nathan Perrin",
    mois: moisAvant,
    jours: 20.5,
    candidatId: nathan.id,
  });
  await craMensuel({
    contrat: CONTRAT_NATHAN,
    nom: "Nathan Perrin",
    mois: moisDernier,
    jours: 19,
    statut: "SAISI",
    candidatId: nathan.id,
  });

  // Yanis, à Lyon : le mois dernier est validé mais n'a jamais été facturé.
  // C'est le contrôle 2, et c'est de l'argent qu'on ne réclame pas.
  await craMensuel({
    contrat: CONTRAT_YANIS,
    nom: "Yanis Dubreuil",
    mois: moisAvant,
    jours: 18,
    candidatId: yanis.id,
  });
  await craMensuel({
    contrat: CONTRAT_YANIS,
    nom: "Yanis Dubreuil",
    mois: moisDernier,
    jours: 20,
    candidatId: yanis.id,
  });

  // Un contrat que le CRM ne reconnaît pas : il attend dans « À rapprocher »,
  // sans proposition, parce qu'aucun consultant ne porte ce nom.
  await craMensuel({
    contrat: CONTRAT_INCONNU,
    nom: "Sofiane Benhaddou",
    mois: moisDernier,
    jours: 17,
  });

  // Le coût employeur réel : volontairement DIFFÉRENT du coût journalier saisi
  // sur la mission. L'écart entre marge théorique et marge réelle est
  // précisément ce que le lot sert à voir — ici une mission qui coûte un peu
  // moins que prévu, et une autre un peu plus.
  await coutDuMois({
    contrat: CONTRAT_NATHAN,
    nom: "Nathan Perrin",
    mois: moisEncoreAvant,
    euros: 8_740, // 21 j × 430 € attendus = 9 030 €
    candidatId: nathan.id,
  });
  await coutDuMois({
    contrat: CONTRAT_NATHAN,
    nom: "Nathan Perrin",
    mois: moisAvant,
    euros: 8_610, // 20,5 j × 430 € attendus = 8 815 €
    candidatId: nathan.id,
  });
  await coutDuMois({
    contrat: CONTRAT_YANIS,
    nom: "Yanis Dubreuil",
    mois: moisAvant,
    euros: 7_350, // 18 j × 395 € attendus = 7 110 €
    candidatId: yanis.id,
  });

  // --- Les factures ----------------------------------------------------------

  const anneeCourte = String(new Date().getFullYear()).slice(2);

  // 1. La plus ancienne : ÉCHUE et impayée. Contrôle 4, et l'encours échu du
  //    tableau de bord.
  await factureClient({
    numero: `F${anneeCourte}-0141`,
    tiersId: "cli-meridien-tech",
    tiersNom: "MERIDIEN TECH SERVICES SAS",
    tiersTva: "FR40303265045",
    mois: moisEncoreAvant,
    compteId: meridienTech.id,
    missionId: missionEnCours.id,
    reference: "PO-MTS-2048",
    echeanceJours: 30,
    lignes: [{ intitule: "Prestation Data Engineer", jours: 21, tjm: 640 }],
  });

  // 2. Le mois suivant : payée, avec 200 € de frais en plus des jours. L'écart
  //    de +1,5 % reste SOUS le seuil — le contrôle 3 doit se taire, et c'est
  //    ce silence qu'on vient vérifier.
  await factureClient({
    numero: `F${anneeCourte}-0152`,
    tiersId: "cli-meridien-tech",
    tiersNom: "MERIDIEN TECH SERVICES SAS",
    tiersTva: "FR40303265045",
    mois: moisAvant,
    compteId: meridienTech.id,
    missionId: missionEnCours.id,
    reference: "PO-MTS-2048",
    payeLe: factureLe(moisDernier),
    lignes: [
      { intitule: "Prestation Data Engineer", jours: 20.5, tjm: 640 },
      // 200 € de frais : une astreinte ou un déplacement gonfle légitimement
      // une facture au-delà des jours × TJM.
      { intitule: "Frais de déplacement", jours: 1, tjm: 200 },
    ],
  });

  // 3. Lyon, le mois d'avant : payée, pour que CONSULTING ait du chiffre.
  //    Le mois DERNIER de Yanis, lui, reste non facturé (contrôle 2).
  await factureClient({
    numero: `F${anneeCourte}-0153`,
    tiersId: "cli-nova-retail",
    tiersNom: "NOVA RETAIL SA",
    mois: moisAvant,
    compteId: novaRetail.id,
    missionId: missionLyon.id,
    reference: "CMD-NOVA-77",
    payeLe: factureLe(moisDernier),
    lignes: [{ intitule: "Prestation développeur back-end", jours: 18, tjm: 560 }],
  });

  // 4. Une facture qu'AUCUNE mission ne porte, pour un client que le CRM
  //    connaît sous un autre nom. Elle apparaît en « CA non affecté » et dans
  //    « À rapprocher », où la forme juridique retirée fait proposer le bon
  //    compte (`nomCommercial`).
  await factureClient({
    numero: `F${anneeCourte}-0160`,
    tiersId: "cli-atlas",
    tiersNom: "ATLAS CONSEIL SAS",
    mois: moisDernier,
    lignes: [{ intitule: "Prestation conseil", jours: 6, tjm: 750 }],
  });

  // --- Les encaissements -----------------------------------------------------

  // Les deux factures payées, vues depuis le relevé. Qonto ne relie pas une
  // transaction à une facture : la référence est ce qui permet de les
  // rapprocher, et le CRM l'utilise quand elle correspond.
  for (const numero of [`F${anneeCourte}-0152`, `F${anneeCourte}-0153`]) {
    const facture = await db.factureClient.findUniqueOrThrow({
      where: { sourceExterneId: `QONTO:facture:${numero}` },
    });
    await db.paiement.create({
      data: {
        sourceExterne: "QONTO",
        sourceExterneId: `QONTO:paiement:${numero}`,
        synchroniseLe: synchronise,
        factureId: facture.id,
        factureExterneRef: numero,
        recuLe: facture.payeeLe ?? factureLe(moisDernier),
        montantCentimes: facture.montantTtcCentimes,
        libelle: `VIR ${facture.tiersExterneNom}`,
      },
    });
  }

  // --- Les rapprochements déjà confirmés -------------------------------------

  //  Ils expliquent pourquoi les lignes ci-dessus sont rattachées : sans eux,
  //  tout serait « non affecté ». Les deux qui MANQUENT volontairement — le
  //  contrat de Sofiane Benhaddou et le client Atlas — sont ce qui remplit
  //  l'écran « À rapprocher ».
  await db.rapprochementFinancier.createMany({
    data: [
      {
        typeRapprochement: "CONSULTANT",
        sourceExterne: "PAYFIT",
        cleExterne: CONTRAT_NATHAN,
        libelleExterne: "Nathan Perrin",
        candidatId: nathan.id,
        confirmeParId: louis.id,
      },
      {
        typeRapprochement: "CONSULTANT",
        sourceExterne: "PAYFIT",
        cleExterne: CONTRAT_YANIS,
        libelleExterne: "Yanis Dubreuil",
        candidatId: yanis.id,
        confirmeParId: louis.id,
      },
      {
        typeRapprochement: "CLIENT",
        sourceExterne: "QONTO",
        cleExterne: "cli-meridien-tech",
        libelleExterne: "MERIDIEN TECH SERVICES SAS",
        compteId: meridienTech.id,
        confirmeParId: louis.id,
      },
      {
        typeRapprochement: "CLIENT",
        sourceExterne: "QONTO",
        cleExterne: "cli-nova-retail",
        libelleExterne: "NOVA RETAIL SA",
        compteId: novaRetail.id,
        confirmeParId: louis.id,
      },
      {
        typeRapprochement: "MISSION",
        sourceExterne: "QONTO",
        cleExterne: "po-mts-2048",
        libelleExterne: "PO-MTS-2048",
        missionId: missionEnCours.id,
        confirmeParId: louis.id,
      },
      {
        typeRapprochement: "MISSION",
        sourceExterne: "QONTO",
        cleExterne: "cmd-nova-77",
        libelleExterne: "CMD-NOVA-77",
        missionId: missionLyon.id,
        confirmeParId: louis.id,
      },
    ],
  });

  // --- La trace des lectures -------------------------------------------------

  //  De quoi afficher « synchro il y a deux heures » sur les écrans
  //  financiers : sans ligne de synchronisation, ils annonceraient des
  //  chiffres sans dire de quand ils datent.
  await db.synchroFinanciere.createMany({
    data: (
      [
        ["PAYFIT", "CRA", 5, 5],
        ["PAYFIT", "COUTS", 3, 3],
        ["QONTO", "FACTURES", 4, 4],
        ["QONTO", "PAIEMENTS", 2, 2],
      ] as const
    ).map(([source, objet, lues, ecrites]) => ({
      sourceExterne: source,
      connecteur: "fichier",
      objet,
      demandeParId: louis.id,
      debutLe: synchronise,
      finLe: synchronise,
      lignesLues: lues,
      lignesEcrites: ecrites,
      lignesInchangees: 0,
      lignesEcartees: 0,
      succes: true,
    })),
  });

  // ---------------------------------------------------------------------------
  //  De quoi remplir l'entonnoir business
  // ---------------------------------------------------------------------------
  //  Les trois dernières marches — RT, R+, D+ — viennent des positionnements
  //  et des missions. Sans quelques RT datés, l'entonnoir du tableau de bord
  //  s'arrêterait aux rendez-vous, et l'on ne verrait jamais les taux de
  //  transformation qui en font tout l'intérêt.
  //
  //  Les dates sont RÉPARTIES SUR PLUSIEURS SEMAINES, parce que l'entonnoir
  //  se lit par semaine : tout concentrer sur un seul jour donnerait une
  //  colonne et sept vides.
  // ---------------------------------------------------------------------------
  await db.positionnement.createMany({
    data: [
      {
        // RT puis R+ : c'est ce positionnement qui a produit la mission en
        // cours de Nathan.
        besoinId: besoinGagne.id,
        candidatId: nathan.id,
        proprietaireId: recruteuse.id,
        etape: "R_PLUS",
        tjmVendu: 640,
        demarragePrevuLe: ilYAMois(14),
        creeLe: dansNJours(-38),
        rtLe: dansNJours(-38),
        rPlusLe: dansNJours(-31),
      },
      {
        besoinId: besoinGagneLyon.id,
        candidatId: yanis.id,
        proprietaireId: commercialLyon.id,
        etape: "R_PLUS",
        tjmVendu: 560,
        demarragePrevuLe: ilYAMois(5),
        creeLe: dansNJours(-24),
        rtLe: dansNJours(-24),
        rPlusLe: dansNJours(-17),
      },
      {
        // Un RT toujours en attente : il remonte dans « Mes RT » et sur
        // l'écran du jour de Camille.
        besoinId: besoinLakehouse.id,
        candidatId: awa.id,
        proprietaireId: commercial.id,
        etape: "RT",
        // Le CV est parti trois jours avant le RT (lot 10a).
        creeLe: dansNJours(-14),
        rtLe: dansNJours(-11),
      },
      {
        // Lot 10a : un CV envoyé, sans RT encore — le besoin est « shooté ».
        besoinId: besoinDataAnalyst.id,
        candidatId: awa.id,
        proprietaireId: commercial.id,
        etape: "SHOOTE",
        creeLe: dansNJours(-4),
      },
      {
        // Un refus, pour que le pipeline ne soit pas qu'une suite de succès.
        besoinId: besoinArchitecte.id,
        candidatId: nathan.id,
        proprietaireId: commercialParis2.id,
        etape: "REFUSE",
        motifRefus: "TARIF",
        commentaireRefus: "Le client visait 150 € de moins par jour.",
        creeLe: dansNJours(-18),
        rtLe: dansNJours(-18),
        refuseLe: dansNJours(-9),
      },
    ],
  });

  // ---------------------------------------------------------------------------
  //  Objectifs répartis en cascade et réglages du pilotage (lot 10a)
  // ---------------------------------------------------------------------------
  //  Louis, au sommet, fixe l'objectif de son périmètre et le répartit entre
  //  Thomas et Sofia ; chacun répartit à son tour. Sa PART se calcule.
  //  Sofia a attribué plus qu'elle n'a reçu sur les P+ : l'alerte (part
  //  négative) est visible dès l'ouverture de « Fixer les objectifs ».
  // ---------------------------------------------------------------------------
  await db.parametresPilotage.upsert({
    where: { id: "GENERAL" },
    create: { id: "GENERAL" },
    // La conversion des objectifs se rejoue à chaque jeu de démonstration :
    // ses anciens objectifs viennent d'être recréés.
    update: { seuilBesoinsPause: 10, seuilRdvTroisSemaines: 6, seuilAppelsParJour: 15, jourPointHebdo: 1, objectifsConvertisLe: null },
  });

  // Une mission à temps partiel : elle compte pour 0,6 ETP.
  await db.mission.update({ where: { id: missionLyon.id }, data: { tauxOccupation: 60 } });

  const debutDe = (periodicite: "SEMAINE" | "MOIS" | "TRIMESTRE") => clePeriode(new Date(), periodicite);
  const objectif = (
    utilisateurId: string,
    fixeParId: string,
    periodicite: "SEMAINE" | "MOIS" | "TRIMESTRE",
    indicateur: string,
    cible: number,
    prospectsSeulement = false,
  ) => ({
    utilisateurId,
    fixeParId,
    periodicite,
    debutPeriode: debutDe(periodicite),
    indicateur,
    cible,
    prospectsSeulement,
  });

  await db.objectif.createMany({
    data: [
      // Louis, sans responsable : il fixe l'objectif de tout son périmètre.
      objectif(louis.id, louis.id, "MOIS", "P_PLUS", 40),
      objectif(louis.id, louis.id, "MOIS", "D_PLUS", 3),
      objectif(louis.id, louis.id, "MOIS", "CA", 8_000_000),
      objectif(louis.id, louis.id, "TRIMESTRE", "ETP", 600),
      // Ce qu'il attribue à ses n-1 directs : sa part est le reste.
      objectif(directionParis.id, louis.id, "MOIS", "P_PLUS", 20),
      objectif(directionLyon.id, louis.id, "MOIS", "P_PLUS", 12),
      objectif(directionParis.id, louis.id, "TRIMESTRE", "ETP", 300),
      objectif(directionLyon.id, louis.id, "TRIMESTRE", "ETP", 200),
      // Thomas répartit ce qu'il a reçu — en cascade.
      objectif(commercial.id, directionParis.id, "MOIS", "P_PLUS", 8),
      objectif(commercialParis2.id, directionParis.id, "MOIS", "P_PLUS", 6),
      objectif(commercial.id, directionParis.id, "SEMAINE", "COLD_CALL", 60),
      objectif(commercial.id, directionParis.id, "SEMAINE", "RDV", 3),
      objectif(commercialParis2.id, directionParis.id, "SEMAINE", "COLD_CALL", 50),
      // Sofia attribue 14 sur 12 reçus : part négative, alerte.
      objectif(commercialLyon.id, directionLyon.id, "MOIS", "P_PLUS", 8),
      objectif(commercialLyon2.id, directionLyon.id, "MOIS", "P_PLUS", 6),
    ],
  });

  // ---------------------------------------------------------------------------
  //  Ma journée et tableau de bord (lot 10b)
  // ---------------------------------------------------------------------------
  //  De quoi voir les trois états de « Ma journée » et une grille d'activité
  //  remplie, dates toujours relatives à aujourd'hui :
  //    · Camille (Manager) — ÉQUILIBRÉE : six rendez-vous sur trois semaines,
  //      un D+ cette semaine, des objectifs de semaine fixés par Thomas, et un
  //      Alternant sous elle (Antoine), donc une équipe dans son tableau de bord ;
  //    · Antoine (Alternant) — AGENDA À REMPLIR : aucun rendez-vous à venir ;
  //    · Nour (Manager) — FOCUS BESOINS : un seuil personnel de pause à deux
  //      besoins (réglage du lot 10a), et deux besoins ouverts.
  // ---------------------------------------------------------------------------
  const alternant = await db.utilisateur.create({
    data: {
      email: "antoine.leroy@vectio-mistral.com",
      prenom: "Antoine",
      nom: "Leroy",
      intitulePoste: "Alternant business",
      habilitationId: habilitation("MANAGER"),
      responsableId: commercial.id,
      agenceId: agenceParis.id,
      societes: { create: [{ societeCode: "mistral" }] },
    },
  });
  await db.utilisateur.update({ where: { id: commercial.id }, data: { intitulePoste: "Business Manager" } });

  // ---------------------------------------------------------------------------
  //  Lot « Variable » — postes et barèmes de DÉMONSTRATION (date d'effet
  //  01/01/2026). En base réelle, rien n'est pré-rempli : ces montants sont
  //  ceux que Louis a donnés pour le Business Manager et l'Alternant. Les
  //  postes payés sur la marge n'ont PAS de barème ici : leurs valeurs ne
  //  sont pas fixées, et aucune ne doit être inventée.
  // ---------------------------------------------------------------------------
  const posteId = new Map<string, string>();
  for (const initial of POSTES_INITIAUX) {
    const poste = await db.poste.upsert({
      where: { code: initial.code },
      update: {},
      create: initial,
    });
    posteId.set(initial.code, poste.id);
  }
  const DEBUT_ANNEE = "2026-01-01";
  const affectations: [string, string][] = [
    [sabine.id, "DIRECTEUR"],
    [directionParis.id, "BUSINESS_UNIT_MANAGER"],
    [directionLyon.id, "BUSINESS_UNIT_MANAGER"],
    [commercial.id, "BUSINESS_MANAGER"],
    [commercialParis2.id, "BUSINESS_MANAGER"],
    [commercialLyon.id, "BUSINESS_MANAGER"],
    [commercialLyon2.id, "BUSINESS_MANAGER"],
    [alternant.id, "ALTERNANT"],
  ];
  for (const [utilisateurId, code] of affectations) {
    await db.posteUtilisateur.create({
      data: { utilisateurId, posteId: posteId.get(code)!, du: DEBUT_ANNEE, fixeParId: louis.id },
    });
    await db.lettreObjectifs.create({
      data: { utilisateurId, annee: 2026, signeeLe: "2026-01-15", saisieParId: louis.id },
    });
  }
  const prime = (type: string, montantCentimes: number, reglages: { joursAcquisition?: number; delaiMois?: number } = {}) => ({
    type,
    active: true,
    montantCentimes,
    ...reglages,
  });
  await db.bareme.create({
    data: {
      posteId: posteId.get("BUSINESS_MANAGER")!,
      dateEffet: DEBUT_ANNEE,
      modifieParId: louis.id,
      composantes: {
        create: [
          prime("PRIME_DEMARRAGE", 100_000, { joursAcquisition: 60 }),
          prime("PRIME_OUVERTURE", 150_000),
          prime("PRIME_CONFIRMATION", 50_000, { delaiMois: 12 }),
          {
            type: "BONUS_TRIMESTRIEL",
            active: true,
            paliers: {
              create: [
                { seuil: 2, montantCentimes: 100_000 },
                { seuil: 4, montantCentimes: 250_000 },
              ],
            },
          },
        ],
      },
    },
  });
  await db.bareme.create({
    data: {
      posteId: posteId.get("ALTERNANT")!,
      dateEffet: DEBUT_ANNEE,
      modifieParId: louis.id,
      composantes: { create: [prime("PRIME_DEMARRAGE", 50_000, { joursAcquisition: 60 })] },
    },
  });

  /** Le lundi de la semaine en cours, à minuit. */
  const lundiCourant = (() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return date;
  })();
  const jourDeSemaine = (semaine: number, jour: number, heure: number) => {
    const date = new Date(lundiCourant);
    date.setDate(date.getDate() + semaine * 7 + jour);
    date.setHours(heure, 0, 0, 0);
    return date;
  };
  const maintenantSeed = new Date();

  // L'HISTORIQUE DES COLD CALLS, semaine par semaine (quatre passées et la
  // semaine en cours, jusqu'à aujourd'hui) : de quoi colorer la grille.
  const appelsParSemaine: [string, number[]][] = [
    [commercial.id, [61, 58, 40, 64, 31]],
    [alternant.id, [22, 35, 41, 52, 20]],
    [commercialParis2.id, [38, 42, 25, 44, 18]],
  ];
  const appels: {
    type: string;
    sens: string;
    sujet: string;
    dateActivite: Date;
    etapeBusiness: string;
    auteurId: string;
    compteId: string;
  }[] = [];
  for (const [auteurId, volumes] of appelsParSemaine) {
    volumes.forEach((volume, index) => {
      const semaine = index - 4;
      // Les jours ouvrés déjà passés de la semaine (tous, pour une semaine close).
      const jours = [0, 1, 2, 3, 4].filter((jour) => jourDeSemaine(semaine, jour, 9) <= maintenantSeed);
      if (jours.length === 0) return;
      for (let i = 0; i < volume; i += 1) {
        appels.push({
          type: "APPEL",
          sens: "SORTANT",
          sujet: "Cold call",
          dateActivite: jourDeSemaine(semaine, jours[i % jours.length], 9 + (i % 8)),
          etapeBusiness: "COLD_CALL",
          auteurId,
          compteId: i % 2 === 0 ? helioEnergie.id : novaRetail.id,
        });
      }
    });
  }
  await db.activite.createMany({ data: appels });

  // DES RENDEZ-VOUS PRIS ces dernières semaines (des P+), réalisés pour
  // ceux dont le jour est passé — et ceux de Camille à venir (son agenda).
  const rendezVous: {
    auteurId: string;
    prisLe: Date;
    le: Date;
    compteId: string;
    nature: string;
  }[] = [
    { auteurId: commercial.id, prisLe: jourDeSemaine(-3, 1, 10), le: jourDeSemaine(-2, 2, 10), compteId: helioEnergie.id, nature: "PROSPECT" },
    { auteurId: commercial.id, prisLe: jourDeSemaine(-2, 0, 11), le: jourDeSemaine(-1, 3, 14), compteId: novaRetail.id, nature: "CLIENT" },
    { auteurId: alternant.id, prisLe: jourDeSemaine(-1, 2, 15), le: jourDeSemaine(-1, 4, 10), compteId: helioEnergie.id, nature: "PROSPECT" },
    { auteurId: commercial.id, prisLe: jourDeSemaine(-1, 1, 9), le: jourDeSemaine(1, 0, 10), compteId: helioEnergie.id, nature: "PROSPECT" },
    { auteurId: commercial.id, prisLe: jourDeSemaine(-1, 4, 9), le: jourDeSemaine(1, 3, 14), compteId: novaRetail.id, nature: "CLIENT" },
    { auteurId: commercial.id, prisLe: jourDeSemaine(0, 0, 9), le: jourDeSemaine(2, 1, 11), compteId: helioEnergie.id, nature: "PROSPECT" },
    { auteurId: commercial.id, prisLe: jourDeSemaine(0, 0, 10), le: jourDeSemaine(2, 3, 9), compteId: novaRetail.id, nature: "CLIENT" },
    { auteurId: commercial.id, prisLe: jourDeSemaine(0, 0, 11), le: jourDeSemaine(0, 4, 16), compteId: helioEnergie.id, nature: "PROSPECT" },
  ];
  await db.activite.createMany({
    data: rendezVous.map((rdv) => ({
      type: "RDV",
      sens: "SORTANT",
      sujet: "Rendez-vous de découverte",
      dateActivite: rdv.le,
      etapeBusiness: "P_PLUS",
      // Un rendez-vous dont le jour est passé a eu lieu ; les autres sont pris.
      etatRendezVous: rdv.le < maintenantSeed ? "REALISE" : "PRIS",
      compteRendu: rdv.le < maintenantSeed ? "Besoin data identifié, à relancer en fin de mois." : null,
      rendezVousPrisLe: rdv.prisLe,
      natureCompte: rdv.nature,
      auteurId: rdv.auteurId,
      compteId: rdv.compteId,
    })),
  });

  // UN D+ CETTE SEMAINE pour Camille : un consultant en RH+, une mission
  // « à démarrer » vendredi. Pas d'ordre de mission déposé : la checklist le
  // montre à cocher, comme l'accueil client.
  const ines = await db.candidat.create({
    data: {
      prenom: "Inès",
      nom: "Morel",
      email: "ines.morel@exemple.test",
      ...clesDeDedoublonnage({ prenom: "Inès", nom: "Morel" }),
      titre: "Architecte Cloud AWS",
      seniorite: "SENIOR",
      typeContrat: "SALARIE",
      etape: "RH_PLUS",
      autorisationTravail: "UE",
      rhPlusLe: dansNJours(-10),
      dateCollecte: dansNJours(-40),
      proprietaireId: recruteuse.id,
    },
  });
  const besoinCloud = await db.besoin.create({
    data: {
      titre: "Architecte Cloud AWS — plateforme e-commerce",
      compteId: novaRetail.id,
      contactId: ctoNova.id,
      entite: "mistral",
      statut: "R_PLUS",
      proprietaireId: commercial.id,
      dateDebut: jourDeSemaine(0, 4, 9),
    },
  });
  await db.mission.create({
    data: {
      candidatId: ines.id,
      compteId: novaRetail.id,
      contactId: ctoNova.id,
      besoinId: besoinCloud.id,
      entite: "mistral",
      agenceId: agenceParis.id,
      proprietaireId: commercial.id,
      tjmVendu: 720,
      coutJournalier: 480,
      demarragePrevuLe: jourDeSemaine(0, 4, 9),
      finPrevueLe: jourDeSemaine(52, 4, 9),
      statut: "A_DEMARRER",
    },
  });

  // NOUR EN FOCUS BESOINS : un seuil personnel bas, et deux besoins ouverts.
  await db.utilisateur.update({ where: { id: commercialParis2.id }, data: { seuilBesoinsPause: 2 } });
  await db.besoin.createMany({
    data: [
      { titre: "DevOps AWS", compteId: meridienAssurance.id, entite: "mistral", statut: "OUVERT", proprietaireId: commercialParis2.id },
      { titre: "Chef de projet Data", compteId: meridienAssurance.id, entite: "mistral", statut: "OUVERT", proprietaireId: commercialParis2.id },
    ],
  });

  // LES OBJECTIFS DE LA SEMAINE de Camille (fixés par Thomas, en plus des
  // cold calls et RDV déjà posés) et ceux qu'elle confie à Antoine — sa part
  // se calcule. Et un objectif MENSUEL de besoins : la grille le ramène à la
  // semaine.
  await db.objectif.createMany({
    data: [
      objectif(commercial.id, directionParis.id, "SEMAINE", "P_PLUS", 3),
      objectif(commercial.id, directionParis.id, "SEMAINE", "RT", 4),
      objectif(commercial.id, directionParis.id, "SEMAINE", "R_PLUS", 1),
      objectif(commercial.id, directionParis.id, "MOIS", "BESOIN", 8),
      objectif(alternant.id, commercial.id, "SEMAINE", "COLD_CALL", 25),
      objectif(alternant.id, commercial.id, "SEMAINE", "P_PLUS", 1),
    ],
  });
  // Les mêmes objectifs de semaine sur les quatre semaines passées : sans
  // eux, l'historique de la grille resterait sans couleur.
  await db.objectif.createMany({
    data: [-4, -3, -2, -1].flatMap((semaine) =>
      (
        [
          [commercial.id, directionParis.id, "COLD_CALL", 60],
          [commercial.id, directionParis.id, "P_PLUS", 3],
          [commercial.id, directionParis.id, "RDV", 3],
          [alternant.id, commercial.id, "COLD_CALL", 25 + (semaine + 4) * 5],
          [alternant.id, commercial.id, "P_PLUS", 1],
          [commercialParis2.id, directionParis.id, "COLD_CALL", 50],
        ] as const
      ).map(([utilisateurId, fixeParId, indicateur, cible]) => ({
        utilisateurId,
        fixeParId,
        periodicite: "SEMAINE",
        debutPeriode: clePeriode(jourDeSemaine(semaine, 0, 9), "SEMAINE"),
        indicateur,
        cible,
        prospectsSeulement: false,
      })),
    ),
  });

  // ---------------------------------------------------------------------------
  //  Conversion des objectifs du lot 10a (lot « Objectifs : cohérence »)
  // ---------------------------------------------------------------------------
  //  Les objectifs ci-dessus sont posés à l'ANCIENNE (une cible par période),
  //  puis convertis par le service, comme Louis le fera depuis
  //  l'Administration : la démo montre le nouveau modèle, et l'aperçu de la
  //  conversion reste lisible (l'ancienne table n'est pas touchée). Camille a
  //  un objectif hebdo ET mensuel de P+ : le conflit est visible dans l'aperçu.
  // ---------------------------------------------------------------------------
  const fondateur = HABILITATIONS_INITIALES.find((habilitation) => habilitation.code === "COSMIC_FOUNDER")!;
  const conversion = await convertirObjectifs(
    {
      utilisateurId: louis.id,
      habilitation: {
        id: "demonstration",
        nom: fondateur.nom,
        permissions: new Set(fondateur.permissions),
        portee: fondateur.portee,
      },
      entite: "mistral",
      societes: { codes: [], toutLeGroupe: true },
      origine: "IMPORT",
    },
    maintenantSeed,
  );
  if (!conversion.succes) throw new Error(`Conversion des objectifs : ${conversion.message}`);

  // ---------------------------------------------------------------------------
  //  Points hebdo (lot 10f)
  // ---------------------------------------------------------------------------
  // TOUT LE MONDE EST ARRIVÉ IL Y A UN AN : une fiche créée aujourd'hui ne
  // doit aucun point pour les semaines passées (règle 31), et la démo n'aurait
  // ni historique ni retard à montrer.
  await db.utilisateur.updateMany({ data: { creeLe: new Date(maintenantSeed.getTime() - 365 * 86_400_000) } });
  const semaineDemo = (decalage: number) => clePeriode(jourDeSemaine(decalage, 0, 9), "SEMAINE");
  await db.pointHebdo.createMany({
    data: [
      // Camille : la semaine d'avant, envoyée puis validée par Thomas.
      {
        utilisateurId: commercial.id,
        semaine: semaineDemo(-2),
        statut: "VALIDE",
        reussites: "R+ d'Inès chez Nova Retail, et trois nouveaux besoins.",
        blocages: "Retour client lent sur un RT chez Méridien. Pas assez de candidats Data disponibles.",
        priorites: "Sécuriser le démarrage d'Inès. Sourcer deux Data Engineers. Relancer Marc Lefèvre.",
        envoyeLe: jourDeSemaine(-1, 0, 10),
        valideLe: jourDeSemaine(-1, 1, 9),
        valideParId: directionParis.id,
        commentaire: "Très belle semaine sur les RT. Attention aux RDV réalisés : bloque deux créneaux terrain.",
        commenteParId: directionParis.id,
      },
      // Camille : la semaine écoulée, envoyée, à valider par Thomas.
      {
        utilisateurId: commercial.id,
        semaine: semaineDemo(-1),
        statut: "REMPLI",
        reussites: "Deux RT présentés chez Méridien.",
        blocages: "Peu de temps pour la prospection avec le démarrage d'Inès.",
        priorites: "Deux RDV grands comptes ; finaliser le staffing Data.",
        envoyeLe: jourDeSemaine(0, 0, 10),
      },
      // Antoine : en congés la semaine d'avant, déclaré par Camille.
      {
        utilisateurId: alternant.id,
        semaine: semaineDemo(-2),
        statut: "NON_CONCERNE",
        nonConcerneMotif: "CONGES",
        nonConcerneParId: commercial.id,
      },
      // Nour : un brouillon commencé.
      {
        utilisateurId: commercialParis2.id,
        semaine: semaineDemo(-1),
        statut: "A_REMPLIR",
        reussites: "Deux nouveaux besoins chez Méridien Assurances.",
      },
    ],
  });

  // ---------------------------------------------------------------------------
  //  Récapitulatif
  // ---------------------------------------------------------------------------
  const [
    nbComptes,
    nbContacts,
    nbListes,
    nbBesoins,
    nbActivites,
    nbTaches,
    nbCandidats,
    nbMissions,
    nbPositionnements,
    nbCra,
    nbFactures,
    nbRapprochements,
  ] =
    await Promise.all([
      db.compte.count(),
      db.contact.count(),
      db.liste.count(),
      db.besoin.count(),
      db.activite.count(),
      db.tache.count(),
      db.candidat.count(),
      db.mission.count(),
      db.positionnement.count(),
      db.craMensuel.count(),
      db.factureClient.count(),
      db.rapprochementFinancier.count(),
    ]);

  // ACCÈS PARTAGÉS (lot 9d) : la règle de la reprise, appliquée au jeu. Qui
  // porte une affaire sur le compte d'une autre société reçoit l'accès à ce
  // compte — sans lui, il perdrait le compte de ses propres besoins.
  const affaires = [
    ...(await db.besoin.findMany({ select: { compteId: true, proprietaireId: true, entite: true } })),
    ...(await db.mission.findMany({ select: { compteId: true, proprietaireId: true, entite: true } })),
  ];
  const deja = new Set<string>();
  for (const affaire of affaires) {
    if (!affaire.proprietaireId) continue;
    const compte = await db.compte.findUniqueOrThrow({ where: { id: affaire.compteId }, select: { entite: true } });
    const siennes = await db.utilisateurSociete.findMany({
      where: { utilisateurId: affaire.proprietaireId },
      select: { societeCode: true },
    });
    const couvert = siennes.some((s) => s.societeCode === compte.entite || s.societeCode === "groupe");
    const cle = `${affaire.compteId}:${affaire.proprietaireId}`;
    if (affaire.entite === compte.entite || couvert || deja.has(cle)) continue;
    deja.add(cle);
    await db.accesCompte.create({
      data: {
        compteId: affaire.compteId,
        utilisateurId: affaire.proprietaireId,
        niveau: "ECRITURE",
        statut: "ACCORDE",
        motif: "Porte une affaire sur ce compte.",
        decideParId: louis.id,
        decideLe: new Date(),
      },
    });
  }

  // Lot « Variable » : les missions de démonstration sont écrites directement
  // en base, sans passer par le D+ qui fige leur porteur. On le fige ici,
  // comme la migration l'a fait pour les missions déjà démarrées.
  for (const mission of await db.mission.findMany({
    where: { demarrageReelLe: { not: null } },
    select: { id: true, proprietaireId: true },
  })) {
    await db.mission.update({ where: { id: mission.id }, data: { porteurAuDPlusId: mission.proprietaireId } });
  }

  // 09/12/2026 : les candidats de démonstration sont écrits directement en
  // base ; « Sourcé par » y vaut leur porteur, comme la migration l'a fait
  // pour les fiches existantes. Karim a été coopté (la fiche le montre).
  for (const candidat of await db.candidat.findMany({
    where: { sourceParId: null, proprietaireId: { not: null } },
    select: { id: true, proprietaireId: true },
  })) {
    await db.candidat.update({ where: { id: candidat.id }, data: { sourceParId: candidat.proprietaireId } });
  }
  await db.candidat.updateMany({ where: { email: "karim.benali@exemple.test" }, data: { coopteParNom: "Julien Morel" } });

  console.log(
    `✅ Terminé : ${nbComptes} comptes, ${nbContacts} contacts, ${nbListes} listes, ` +
      `${nbBesoins} besoins, ${nbActivites} échanges, ${nbTaches} tâches, ` +
      `${nbCandidats} candidats, ${nbPositionnements} positionnements, ${nbMissions} missions, ` +
      `${nbCra} CRA, ${nbFactures} factures, ${nbRapprochements} rapprochements.`,
  );
}

main()
  .catch((erreur) => {
    console.error("❌ Échec de l'initialisation :", erreur);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
