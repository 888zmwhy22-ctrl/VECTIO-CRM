/**
 * Import d'un fichier de suivi des candidats : rapprochement (email, LinkedIn,
 * téléphone — jamais le nom seul), non-écrasement, règles RGPD, étapes non
 * appliquées, lecture des valeurs libres, droits.
 *
 * Le cycle complet passe par le service, avec un vrai fichier CSV ; les règles
 * fines appellent le moteur directement, avec des lignes en mémoire.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import nextConfig from "../../next.config";
import * as imports from "@/lib/services/imports";
import { CHAMPS_CANDIDATS, proposerCorrespondance } from "@/lib/import/champs-importables";
import { lireDate, lireNombre } from "@/lib/import/noyau-import";
import { TAILLE_MAX_OCTETS } from "@/lib/import/lecteur-fichier";
import {
  executerImportCandidats,
  lireAutorisationTravail,
  lireLeviers,
  lireTypeContrat,
} from "@/lib/import/moteur-import-candidats";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerCandidatEnBase,
  creerUtilisateur,
} from "../outils";

const contexteImport = (utilisateurId: string | null, code = "COSMIC_FOUNDER") =>
  contexteDe(utilisateurId, { origine: "IMPORT", ...contexteDuCode(code) });

function fichierCsv(lignes: string[], nom = "suivi.csv") {
  const contenu = new TextEncoder().encode(lignes.join("\n"));
  return {
    nom,
    tailleOctets: contenu.byteLength,
    contenu: contenu.buffer.slice(contenu.byteOffset, contenu.byteOffset + contenu.byteLength),
    objet: "CANDIDAT" as const,
  };
}

/** Importe des lignes en mémoire, avec la correspondance donnée par ses clés. */
async function importer(cles: string[], lignes: string[][], utilisateurId: string | null = null) {
  const lot = await db.importBatch.create({
    data: { nomFichier: "suivi.xlsx", tailleOctets: 1, objet: "CANDIDAT" },
  });
  const correspondance = Object.fromEntries(cles.map((cle, index) => [index, cle]));
  return executerImportCandidats({
    batchId: lot.id,
    entite: "mistral",
    lignes,
    correspondance,
    contexte: contexteImport(utilisateurId),
    maintenant: new Date("2026-10-15T10:00:00Z"),
  });
}

describe("cycle complet d'un import de candidats", () => {
  it("reconnaît les colonnes d'un fichier de suivi, crée les fiches et les journalise", async () => {
    const moi = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteImport(moi.id, "RECRUTEUR");

    const analyse = attendreReussite(
      await imports.analyserFichier(
        fichierCsv([
          "Prénom,Nom,Email,Téléphone,Compétences,Disponibilité,Statut,TJM,Étape,Date de collecte",
          "Léa,Fontaine,lea@exemple.test,06 12 34 56 78,Spark Python,01/12/2026,Freelance,650,EC2,15/03/2025",
          "Hugo,Lemoine,hugo@exemple.test,,Java,,CDI,,Sourcing,",
        ]),
        contexte,
      ),
    );

    expect(analyse.objet).toBe("CANDIDAT");
    expect(Object.values(analyse.correspondanceProposee)).toEqual(
      expect.arrayContaining([
        "prenom",
        "nom",
        "email",
        "telephone",
        "competences",
        "disponibleLe",
        "typeContrat",
        "pretentionTjm",
        "etapeFichier",
        "dateCollecte",
      ]),
    );

    const bilan = attendreReussite(
      await imports.confirmerImport(
        { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee },
        contexte,
      ),
    );
    expect(bilan).toMatchObject({ objet: "CANDIDAT", fichesCreees: 2, fichesCompletees: 0, comptesCrees: 0 });

    const lot = await db.importBatch.findUniqueOrThrow({ where: { id: analyse.batchId } });
    expect(lot).toMatchObject({ objet: "CANDIDAT", fichesCreees: 2, statut: "TERMINE" });

    const lea = await db.candidat.findUniqueOrThrow({ where: { email: "lea@exemple.test" } });
    expect(lea).toMatchObject({
      etape: "SOURCING",
      statut: "EN_VEILLE",
      source: "IMPORT_EXCEL",
      typeContrat: "FREELANCE",
      pretentionTjm: 650,
      cleTelephone: "+33612345678",
      proprietaireId: moi.id,
      importBatchId: analyse.batchId,
    });
    expect(lea.dateCollecte.toISOString().slice(0, 10)).toBe("2025-03-15");
    expect(lea.disponibleLe?.toISOString().slice(0, 10)).toBe("2026-12-01");

    // Chaque fiche créée laisse sa trace, avec l'origine « Import ».
    const traces = await db.journalModification.findMany({
      where: { objet: "CANDIDAT", action: "CREATION" },
    });
    expect(traces).toHaveLength(2);
    expect(traces.every((trace) => trace.origine === "IMPORT")).toBe(true);
  });

  it("refuse un champ d'entreprise sur un import de candidats", async () => {
    const contexte = contexteImport(null);
    const analyse = attendreReussite(
      await imports.analyserFichier(fichierCsv(["Prénom,Nom,Société", "Léa,Fontaine,Nova"]), contexte),
    );

    const refus = attendreEchec(
      await imports.confirmerImport(
        { batchId: analyse.batchId, correspondance: { 0: "prenom", 1: "nom", 2: "compte.nom" } },
        contexte,
      ),
    );
    expect(refus.message).toMatch(/n'existe pas pour ce type d'import/);
    expect(await db.candidat.count()).toBe(0);

    attendreReussite(await imports.annulerImport(analyse.batchId, contexte));
  });
});

