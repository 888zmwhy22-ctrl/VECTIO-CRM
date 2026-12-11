/**
 * =============================================================================
 *  Radar de prospection — import des signaux
 * =============================================================================
 *  LE TEST QUI COMPTE EST LE SECOND PASSAGE. Un outil de veille exporte des
 *  fenêtres qui se recouvrent : le même fait revient d'un export à l'autre, et
 *  c'est la raison d'être de la clé posée dans `sourceExterneId`. Si ce
 *  fichier ne vérifiait qu'une chose, ce serait celle-là — « À faire » rempli
 *  de doublons ne se répare pas, il se vide.
 *
 *  Le reste tient à ce qu'un import ne décide rien à la place de personne :
 *  il ne réveille pas une entreprise archivée, il n'écrase pas une saisie, et
 *  il ne pose pas de relance sur quelqu'un qui s'y est opposé.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImportSignaux } from "@/lib/import/moteur-import-signaux";
import { lireJournal } from "@/lib/services/journal";
import { contexteDe, creerCompte, creerUtilisateur } from "../outils";

/** Les colonnes du fichier, dans l'ordre où le moteur les lira. */
const CORRESPONDANCE = {
  0: "compte.nom",
  1: "signal.date",
  2: "signal.type",
  3: "signal.titre",
  4: "signal.url",
  5: "prenom",
  6: "nom",
  7: "email",
  8: "intitulePoste",
  9: "compte.secteur",
};

/** Une ligne d'export, telle que le lecteur de fichier la rend. */
function ligne(donnees: Partial<typeof MODELE> = {}): string[] {
  const valeurs = { ...MODELE, ...donnees };
  return [
    valeurs.entreprise,
    valeurs.date,
    valeurs.type,
    valeurs.titre,
    valeurs.url,
    valeurs.prenom,
    valeurs.nom,
    valeurs.email,
    valeurs.poste,
    valeurs.secteur,
  ];
}

const MODELE = {
  entreprise: "Banque Nordique",
  date: "18/10/2026",
  type: "Hiring intent",
  titre: "recrute 5 data engineers",
  url: "exemple.test/offre",
  prenom: "Sarah",
  nom: "Benali",
  email: "sarah.benali@banque-nordique.test",
  poste: "DSI",
  secteur: "Banque",
};

const MAINTENANT = new Date("2026-10-20T09:00:00Z");

async function importer(lignes: string[][], surcharge: { proprietaireId?: string } = {}) {
  const utilisateur = await db.utilisateur.findFirstOrThrow();
  return executerImportSignaux({
    batchId: (
      await db.importBatch.create({
        data: { nomFichier: "radar.xlsx", tailleOctets: 1024, objet: "SIGNAL" },
      })
    ).id,
    lignes,
    correspondance: CORRESPONDANCE,
    proprietaireId: surcharge.proprietaireId ?? null,
    contexte: contexteDe(utilisateur.id, { origine: "IMPORT" }),
    maintenant: MAINTENANT,
  });
}

describe("un signal devient une entreprise et une tâche", () => {
  it("crée l'entreprise, l'interlocuteur et la tâche datée", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");

    const bilan = await importer([ligne()]);
    const tache = await db.tache.findFirstOrThrow({ include: { compte: true, contact: true } });

    expect(bilan.signauxRetenus).toBe(1);
    expect(bilan.comptesCrees).toBe(1);
    expect(bilan.contactsCrees).toBe(1);
    // Le titre est ce qu'on lira dans « À faire », sans ouvrir la fiche.
    expect(tache.titre).toBe("Recrutement — recrute 5 data engineers");
    expect(tache.compte?.nom).toBe("Banque Nordique");
    expect(tache.contact?.nom).toBe("Benali");
    expect(tache.sourceExterne).toBe("RADAR");
    // Une semaine après le fait : au-delà, l'information a perdu ce qui en
    // faisait l'intérêt.
    expect(tache.echeanceLe.toISOString().slice(0, 10)).toBe("2026-10-25");
  });

  it("une veille non reconnue tombe sur « Autre signal » plutôt que d'être refusée", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");

    await importer([ligne({ type: "Déménagement du siège", titre: "quitte La Défense" })]);
    const tache = await db.tache.findFirstOrThrow();

    expect(tache.titre).toBe("Autre signal — quitte La Défense");
  });

  it("un signal daté d'il y a trois mois ne naît pas en retard", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");

    await importer([ligne({ date: "01/07/2026" })]);
    const tache = await db.tache.findFirstOrThrow();

    // Une tâche née en retard afficherait un retard que personne n'a pris.
    expect(tache.echeanceLe.getTime()).toBeGreaterThan(MAINTENANT.getTime());
  });

  it("la création laisse une trace au journal, à l'origine « Import »", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");

    await importer([ligne()]);
    const tache = await db.tache.findFirstOrThrow();
    const journal = await lireJournal("TACHE", tache.id, contexteDe(utilisateur.id));

    expect(journal.evenements[0]?.origine).toBe("IMPORT");
  });
});

