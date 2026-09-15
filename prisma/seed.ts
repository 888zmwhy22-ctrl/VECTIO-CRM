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
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }),
});

async function main() {
  console.log("🌱 Initialisation du jeu de démonstration VECTIO CRM…");

  // ---------------------------------------------------------------------------
  // On repart d'une base propre. L'ordre de suppression respecte les contraintes
  // de clés étrangères : les tables de liaison d'abord, les tables pivots après.
  // ---------------------------------------------------------------------------
  await db.contactDansListe.deleteMany();
  await db.tagSurContact.deleteMany();
  await db.tagSurCompte.deleteMany();
  await db.contact.deleteMany();
  await db.liste.deleteMany();
  await db.tag.deleteMany();
  await db.importBatch.deleteMany();
  await db.compte.deleteMany();
  await db.utilisateur.deleteMany();

  // ---------------------------------------------------------------------------
  //  Utilisateurs
  // ---------------------------------------------------------------------------
  const louis = await db.utilisateur.create({
    data: {
      email: "louis.dubarry@vectio-consulting.com",
      prenom: "Louis",
      nom: "Dubarry",
      role: "ADMIN",
    },
  });

  const commercial = await db.utilisateur.create({
    data: {
      email: "commercial.demo@vectio-consulting.com",
      prenom: "Camille",
      nom: "Moreau",
      role: "COMMERCIAL",
    },
  });

  // ---------------------------------------------------------------------------
  //  Tags
  // ---------------------------------------------------------------------------
  const [tagGrandCompte, tagPrioriteQ4, tagSecteurBanque, tagDataIa] =
    await Promise.all([
      db.tag.create({ data: { nom: "Grand compte", couleur: "#7C5CE6" } }),
      db.tag.create({ data: { nom: "Priorité Q4", couleur: "#F5A524" } }),
      db.tag.create({ data: { nom: "Banque / Assurance", couleur: "#22D3EE" } }),
      db.tag.create({ data: { nom: "Besoin Data & IA", couleur: "#2BD98A" } }),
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

  await db.contact.create({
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
  const tousLesContacts = await db.contact.findMany({ select: { id: true, seniorite: true } });

  await db.liste.create({
    data: {
      nom: "Décideurs Data — Q4 2026",
      description:
        "Directeurs et C-Level Data sur les comptes prioritaires du 4e trimestre.",
      couleur: "#1E5EFF",
      creeParId: louis.id,
      membres: {
        create: tousLesContacts
          .filter((c) => c.seniorite === "C_LEVEL" || c.seniorite === "DIRECTEUR")
          .map((c) => ({ contactId: c.id })),
      },
    },
  });

  await db.liste.create({
    data: {
      nom: "Groupe Méridien — cartographie",
      description: "Tous les interlocuteurs identifiés au sein du groupe.",
      couleur: "#7C5CE6",
      creeParId: louis.id,
    },
  });

  // ---------------------------------------------------------------------------
  //  Récapitulatif
  // ---------------------------------------------------------------------------
  const [nbComptes, nbContacts, nbListes] = await Promise.all([
    db.compte.count(),
    db.contact.count(),
    db.liste.count(),
  ]);

  console.log(`✅ Terminé : ${nbComptes} comptes, ${nbContacts} contacts, ${nbListes} listes.`);
}

main()
  .catch((erreur) => {
    console.error("❌ Échec de l'initialisation :", erreur);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
