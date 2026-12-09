/**
 * Les documents de mission (décisions de Louis du 02/12/2026) : un modèle par
 * type et par société, versionné ; un champ inconnu refuse le dépôt ; les
 * formulations à risque sont SIGNALÉES ; rien n'est inventé (« [à
 * compléter] ») ; un document généré ne vaut jamais la pièce signée du D+ ;
 * la PTC cite le candidat par son trigramme.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { analyserModele, champsInconnus, MENTION_AVOCAT, trigramme, TYPES_MODELE_DOCUMENT, type TypeModeleDocument } from "@/lib/documents-mission";
import { lireChamps, texteDuDocx } from "@/lib/documents/docx";
import { stockageDocuments } from "@/lib/documents/stockage";
import { apercevoirGeneration, deposerVersionModele, genererDocumentMission, listerModelesDocuments } from "@/lib/services/documents-mission";
import { piecesDuDPlus } from "@/lib/services/missions";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

const FICHIERS: Record<TypeModeleDocument, string> = {
  PTC: "documents-mission/{s}-ptf",
  ORDRE_MISSION: "documents-mission/{s}-ordre-mission",
  SUIVI_MISSION: "documents-mission/{s}-suivi-mission",
  DOSSIER_COMPETENCES: "dossier-competences/{s}-dossier-competences",
  ENTRETIEN_ANNUEL: "documents-mission/{s}-entretien-annuel",
  ENTRETIEN_PROFESSIONNEL: "documents-mission/{s}-entretien-professionnel",
};

function modele(societe: "mistral" | "consulting", type: TypeModeleDocument): Uint8Array {
  return new Uint8Array(readFileSync(path.join(process.cwd(), "modeles", `${FICHIERS[type].replace("{s}", societe)}.docx`)));
}

function fichier(contenu: Uint8Array, nom = "modele.docx") {
  return { nom, tailleOctets: contenu.byteLength, contenu };
}

/** Le texte d'un .docx généré, lu dans le stockage. */
async function texteGenere(cleStockage: string): Promise<string> {
  return texteDuDocx(new Uint8Array(await stockageDocuments().lire(cleStockage)));
}

/** Une société jetable : ses modèles ne gênent aucun autre test. */
async function societe() {
  const code = `s${unique().replace(/\D/g, "").slice(-9)}`;
  // 09/12/2026 : sans manager, le représentant légal signe — jamais de document sans signataire.
  await db.societe.create({ data: { code, nom: `VECTIO ${code.toUpperCase()}`, representantNom: "Jeanne LEGALE", representantQualite: "Présidente" } });
  return code;
}

describe("les modèles livrés (convertis des fichiers de Louis)", () => {
  it("ne portent que des champs du catalogue, dans les deux sociétés", () => {
    for (const societe of ["mistral", "consulting"] as const) {
      for (const { valeur } of TYPES_MODELE_DOCUMENT) {
        expect(champsInconnus(lireChamps(modele(societe, valeur)), valeur), `${societe} ${valeur}`).toEqual([]);
      }
    }
  });

  it("font signaler le vocabulaire à risque et l'absence de « Livrables », sans rien corriger", () => {
    const ordre = analyserModele(texteDuDocx(modele("mistral", "ORDRE_MISSION")), "ORDRE_MISSION").join("\n");
    for (const expression of ["responsable commercial", "reglement interieur", "jours de societe fermee du client", "en concertation avec le client", "et au client", "signature du manager"]) {
      expect(ordre).toContain(expression);
    }
    const ptc = analyserModele(texteDuDocx(modele("consulting", "PTC")), "PTC").join("\n");
    expect(ptc).toContain("locaux du client");
    expect(ptc).toContain("Aucune section « Livrables »");
    // Le texte d'origine est intact : la clause est toujours là.
    expect(texteDuDocx(modele("mistral", "ORDRE_MISSION"))).toContain("jours de société fermée du client");
  });

  it("le trigramme suit le dc_agent : « Léa Collin » donne « L_CO »", () => {
    expect(trigramme("Léa", "Collin")).toBe("L_CO");
    expect(trigramme("Éric", "Ô")).toBe("E_O");
  });
});