describe("rapprochement — email, puis LinkedIn, puis téléphone, jamais le nom seul", () => {
  it("complète une fiche retrouvée par email sans écraser la saisie manuelle", async () => {
    const existant = await creerCandidatEnBase({
      prenom: "Léa",
      nom: "Fontaine",
      email: "lea@exemple.test",
      competences: "Saisie à la main",
    });

    const bilan = await importer(
      ["prenom", "nom", "email", "competences", "localisation"],
      [["Léa", "Fontaine", "LEA@exemple.test", "Écrasement tenté", "Lyon"]],
    );

    expect(bilan).toMatchObject({ candidatsCrees: 0, candidatsCompletes: 1 });
    const apres = await db.candidat.findUniqueOrThrow({ where: { id: existant.id } });
    expect(apres.competences).toBe("Saisie à la main");
    expect(apres.localisation).toBe("Lyon");
    expect(
      await db.journalModification.count({ where: { objetId: existant.id, champ: "localisation" } }),
    ).toBe(1);
  });

  it("retrouve une fiche par son profil LinkedIn, quelle que soit la forme de l'adresse", async () => {
    const existant = await creerCandidatEnBase({ linkedinUrl: "https://www.linkedin.com/in/lea-fontaine/" });

    const bilan = await importer(
      ["prenom", "nom", "linkedinUrl", "titre"],
      [["Léa", "Fontaine", "linkedin.com/in/Lea-Fontaine?trk=x", "Data Engineer"]],
    );

    expect(bilan.candidatsCompletes).toBe(1);
    expect((await db.candidat.findUniqueOrThrow({ where: { id: existant.id } })).titre).toBe("Data Engineer");
  });

  it("retrouve une fiche par son téléphone, quelle que soit l'écriture", async () => {
    const existant = await creerCandidatEnBase({ telephone: "06 12 34 56 78" });

    const bilan = await importer(["prenom", "nom", "telephone"], [["Léa", "Fontaine", "+33 6 12 34 56 78"]]);

    expect(bilan).toMatchObject({ candidatsCrees: 0, candidatsCompletes: 1 });
    expect(await db.candidat.count()).toBe(1);
    expect(existant.id).toBeTruthy();
  });

  it("ne fusionne jamais sur le nom seul, et signale l'homonyme possible", async () => {
    await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine", email: "lea@exemple.test" });

    const bilan = await importer(["prenom", "nom"], [["Lea", "FONTAINE"]]);

    expect(bilan.candidatsCrees).toBe(1);
    expect(await db.candidat.count()).toBe(2);
    expect(bilan.avertissements.join(" ")).toMatch(/Homonyme\(s\) possible\(s\).*Lea FONTAINE/);
  });

  it("dédoublonne à l'intérieur d'un même fichier", async () => {
    const bilan = await importer(
      ["prenom", "nom", "email", "localisation"],
      [
        ["Léa", "Fontaine", "lea@exemple.test", ""],
        ["Léa", "Fontaine", "lea@exemple.test", "Lyon"],
      ],
    );

    expect(bilan).toMatchObject({ candidatsCrees: 1, candidatsCompletes: 1 });
    expect((await db.candidat.findFirstOrThrow()).localisation).toBe("Lyon");
  });

  it("ne recopie pas une clé déjà portée par une autre fiche", async () => {
    const parEmail = await creerCandidatEnBase({ email: "lea@exemple.test" });
    await creerCandidatEnBase({ telephone: "0612345678" });

    const bilan = await importer(
      ["prenom", "nom", "email", "telephone"],
      [["Léa", "Fontaine", "lea@exemple.test", "06 12 34 56 78"]],
    );

    expect(bilan.candidatsCompletes).toBe(1);
    expect((await db.candidat.findUniqueOrThrow({ where: { id: parEmail.id } })).telephone).toBeNull();
    expect(bilan.avertissements.join(" ")).toMatch(/déjà portés par une autre fiche/);
  });
});

