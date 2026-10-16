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
import { exigerBaseLocale } from "../src/lib/garde-base-locale";
import { clesDeDedoublonnage } from "../src/lib/dedoublonnage";

// Des fiches fictives n'ont rien à faire dans une base en ligne : la commande
// refuse de s'exécuter ailleurs que sur le poste (voir `garde-base-locale.ts`).
exigerBaseLocale("npm run db:seed");

const db = creerClientPrisma();

async function main() {
  console.log("🌱 Initialisation du jeu de démonstration VECTIO CRM…");

  // ---------------------------------------------------------------------------
  // On repart d'une base propre. L'ordre de suppression respecte les contraintes
  // de clés étrangères : les tables de liaison d'abord, les tables pivots après.
  // Le journal part aussi : il décrirait des fiches qui n'existent plus. Le
  // jeu de démonstration, écrit directement en base, n'y laisse aucune ligne :
  // ses fiches affichent un journal vide jusqu'à leur première modification.
  // ---------------------------------------------------------------------------
  await db.journalModification.deleteMany();
  await db.contactDansListe.deleteMany();
  await db.tagSurContact.deleteMany();
  await db.tagSurCompte.deleteMany();
  await db.tache.deleteMany();
  await db.activite.deleteMany();
  // Recrutement : ce qui se rattache à un candidat ou à un besoin d'abord.
  // Les fichiers de `.documents/` ne sont pas touchés : ce sont des fichiers
  // de démonstration orphelins, sans conséquence.
  await db.entretien.deleteMany();
  await db.renouvellement.deleteMany();
  await db.document.deleteMany();
  await db.mission.deleteMany();
  await db.positionnement.deleteMany();
  await db.levierCandidat.deleteMany();
  await db.candidat.deleteMany();
  await db.besoin.deleteMany();
  await db.contact.deleteMany();
  await db.liste.deleteMany();
  await db.tag.deleteMany();
  await db.importBatch.deleteMany();
  await db.compte.deleteMany();
  await db.utilisateur.deleteMany();
  await db.agence.deleteMany();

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
  //  (rôle ADMIN, le seul qui distribue les rôles), Sabine le dirige (rôle
  //  DIRECTION). Sans elle, le rôle DIRECTION ne serait jamais exercé dans le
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
  const louis = await db.utilisateur.create({
    data: {
      email: "louis.dubarry@vectio-consulting.com",
      prenom: "Louis",
      nom: "Dubarry",
      // ADMIN parce que c'est lui qui administre l'outil ; son périmètre est
      // total, comme celui de la direction.
      role: "ADMIN",
    },
  });

  // Créée mais jamais référencée ensuite : la direction ne porte ni besoin ni
  // mission (voir plus haut). Elle existe pour qu'on puisse se connecter en
  // DIRECTION depuis le menu « Vous êtes » et vérifier ce que ce rôle voit.
  await db.utilisateur.create({
    data: {
      email: "sabine.roussel@vectio-consulting.com",
      prenom: "Sabine",
      nom: "Roussel",
      // Périmètre total et vue groupe, mais aucun droit d'administration :
      // changer un rôle reste réservé à l'ADMIN.
      role: "DIRECTION",
    },
  });

  const directionParis = await db.utilisateur.create({
    data: {
      email: "thomas.vidal@vectio-mistral.com",
      prenom: "Thomas",
      nom: "Vidal",
      role: "MANAGER",
      responsableId: louis.id,
    },
  });

  const directionLyon = await db.utilisateur.create({
    data: {
      email: "sofia.benali@vectio-consulting.com",
      prenom: "Sofia",
      nom: "Benali",
      role: "MANAGER",
      responsableId: louis.id,
    },
  });

  const commercial = await db.utilisateur.create({
    data: {
      email: "commercial.demo@vectio-consulting.com",
      prenom: "Camille",
      nom: "Moreau",
      role: "COMMERCIAL",
      responsableId: directionParis.id,
    },
  });

  const recruteuse = await db.utilisateur.create({
    data: {
      email: "recrutement.demo@vectio-consulting.com",
      prenom: "Inès",
      nom: "Garnier",
      role: "RECRUTEUR",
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
      role: "COMMERCIAL",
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
      role: "COMMERCIAL",
      responsableId: directionLyon.id,
    },
  });

  const commercialLyon2 = await db.utilisateur.create({
    data: {
      email: "elsa.fournier@vectio-consulting.com",
      prenom: "Elsa",
      nom: "Fournier",
      role: "COMMERCIAL",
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

  // Louis et Sabine restent SANS agence : la direction est au-dessus d'elles,
  // et l'écran d'organigramme le signale comme un état normal.
  await Promise.all([
    db.utilisateur.updateMany({
      where: { id: { in: [directionParis.id, commercial.id, commercialParis2.id, recruteuse.id] } },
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
      proprietaireId: louis.id,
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
        "Recherche 2 Data Engineers senior pour un chantier de migration vers un lakehouse.",
      tags: { create: [{ tagId: tagDataIa.id }, { tagId: tagPrioriteQ4.id }] },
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
      statut: "A_CONTACTER",
      scoreIcp: 68,
      source: "LINKEDIN",
      proprietaireId: louis.id,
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
      titre: "2 Data Engineers senior — migration lakehouse",
      description:
        "Migration de l'entrepôt historique vers une architecture lakehouse. " +
        "Équipe de 6 personnes déjà en place, renfort nécessaire sur l'ingestion.",
      compteId: meridienTech.id,
      contactId: dirData.id,
      seniorite: "SENIOR",
      competences: "Spark, Databricks, Python, dbt, Airflow",
      tjmMin: 550,
      tjmMax: 680,
      nbPostes: 2,
      dateDebut: dansNJours(45),
      dureeMois: 12,
      lieu: "Issy-les-Moulineaux",
      teletravail: "HYBRIDE",
      statut: "QUALIFIE",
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
      nbPostes: 1,
      dateDebut: dansNJours(90),
      dureeMois: 9,
      lieu: "Lille",
      teletravail: "PARTIEL",
      statut: "OUVERT",
      priorite: "NORMALE",
      proprietaireId: commercial.id,
      notes: "Budget 2027 en cours d'arbitrage. À relancer en novembre.",
    },
  });

  await db.besoin.create({
    data: {
      titre: "Data Analyst — pilotage de la performance",
      compteId: meridienAssurance.id,
      contactId: null,
      seniorite: "CONFIRME",
      competences: "Power BI, SQL, DAX",
      tjmMin: 450,
      tjmMax: 520,
      nbPostes: 1,
      dureeMois: 6,
      lieu: "Paris",
      teletravail: "HYBRIDE",
      statut: "PROPOSITION",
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
      nbPostes: 1,
      statut: "PERDU",
      priorite: "NORMALE",
      motifPerte: "TJM jugé trop élevé, prestataire déjà référencé retenu.",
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
      nbPostes: 1,
      dateDebut: dansNJours(60),
      dureeMois: 12,
      lieu: "Lyon",
      teletravail: "HYBRIDE",
      entite: "consulting",
      statut: "QUALIFIE",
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
        // Méridien Tech est CLIENT : un rendez-vous chez lui compte RDV, pas
        // P+. Le service le pose tout seul ; ici, on l'écrit à la main
        // puisque le jeu de démonstration écrit directement en base.
        etapeBusiness: "RDV",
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
        // Nova Retail n'est encore que prospect qualifié : c'est un P+.
        etapeBusiness: "P_PLUS",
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
      pretentionSalaire: 58,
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
      pretentionSalaire: 56,
      // Rémunération contractuelle : visible de la direction et du support
      // seulement. Un ingénieur d'affaires voit « — réservé », sur la fiche
      // comme dans le journal.
      salaireAnnuel: 54,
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
      pretentionSalaire: 48,
      salaireAnnuel: 47,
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
      nbPostes: 1,
      dureeMois: 18,
      lieu: "Issy-les-Moulineaux",
      statut: "GAGNE",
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
      nbPostes: 1,
      dureeMois: 12,
      lieu: "Lyon",
      entite: "consulting",
      statut: "GAGNE",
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
      nbPostes: 1,
      statut: "GAGNE",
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
  await db.mission.create({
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
        rPlusLe: dansNJours(-17),
      },
      {
        // Un RT toujours en attente : il remonte dans « Mes RT » et sur
        // l'écran du jour de Camille.
        besoinId: besoinLakehouse.id,
        candidatId: awa.id,
        proprietaireId: commercial.id,
        etape: "RT",
        creeLe: dansNJours(-11),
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
        refuseLe: dansNJours(-9),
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
    ]);

  console.log(
    `✅ Terminé : ${nbComptes} comptes, ${nbContacts} contacts, ${nbListes} listes, ` +
      `${nbBesoins} besoins, ${nbActivites} échanges, ${nbTaches} tâches, ` +
      `${nbCandidats} candidats, ${nbPositionnements} positionnements, ${nbMissions} missions.`,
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