describe("le dépôt d'un modèle", () => {
  // Lot 11c, décisions D1 : seul le COSMIC FOUNDER dépose, et les points à
  // faire relire sont des conseils de direction.
  it("un Founder ne dépose plus ; qui dépose sans lire les conseils ne reçoit pas les points à relire", async () => {
    const code = await societe();
    const founder = await creerUtilisateur("FOUNDER");
    const contenu = modele("mistral", "ORDRE_MISSION");
    expect(attendreEchec(await deposerVersionModele({ type: "ORDRE_MISSION", entite: code }, fichier(contenu), contexteDUn(founder))).code).toBe("DROIT");

    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const sansConseils = contexteDUn(fondateur);
    sansConseils.habilitation = { ...sansConseils.habilitation, permissions: new Set([...sansConseils.habilitation.permissions].filter((p) => p !== "VOIR_CONSEILS_DIRECTION")) };
    const version = attendreReussite(await deposerVersionModele({ type: "ORDRE_MISSION", entite: code }, fichier(contenu), sansConseils));
    expect(version.alertes).toBeNull();
    const liste = attendreReussite(await listerModelesDocuments(sansConseils));
    expect(liste.mentionAvocat).toBeNull();
    expect(liste.modeles.flatMap((m) => m.versions).every((v) => v.alertes === null)).toBe(true);

    const vu = attendreReussite(await listerModelesDocuments(contexteDUn(fondateur)));
    expect(vu.mentionAvocat).toBe(MENTION_AVOCAT);
    expect(vu.modeles.find((m) => m.societe.code === code && m.type === "ORDRE_MISSION")?.versions[0].alertes?.length).toBeGreaterThan(0);
  });

  it("réservé à la permission ; chaque dépôt est une version, journalisée ; un champ inconnu refuse", async () => {
    const code = await societe();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const manager = await creerUtilisateur("MANAGER");
    const contenu = modele("mistral", "ORDRE_MISSION");

    expect(attendreEchec(await deposerVersionModele({ type: "ORDRE_MISSION", entite: code }, fichier(contenu), contexteDUn(manager))).code).toBe("DROIT");

    const v1 = attendreReussite(await deposerVersionModele({ type: "ORDRE_MISSION", entite: code }, fichier(contenu), contexteDUn(fondateur)));
    expect(v1.numero).toBe(1);
    expect(v1.alertes?.length).toBeGreaterThan(0);
    const v2 = attendreReussite(
      await deposerVersionModele({ type: "ORDRE_MISSION", entite: code, commentaire: "relu" }, fichier(contenu), contexteDUn(fondateur)),
    );
    expect(v2.numero).toBe(2);
    const modeleEnBase = await db.modeleDocument.findUniqueOrThrow({ where: { type_entite: { type: "ORDRE_MISSION", entite: code } } });
    expect(await db.journalModification.count({ where: { objet: "MODELE_DOCUMENT", objetId: modeleEnBase.id, champ: "version" } })).toBe(2);

    const zip = new PizZip(contenu);
    zip.file("word/document.xml", zip.file("word/document.xml")!.asText().replace("{numero}", "{clent}"));
    const fautif = zip.generate({ type: "uint8array" });
    expect(attendreEchec(await deposerVersionModele({ type: "ORDRE_MISSION", entite: code }, fichier(fautif), contexteDUn(fondateur))).message).toContain("{clent}");
    expect(attendreEchec(await deposerVersionModele({ type: "ORDRE_MISSION", entite: "groupe" }, fichier(contenu), contexteDUn(fondateur))).message).toContain("Groupe");
  });
});

async function scene() {
  const code = await societe();
  const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
  const porteur = await creerUtilisateur("MANAGER", { prenom: "Sacha" });
  await db.utilisateur.update({ where: { id: porteur.id }, data: { telephone: "06 11 22 33 44" } });
  await db.utilisateurSociete.create({ data: { utilisateurId: porteur.id, societeCode: code } });
  const pair = await creerUtilisateur("MANAGER");
  const compte = await db.compte.update({
    where: { id: (await creerCompte(`Novalys ${unique()}`)).id },
    data: { adresse: "3 rue des Lilas", codePostal: "69003", ville: "Lyon", proprietaireId: porteur.id, entite: code },
  });
  const contact = await creerContact({ prenom: "Inès", nom: "Duval", email: `i-${unique()}@novalys.fr`, compteId: compte.id, proprietaireId: porteur.id });
  const besoin = await db.besoin.update({
    where: { id: (await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id, titre: "Data Engineer — socle", entite: code })).id },
    data: { description: "Ingestion des flux\nQualité des données", dureeMois: 6, dateDebut: new Date("2027-01-04T00:00:00"), contactId: contact.id },
  });
  const candidat = await creerCandidatEnBase({ prenom: "Léa", nom: "Collin", proprietaireId: porteur.id, typeContrat: "SALARIE" });
  const mission = await db.mission.update({
    where: { id: (await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: porteur.id, entite: code, statut: "A_DEMARRER" })).id },
    data: { fraisTicketRestaurant: true, lieu: "Lyon Part-Dieu" },
  });
  for (const type of ["PTC", "ORDRE_MISSION", "SUIVI_MISSION"] as const) {
    attendreReussite(await deposerVersionModele({ type, entite: code }, fichier(modele("mistral", type)), contexteDUn(fondateur)));
  }
  return { code, porteur, pair, compte, besoin, candidat, mission };
}