describe("RGPD et étapes", () => {
  it("ne réactive jamais un candidat archivé et opposé au démarchage", async () => {
    const oppose = await creerCandidatEnBase({ email: "lea@exemple.test", optOut: true });
    await db.candidat.update({ where: { id: oppose.id }, data: { archiveLe: new Date() } });

    const bilan = await importer(["prenom", "nom", "email", "titre"], [["Léa", "Fontaine", "lea@exemple.test", "CTO"]]);

    expect(bilan).toMatchObject({ lignesIgnorees: 1, candidatsCompletes: 0 });
    const apres = await db.candidat.findUniqueOrThrow({ where: { id: oppose.id } });
    expect(apres.archiveLe).not.toBeNull();
    expect(apres.titre).toBeNull();
  });

  it("restaure un candidat archivé (non opposé) présent dans le fichier, et le dit", async () => {
    const archive = await creerCandidatEnBase({ email: "lea@exemple.test" });
    await db.candidat.update({ where: { id: archive.id }, data: { archiveLe: new Date() } });

    const bilan = await importer(["prenom", "nom", "email"], [["Léa", "Fontaine", "lea@exemple.test"]]);

    expect((await db.candidat.findUniqueOrThrow({ where: { id: archive.id } })).archiveLe).toBeNull();
    expect(bilan.avertissements.join(" ")).toMatch(/1 candidat\(s\) archivé\(s\) restauré\(s\)/);
  });

  it("pose une opposition venue du fichier, mais ne la lève jamais", async () => {
    const dejaOppose = await creerCandidatEnBase({ email: "deja@exemple.test", optOut: true });

    await importer(
      ["prenom", "nom", "email", "optOut"],
      [
        ["Léa", "Fontaine", "lea@exemple.test", "Oui"],
        ["Hugo", "Lemoine", "deja@exemple.test", "non"],
      ],
    );

    const lea = await db.candidat.findUniqueOrThrow({ where: { email: "lea@exemple.test" } });
    expect(lea.optOut).toBe(true);
    expect(lea.optOutLe).not.toBeNull();
    expect((await db.candidat.findUniqueOrThrow({ where: { id: dejaOppose.id } })).optOut).toBe(true);
  });

  it("fait entrer chacun en Sourcing : l'étape du fichier va dans les notes", async () => {
    const bilan = await importer(
      ["prenom", "nom", "etapeFichier", "notes"],
      [["Léa", "Fontaine", "EC2", "Très bon profil"]],
    );

    const lea = await db.candidat.findFirstOrThrow();
    expect(lea.etape).toBe("SOURCING");
    expect(lea.notes).toBe("Très bon profil\nÉtape dans le fichier de suivi : EC2");
    expect(bilan.avertissements.join(" ")).toMatch(/plus avancés dans le fichier \(EC2\)/);
  });

  it("garde la date de dernier contact pour que l'échéance RGPD soit juste", async () => {
    await importer(
      ["prenom", "nom", "dernierContactLe", "dateCollecte"],
      [["Léa", "Fontaine", "02/09/2024", "01/01/2099"]],
    );

    const lea = await db.candidat.findFirstOrThrow();
    expect(lea.dernierContactLe?.toISOString().slice(0, 10)).toBe("2024-09-02");
    // Une date de collecte dans le futur n'a pas de sens : la date de l'import la remplace.
    expect(lea.dateCollecte.toISOString().slice(0, 10)).toBe("2026-10-15");
  });

  it("n'importe jamais un candidat comme consultant", async () => {
    const bilan = await importer(["prenom", "nom", "statutCandidat"], [["Léa", "Fontaine", "Consultant"]]);

    expect((await db.candidat.findFirstOrThrow()).statut).toBe("EN_VEILLE");
    expect(bilan.avertissements.join(" ")).toMatch(/Statut du candidat : 1 valeur\(s\) non reconnue/);
  });
});