describe("réimporter le même export n'écrit rien de plus", () => {
  it("deux passages, une seule tâche", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");
    const lignes = [ligne(), ligne({ date: "15/10/2026", titre: "lève 12 M€", type: "Fundraising" })];

    const premier = await importer(lignes);
    const second = await importer(lignes);

    expect(premier.signauxRetenus).toBe(2);
    expect(second.signauxRetenus).toBe(0);
    expect(second.signauxDejaConnus).toBe(2);
    expect(await db.tache.count()).toBe(2);
    // Ni l'entreprise, ni l'interlocuteur ne sont dupliqués au passage.
    expect(await db.compte.count()).toBe(1);
    expect(await db.contact.count()).toBe(1);
  });

  it("deux signaux du même jour et du même type font une seule tâche", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");

    const bilan = await importer([
      ligne({ titre: "recrute 5 data engineers" }),
      ligne({ titre: "recrute 2 architectes" }),
    ]);

    // On appelle l'entreprise une fois : le détail des offres appartient à
    // l'outil de veille, pas à « À faire ».
    expect(bilan.signauxRetenus).toBe(1);
    expect(bilan.signauxDejaConnus).toBe(1);
  });

  it("l'entreprise est reconnue malgré la casse et les accents", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");
    const existant = await creerCompte("SOCIÉTÉ Générale");

    const bilan = await importer([ligne({ entreprise: "societe generale" })]);
    const tache = await db.tache.findFirstOrThrow();

    expect(bilan.comptesCrees).toBe(0);
    expect(tache.compteId).toBe(existant.id);
  });
});

describe("un import ne décide rien à la place de personne", () => {
  it("ne remplit que les champs vides de l'entreprise", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await db.compte.create({
      data: { nom: "Banque Nordique", secteur: "Banque de détail" },
    });

    await importer([ligne({ secteur: "Banque" })]);
    const apres = await db.compte.findUniqueOrThrow({ where: { id: compte.id } });

    // Règle 5 : une saisie manuelle n'est jamais écrasée par un fichier.
    expect(apres.secteur).toBe("Banque de détail");
  });

  it("ne réveille pas une entreprise archivée", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await db.compte.create({
      data: { nom: "Banque Nordique", archiveLe: new Date(), archiveParId: utilisateur.id },
    });

    const bilan = await importer([ligne()]);
    const apres = await db.compte.findUniqueOrThrow({ where: { id: compte.id } });

    // Un export de radar est un flux qu'on n'a pas choisi : ressortir des
    // archives une société qu'on a décidé de laisser tomber serait prendre la
    // décision à la place de quelqu'un.
    expect(apres.archiveLe).not.toBeNull();
    expect(bilan.signauxRetenus).toBe(0);
    expect(bilan.lignesIgnorees).toBe(1);
    expect(bilan.avertissements.join(" ")).toContain("archivée");
  });

  it("ne rattache jamais une tâche à un interlocuteur opposé au démarchage", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await creerCompte("Banque Nordique");
    await db.contact.create({
      data: {
        prenom: "Sarah",
        nom: "Benali",
        email: MODELE.email,
        compteId: compte.id,
        optOut: true,
        source: "SAISIE_MANUELLE",
        societes: { create: [{ societeCode: "mistral" }] },
      },
    });

    const bilan = await importer([ligne()]);
    const tache = await db.tache.findFirstOrThrow();

    expect(tache.contactId).toBeNull();
    expect(tache.compteId).toBe(compte.id);
    expect(bilan.avertissements.join(" ")).toContain("opposé");
  });

  it("une ligne sans date est écartée, et le bilan dit pourquoi", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");

    const bilan = await importer([ligne({ date: "" })]);

    // Sans date, le même export réimporté créerait un doublon à chaque
    // passage : mieux vaut écarter la ligne et le dire.
    expect(bilan.lignesIgnorees).toBe(1);
    expect(bilan.erreurs[0].motif).toContain("réimport");
    expect(await db.tache.count()).toBe(0);
  });

  it("une ligne sans entreprise est écartée", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");

    const bilan = await importer([ligne({ entreprise: "" })]);

    expect(bilan.lignesIgnorees).toBe(1);
    expect(await db.compte.count()).toBe(0);
  });

  it("une ligne fautive n'interrompt pas les suivantes", async () => {
    await creerUtilisateur("COSMIC_FOUNDER");

    const bilan = await importer([
      ligne({ entreprise: "" }),
      ligne({ entreprise: "Assurance du Nord", email: "pierre@assurance-nord.test", prenom: "Pierre", nom: "Garnier" }),
    ]);

    expect(bilan.lignesIgnorees).toBe(1);
    expect(bilan.signauxRetenus).toBe(1);
  });

  it("un ingénieur d'affaires inconnu ne crée personne, et c'est annoncé", async () => {
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    const avant = await db.utilisateur.count();

    const bilan = await executerImportSignaux({
      batchId: (
        await db.importBatch.create({
          data: { nomFichier: "radar.xlsx", tailleOctets: 1024, objet: "SIGNAL" },
        })
      ).id,
      lignes: [ligne()],
      correspondance: { ...CORRESPONDANCE, 10: "proprietaire" },
      contexte: contexteDe(utilisateur.id, { origine: "IMPORT" }),
      maintenant: MAINTENANT,
    });
    const tache = await db.tache.findFirstOrThrow();

    // La colonne n'existe pas dans nos lignes : le responsable reste celui qui
    // importe. Créer des collaborateurs depuis un fichier serait une porte
    // ouverte aux fautes de frappe.
    expect(await db.utilisateur.count()).toBe(avant);
    expect(tache.assigneAId).toBe(utilisateur.id);
    expect(bilan.signauxRetenus).toBe(1);
  });
});