describe("la génération", () => {
  it("l'ordre de mission : faits du CRM, « [à compléter] » pour ce qu'il ne sait pas, et il ne vaut pas la pièce signée du D+", async () => {
    const { porteur, compte, mission } = await scene();
    const apercu = attendreReussite(await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(porteur)));
    expect(apercu.version).toBe(1);
    // Lot 11c (C1) : « à faire valider par un avocat » n'est pas pour le BM qui génère.
    expect(apercu.mentionAvocat).toBeNull();
    expect(apercu.aCompleter.join(" ")).toContain("adresse postale");

    const { document, aCompleter } = attendreReussite(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(porteur)));
    expect(document).toMatchObject({ type: "ORDRE_MISSION", missionId: mission.id, candidatId: mission.candidatId });
    expect(document.modeleVersionId).not.toBeNull();
    expect(aCompleter.length).toBeGreaterThan(0);

    const texte = await texteGenere(document.cleStockage);
    expect(texte).toContain(compte.nom);
    expect(texte).toContain("Sacha MARTIN");
    expect(texte).toContain("06 11 22 33 44");
    expect(texte).toContain("Inès Duval");
    expect(texte).toContain("Ingestion des flux");
    expect(texte).toContain("Qualité des données");
    expect(texte).toContain("6 mois");
    expect(texte).toContain("[à compléter]");
    expect(texte).toMatch(/-OM1/);
    expect(texte).not.toContain("Sophie CARISEY");
    expect(texte).not.toMatch(/\{\w+\}/);

    // Généré, donc pas signé : le D+ réclame toujours l'ordre de mission.
    expect((await piecesDuDPlus(mission)).ordreDeMission).toBe(false);
    const second = attendreReussite(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(porteur)));
    expect(await texteGenere(second.document.cleStockage)).toMatch(/-OM2/);
  });

  it("la PTC : dès le Shooté seulement, et le candidat cité par son trigramme", async () => {
    const { porteur, besoin, candidat } = await scene();
    expect(attendreEchec(await genererDocumentMission({ type: "PTC", ficheId: besoin.id }, contexteDUn(porteur))).code).toBe("ETAT");

    await db.positionnement.create({ data: { besoinId: besoin.id, candidatId: candidat.id, etape: "SHOOTE", proprietaireId: porteur.id } });
    await db.besoin.update({ where: { id: besoin.id }, data: { statut: "SHOOTE" } });
    const { document } = attendreReussite(await genererDocumentMission({ type: "PTC", ficheId: besoin.id }, contexteDUn(porteur)));
    expect(document).toMatchObject({ type: "PTC", besoinId: besoin.id, candidatId: candidat.id, missionId: null });
    const texte = await texteGenere(document.cleStockage);
    expect(texte).toContain("Consultant proposé : L_CO");
    expect(texte).not.toContain("Collin");
    expect(texte).toContain("Data Engineer — socle");
  });

  it("le suivi : les cinq premiers points, le compte rendu « mission » seul, le reste compté", async () => {
    const { porteur, mission } = await scene();
    for (let i = 1; i <= 6; i++) {
      await db.pointSuivi.create({
        data: {
          candidatId: mission.candidatId,
          missionId: mission.id,
          avecQui: "CLIENT",
          signal: "BON",
          faitLe: new Date(`2027-0${i}-15T10:00:00`),
          compteRenduMission: `Point mission ${i}`,
          compteRenduPersonne: `Confidentiel ${i}`,
        },
      });
    }
    const { document, pointsHorsModele } = attendreReussite(await genererDocumentMission({ type: "SUIVI_MISSION", ficheId: mission.id }, contexteDUn(porteur)));
    expect(pointsHorsModele).toBe(1);
    const texte = await texteGenere(document.cleStockage);
    expect(texte).toContain("Point mission 1");
    expect(texte).toContain("Point mission 5");
    expect(texte).not.toContain("Point mission 6");
    expect(texte).not.toContain("Confidentiel");
  });

  it("refuse qui ne peut pas modifier la mission, et une société sans modèle", async () => {
    const { pair, mission } = await scene();
    expect(["DROIT", "PERIMETRE", "INTROUVABLE"]).toContain(
      attendreEchec(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(pair))).code,
    );

    const vide = await societe();
    const porteur = await creerUtilisateur("MANAGER");
    await db.utilisateurSociete.create({ data: { utilisateurId: porteur.id, societeCode: vide } });
    const compte = await db.compte.update({ where: { id: (await creerCompte(`Vide ${unique()}`)).id }, data: { entite: vide, proprietaireId: porteur.id } });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id, entite: vide });
    const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id });
    const sansModele = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: porteur.id, entite: vide });
    expect(attendreEchec(await genererDocumentMission({ type: "SUIVI_MISSION", ficheId: sansModele.id }, contexteDUn(porteur))).message).toContain(
      "Aucun modèle",
    );
  });
});