describe("lecture des valeurs libres d'un fichier de suivi", () => {
  it("comprend les écritures courantes du statut salarié / freelance", () => {
    expect(lireTypeContrat("CDI")).toBe("SALARIE");
    expect(lireTypeContrat("Indépendant")).toBe("FREELANCE");
    expect(lireTypeContrat("Salarié / Freelance")).toBe("LES_DEUX");
    expect(lireTypeContrat("Stage")).toBeNull();
  });

  // Décision de Louis du 18/12/2026 : la nationalité a désormais sa colonne
  // (`nationalite`), mais une nationalité n'est toujours pas une autorisation
  // de travail — « Française » ne vaut pas « UE », elle reste à vérifier.
  it("ne lit pas une nationalité comme une autorisation de travail", () => {
    expect(lireAutorisationTravail("UE")).toBe("UE");
    expect(lireAutorisationTravail("Titre de séjour")).toBe("TITRE_SEJOUR");
    expect(lireAutorisationTravail("Française")).toBe("A_VERIFIER");
  });

  it("répartit les leviers et garde ce qui n'est pas reconnu", () => {
    expect(lireLeviers("Salaire, télétravail ; ambiance et poney")).toEqual({
      leviers: ["SALAIRE", "TELETRAVAIL", "HUMAIN"],
      nonReconnus: ["poney"],
    });
  });

  it("lit les dates à la française et refuse les dates impossibles", () => {
    expect(lireDate("03/04/2026")?.toISOString().slice(0, 10)).toBe("2026-04-03");
    expect(lireDate("2026-04-03")?.toISOString().slice(0, 10)).toBe("2026-04-03");
    expect(lireDate("31/02/2026")).toBeNull();
    expect(lireDate("ASAP")).toBeNull();
  });

  it("lit les montants, prétentions salariales en k€ comprises", () => {
    expect(lireNombre("650 €")).toBe(650);
    expect(lireNombre("55k", true)).toBe(55);
    expect(lireNombre("55 000", true)).toBe(55);
    expect(lireNombre("55", true)).toBe(55);
  });

  // Décision de Louis du 18/12/2026, qui INVERSE l'ancienne règle 16 (« jamais
  // de colonne nationalité ») : la colonne du fichier de suivi est reconnue.
  it("reconnaît la colonne « Nationalité » d'office", () => {
    const correspondance = proposerCorrespondance(["Nationalité", "Prétention TJM"], CHAMPS_CANDIDATS);
    expect(correspondance).toEqual({ 0: "nationalite", 1: "pretentionTjm" });
  });
});

describe("droits et taille des fichiers", () => {
  it("un recruteur importe des candidats, pas des contacts ; l'alternant rien", async () => {
    const fichier = fichierCsv(["Prénom,Nom", "Léa,Fontaine"]);

    const analyse = attendreReussite(
      await imports.analyserFichier(fichier, contexteImport(null, "RECRUTEUR")),
    );
    // On abandonne : le fichier déposé ne doit pas rester sur le disque.
    attendreReussite(await imports.annulerImport(analyse.batchId, contexteImport(null, "RECRUTEUR")));
    attendreEchec(
      await imports.analyserFichier({ ...fichier, objet: "CONTACT" }, contexteImport(null, "RECRUTEUR")),
    );
    attendreEchec(await imports.analyserFichier(fichier, contexteImport(null, "ALTERNANT")));
  });

  it("lit un fichier de plus d'1 Mo", async () => {
    const lignes = ["Prénom,Nom,Email,Compétences"];
    for (let i = 0; i < 12_000; i++) {
      lignes.push(`Prénom${i},Nom${i},c${i}@exemple.test,${"Spark Python Kafka ".repeat(4)}`);
    }
    const fichier = fichierCsv(lignes);
    expect(fichier.tailleOctets).toBeGreaterThan(1024 * 1024);

    const analyse = attendreReussite(await imports.analyserFichier(fichier, contexteImport(null)));
    expect(analyse.nombreLignes).toBe(lignes.length - 1);
    attendreReussite(await imports.annulerImport(analyse.batchId, contexteImport(null)));
    // La lecture d'un gros fichier prend quelques secondes : délai élargi.
  }, 60_000);

  it("laisse passer par le navigateur un fichier de la taille maximale annoncée", () => {
    // Next refuse par défaut tout envoi d'action serveur de plus d'1 Mo : sans
    // ce réglage, un import de 3 Mo échouerait avant même d'atteindre le service.
    const limite = String(nextConfig.experimental?.serverActions?.bodySizeLimit ?? "1mb");
    const megaOctets = Number(/^(\d+)mb$/i.exec(limite)?.[1] ?? 0);
    expect(megaOctets * 1024 * 1024).toBeGreaterThan(TAILLE_MAX_OCTETS);
  });
});

/**
 * « RAPPROCHER PAR NOM » (20/12/2026, décision de Louis) : un mode OPT-IN pour
 * compléter des fiches depuis un fichier historique sans email, LinkedIn ni
 * téléphone. Exception bornée à « le nom seul ne fusionne jamais » : nom exact
 * normalisé, UNE seule fiche active, non destructif, homonymes et inconnus
 * listés, aucune création.
 */
describe("option « Rapprocher par nom »", () => {
  async function importerParNom(cles: string[], lignes: string[][], rapprocherParNom = true) {
    const lot = await db.importBatch.create({
      data: { nomFichier: "historique.xlsx", tailleOctets: 1, objet: "CANDIDAT" },
    });
    return executerImportCandidats({
      batchId: lot.id,
      entite: "mistral",
      lignes,
      correspondance: Object.fromEntries(cles.map((cle, index) => [index, cle])),
      contexte: contexteImport(null),
      maintenant: new Date("2026-10-15T10:00:00Z"),
      rapprocherParNom,
    });
  }

  it("désactivée : rien ne se rapproche par le nom, la ligne crée une fiche comme avant", async () => {
    const existant = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });
    const bilan = await importerParNom(["prenom", "nom", "localisation"], [["Lea", "FONTAINE", "Lyon"]], false);
    expect(bilan).toMatchObject({ candidatsCrees: 1, candidatsCompletes: 0, completesParNom: 0 });
    expect((await db.candidat.findUniqueOrThrow({ where: { id: existant.id } })).localisation).toBeNull();
  });

  it("une seule fiche du même nom : seuls ses champs VIDES sont complétés, et c'est journalisé", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const existant = await creerCandidatEnBase({
      prenom: "Léa",
      nom: "Fontaine",
      competences: "Saisie à la main",
      proprietaireId: porteur.id,
      statut: "EN_PROCESS",
    });
    const autre = await creerUtilisateur("MANAGER", { prenom: "Autre" });

    const bilan = await importerParNom(
      ["prenom", "nom", "competences", "localisation", "statutCandidat", "proprietaire"],
      [["Lea", "FONTAINE", "Écrasement tenté", "Lyon", "En veille", `${autre.prenom} ${autre.nom}`]],
    );

    expect(bilan).toMatchObject({ candidatsCrees: 0, completesParNom: 1, homonymesNonTouches: [], nonTrouves: [] });
    const apres = await db.candidat.findUniqueOrThrow({ where: { id: existant.id } });
    expect(apres).toMatchObject({
      competences: "Saisie à la main",
      localisation: "Lyon",
      proprietaireId: porteur.id,
      statut: "EN_PROCESS",
      etape: existant.etape,
    });
    expect(await db.journalModification.count({ where: { objetId: existant.id, champ: "localisation" } })).toBe(1);
    expect(bilan.avertissements.join(" ")).toMatch(/1 fiche\(s\) complétée\(s\) par le nom/);
  });

  it("homonymes : aucune fiche touchée, les noms sont listés", async () => {
    const a = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });
    const b = await creerCandidatEnBase({ prenom: "Lea", nom: "FONTAINE" });
    const bilan = await importerParNom(["prenom", "nom", "localisation"], [["Léa", "Fontaine", "Lyon"]]);
    expect(bilan).toMatchObject({ candidatsCrees: 0, completesParNom: 0, homonymesNonTouches: ["Léa Fontaine"] });
    for (const id of [a.id, b.id]) {
      expect((await db.candidat.findUniqueOrThrow({ where: { id } })).localisation).toBeNull();
    }
    expect(await db.candidat.count()).toBe(2);
    expect(bilan.avertissements.join(" ")).toMatch(/homonymes.*Léa Fontaine/i);
  });

  it("aucune fiche du même nom : rien n'est créé, le nom est listé", async () => {
    const bilan = await importerParNom(["prenom", "nom", "localisation"], [["Hugo", "Lemoine", "Lyon"]]);
    expect(bilan).toMatchObject({ candidatsCrees: 0, completesParNom: 0, nonTrouves: ["Hugo Lemoine"] });
    expect(await db.candidat.count()).toBe(0);
    expect(bilan.avertissements.join(" ")).toMatch(/non trouvée.*Hugo Lemoine/i);
  });

  it("une fiche archivée ou anonymisée ne se rapproche pas par le nom", async () => {
    const archivee = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });
    await db.candidat.update({ where: { id: archivee.id }, data: { archiveLe: new Date() } });
    const bilan = await importerParNom(["prenom", "nom", "localisation"], [["Léa", "Fontaine", "Lyon"]]);
    expect(bilan).toMatchObject({ completesParNom: 0, nonTrouves: ["Léa Fontaine"] });
    expect((await db.candidat.findUniqueOrThrow({ where: { id: archivee.id } })).archiveLe).not.toBeNull();
  });

  it("l'email l'emporte : une ligne qui porte l'email d'une fiche la complète, pas l'homonyme", async () => {
    const parEmail = await creerCandidatEnBase({ prenom: "Léa", nom: "Martin", email: "lea@exemple.test" });
    const homonyme = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });
    const bilan = await importerParNom(
      ["prenom", "nom", "email", "localisation"],
      [["Léa", "Fontaine", "lea@exemple.test", "Lyon"]],
    );
    expect(bilan).toMatchObject({ candidatsCompletes: 1, completesParNom: 0 });
    expect((await db.candidat.findUniqueOrThrow({ where: { id: parEmail.id } })).localisation).toBe("Lyon");
    expect((await db.candidat.findUniqueOrThrow({ where: { id: homonyme.id } })).localisation).toBeNull();
  });

  it("une opposition venue du fichier se pose sur la fiche retrouvée par le nom", async () => {
    const existant = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });
    await importerParNom(["prenom", "nom", "optOut"], [["Léa", "Fontaine", "oui"]]);
    expect((await db.candidat.findUniqueOrThrow({ where: { id: existant.id } })).optOut).toBe(true);
  });

  it("le service transmet l'option et la refuse si elle n'est pas un booléen", async () => {
    const moi = await creerUtilisateur("RECRUTEUR");
    const contexte = contexteImport(moi.id, "RECRUTEUR");
    const existant = await creerCandidatEnBase({ prenom: "Léa", nom: "Fontaine" });
    const analyse = attendreReussite(
      await imports.analyserFichier(fichierCsv(["Prénom,Nom,Localisation", "Léa,Fontaine,Lyon", "Hugo,Lemoine,Nantes"]), contexte),
    );
    attendreEchec(
      await imports.confirmerImport(
        { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee, entite: "mistral", rapprocherParNom: "oui" },
        contexte,
      ),
    );
    const bilan = attendreReussite(
      await imports.confirmerImport(
        { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee, entite: "mistral", rapprocherParNom: true },
        contexte,
      ),
    );
    expect(bilan).toMatchObject({ fichesCreees: 0, fichesCompletees: 1 });
    expect((await db.candidat.findUniqueOrThrow({ where: { id: existant.id } })).localisation).toBe("Lyon");
    expect(await db.candidat.count()).toBe(1);
  });
});
