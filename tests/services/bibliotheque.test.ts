/**
 * Lot 11a — La bibliothèque documentaire : lue par tous, gérée par le seul
 * COSMIC FOUNDER (D1), conseils de direction pour lui seul (lot 11c), un code
 * figé une fois posé, un modèle retiré qui ne se télécharge plus ; et la
 * recherche de documents, qui ne montre que ce qu'on ouvrirait depuis la fiche.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  changerRetraitModele,
  changerStatutDocument,
  creerModeleBibliotheque,
  deposerVersionBibliotheque,
  lireBibliotheque,
  lireFichierBibliotheque,
  lireInformationDocumentee,
  modifierFicheModele,
  rechercherDocuments,
} from "@/lib/services/bibliotheque";
import { deposerDocument } from "@/lib/services/documents";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

let compteur = 0;
const codeModele = () => `FOR-GRH-${Date.now().toString().slice(-6)}${(compteur += 1)}`;

const PDF = new TextEncoder().encode("%PDF-1.7\nprocédure de test");
const pdf = (nom = "procedure.pdf") => ({ nom, tailleOctets: PDF.byteLength, contenu: PDF });

async function fondateur() {
  return contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
}

describe("la bibliothèque de modèles", () => {
  it("tout le monde la lit ; seul le COSMIC FOUNDER y ajoute, et lui seul lit les conseils et l'historique", async () => {
    const cosmic = await fondateur();
    const manager = contexteDUn(await creerUtilisateur("MANAGER"));
    const code = codeModele();
    const entree = { entite: "mistral", code, intitule: "Procédure d'accueil", processusCode: "GRH", natureCode: "PRO", indiceIso: "V1" };

    expect(attendreEchec(await creerModeleBibliotheque(entree, pdf(), manager)).code).toBe("DROIT");
    const cree = attendreReussite(await creerModeleBibliotheque(entree, pdf(), cosmic));
    expect(cree).toMatchObject({ code, moteur: null, enVigueur: { numero: 1, indiceIso: "V1" } });
    expect(attendreEchec(await creerModeleBibliotheque(entree, pdf(), cosmic)).message).toContain("déjà pris");
    expect(attendreEchec(await creerModeleBibliotheque({ ...entree, code: codeModele() }, pdf("x.exe"), cosmic)).message).toContain("Format non accepté");

    const vuParLeManager = attendreReussite(await lireBibliotheque(manager)).modeles.find((m) => m.id === cree.id)!;
    expect(vuParLeManager.conseils).toBeNull();
    expect(vuParLeManager.versions).toBeNull();
    const vuParLeFondateur = attendreReussite(await lireBibliotheque(cosmic)).modeles.find((m) => m.id === cree.id)!;
    // « FOR-GRH-123456 » suit « {type}-{processus}-{numero} » : aucun conseil.
    expect(vuParLeFondateur.conseils).toEqual([]);
    expect(vuParLeFondateur.versions).toHaveLength(1);

    const journal = await db.journalModification.findMany({ where: { objet: "MODELE_DOCUMENT", objetId: cree.id } });
    expect(journal.map((l) => l.action)).toContain("CREATION");
  });

  it("un code posé ne change plus ; un code hors codification est un conseil, jamais un refus", async () => {
    const cosmic = await fondateur();
    const code = `HORS_${Date.now().toString(36).toUpperCase()}${(compteur += 1)}`;
    const cree = attendreReussite(
      await creerModeleBibliotheque({ entite: "mistral", code, intitule: "Politique", processusCode: "MGT", natureCode: "POL" }, pdf(), cosmic),
    );
    expect(cree.conseils?.[0]).toContain("ne suit pas la codification");
    const refus = attendreEchec(
      await modifierFicheModele(cree.id, { code: codeModele(), intitule: "Politique", processusCode: "MGT", natureCode: "POL" }, cosmic),
    );
    expect(refus.message).toContain("ne change plus");
    const renomme = attendreReussite(await modifierFicheModele(cree.id, { intitule: "Politique qualité", processusCode: "MGT", natureCode: "POL" }, cosmic));
    expect(renomme).toMatchObject({ code, intitule: "Politique qualité" });
  });

  it("l'ancienne version et le modèle retiré ne se téléchargent que par qui gère ; rétabli, il revient", async () => {
    const cosmic = await fondateur();
    const manager = contexteDUn(await creerUtilisateur("MANAGER"));
    const cree = attendreReussite(
      await creerModeleBibliotheque(
        { entite: "mistral", code: codeModele(), intitule: "Formulaire", processusCode: "GRH", natureCode: "FOR" },
        pdf(),
        cosmic,
      ),
    );
    const premiere = cree.enVigueur!.id;
    const seconde = attendreReussite(await deposerVersionBibliotheque(cree.id, { indiceIso: "V2" }, pdf(), cosmic)).enVigueur!;
    expect(seconde).toMatchObject({ numero: 2, indiceIso: "V2" });
    expect(attendreEchec(await lireFichierBibliotheque(premiere, manager)).code).toBe("INTROUVABLE");
    attendreReussite(await lireFichierBibliotheque(seconde.id, manager));

    expect(attendreEchec(await changerRetraitModele(cree.id, true, manager)).code).toBe("DROIT");
    attendreReussite(await changerRetraitModele(cree.id, true, cosmic));
    expect(attendreReussite(await lireBibliotheque(manager)).modeles.some((m) => m.id === cree.id)).toBe(false);
    expect(attendreEchec(await lireFichierBibliotheque(seconde.id, manager)).code).toBe("INTROUVABLE");
    attendreReussite(await lireFichierBibliotheque(seconde.id, cosmic));

    attendreReussite(await changerRetraitModele(cree.id, false, cosmic));
    attendreReussite(await lireFichierBibliotheque(seconde.id, manager));
  });
});

/** Un consultant en mission, suivi par un manager ; une alternante hors de sa pyramide. */
async function situation() {
  const porteur = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  const alternante = await creerUtilisateur("ALTERNANT", { prenom: "Lou" });
  const compte = await creerCompte(`Client ${porteur.id}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "CONSULTANT" });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    statut: "EN_COURS",
  });
  return { porteur: contexteDUn(porteur), alternante: contexteDUn(alternante), candidat, mission };
}

describe("le classement d'un document déposé (ISO 9001, 7.5)", () => {
  it("reçoit sa société, son processus, son chemin par la référence — jamais un nom — et un statut s'il se signe", async () => {
    const { porteur, candidat, mission } = await situation();
    // Lot 11b : une pièce de mission se range sous la référence de la MISSION.
    const reference = `M-${String(mission.numero).padStart(4, "0")}`;

    const contrat = attendreReussite(
      await deposerDocument({ candidatId: candidat.id, type: "ORDRE_MISSION", missionId: mission.id }, pdf("ordre signé.pdf"), porteur),
    );
    expect(contrat).toMatchObject({ entite: mission.entite, processusCode: "GRH", statut: "SIGNE" });
    expect(contrat.signeLe).not.toBeNull();
    expect(contrat.cheminClassement).toMatch(new RegExp(`^${mission.entite}/GRH/ORDRE_MISSION/\\d{4}/${reference}$`));
    expect(contrat.cleStockage.startsWith(`${contrat.cheminClassement}/`)).toBe(true);
    expect(contrat.cheminClassement).not.toContain(candidat.nom);

    const journal = await db.journalModification.findMany({ where: { objet: "DOCUMENT", objetId: contrat.id } });
    expect(journal.map((l) => l.action)).toContain("CREATION");
  });

  it("une règle changée ne déplace pas un document déjà rangé", async () => {
    const { porteur, candidat } = await situation();
    const avant = attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, pdf("cv.pdf"), porteur));
    await db.regleClassement.create({ data: { dateEffet: "2099-01-01", gabaritChemin: "AUTRE/{fiche}", gabaritCode: "{type}-{numero}" } }).catch(() => undefined);
    const relu = await db.document.findUniqueOrThrow({ where: { id: avant.id } });
    expect(relu.cheminClassement).toBe(avant.cheminClassement);
    expect(relu.cleStockage).toBe(avant.cleStockage);
  });
});

describe("la recherche de documents", () => {
  it("ne montre que ce que l'on ouvrirait depuis la fiche, et retrouve par la référence", async () => {
    const { porteur, alternante, candidat, mission } = await situation();
    const reference = `C-${String(candidat.numero).padStart(4, "0")}`;
    const document = attendreReussite(
      await deposerDocument({ candidatId: candidat.id, type: "ORDRE_MISSION", missionId: mission.id }, pdf("ordre.pdf"), porteur),
    );

    const trouves = attendreReussite(await rechercherDocuments({ texte: reference }, porteur)).documents;
    expect(trouves.map((d) => d.id)).toContain(document.id);
    expect(trouves.find((d) => d.id === document.id)).toMatchObject({ fiche: { reference }, statut: "SIGNE" });
    // Lot 11b : rangée sous la référence de la MISSION, qui la retrouve aussi.
    const referenceMission = `M-${String(mission.numero).padStart(4, "0")}`;
    const parMission = attendreReussite(await rechercherDocuments({ texte: referenceMission }, porteur)).documents;
    expect(parMission.map((d) => d.id)).toContain(document.id);

    const parLAlternante = attendreReussite(await rechercherDocuments({ texte: reference }, alternante)).documents;
    expect(parLAlternante.map((d) => d.id)).not.toContain(document.id);

    // Les filtres se cumulent : un autre processus ne le retrouve pas.
    const autreProcessus = attendreReussite(await rechercherDocuments({ texte: reference, processus: "FIN" }, porteur)).documents;
    expect(autreProcessus).toEqual([]);
    expect(attendreEchec(await rechercherDocuments({ du: "03/12/2026" }, porteur)).code).toBe("VALIDATION");
  });

  it("la conservation se calcule à l'affichage : « à fixer » sans durée, jamais une durée inventée (D5)", async () => {
    const { porteur, candidat } = await situation();
    const document = attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "PROFIL_LINKEDIN" }, pdf("profil.pdf"), porteur));
    const trouve = attendreReussite(await rechercherDocuments({ texte: `C-${candidat.numero}` }, porteur)).documents.find((d) => d.id === document.id);
    expect(trouve?.conservation).toEqual({ etat: "A_FIXER" });
  });

  it("le dossier ISO compte les documents par processus et statut, sur ce que l'on voit", async () => {
    const { porteur, alternante, candidat, mission } = await situation();
    const du = new Date(Date.now() - 60_000);
    attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "ORDRE_MISSION", missionId: mission.id }, pdf("o.pdf"), porteur));
    const au = new Date(Date.now() + 60_000);
    const vu = await lireInformationDocumentee(du, au, porteur);
    expect(vu?.decompte.find((l) => l.processusCode === "GRH" && l.statut === "SIGNE")?.nombre ?? 0).toBeGreaterThanOrEqual(1);
    const parLAlternante = await lireInformationDocumentee(du, au, alternante);
    const signesVusParElle = parLAlternante?.decompte.find((l) => l.processusCode === "GRH" && l.statut === "SIGNE")?.nombre ?? 0;
    expect(signesVusParElle).toBeLessThan(vu!.decompte.find((l) => l.processusCode === "GRH" && l.statut === "SIGNE")!.nombre);
  });
});

describe("le statut d'un document généré", () => {
  it("brouillon ↔ envoyé par qui modifie la fiche ; « signé » ne se pose pas d'un geste ; une pièce déposée ne change pas", async () => {
    const { porteur, alternante, candidat, mission } = await situation();
    const cosmic = await fondateur();
    const modele = attendreReussite(
      await creerModeleBibliotheque(
        { entite: "mistral", code: codeModele(), intitule: "Gabarit", processusCode: "COM", natureCode: "FOR" },
        pdf(),
        cosmic,
      ),
    );
    const genere = await db.document.create({
      data: {
        candidatId: candidat.id,
        missionId: mission.id,
        type: "SUIVI_MISSION",
        nomFichier: "suivi.docx",
        typeMime: "application/pdf",
        tailleOctets: 1,
        cleStockage: `${candidat.id}/${Date.now()}.pdf`,
        modeleVersionId: modele.enVigueur!.id,
        statut: "BROUILLON",
      },
    });
    expect(attendreEchec(await changerStatutDocument(genere.id, "ENVOYE", alternante)).code).toBe("INTROUVABLE");
    expect(attendreEchec(await changerStatutDocument(genere.id, "SIGNE", porteur)).message).toContain("se dépose");
    expect(attendreReussite(await changerStatutDocument(genere.id, "ENVOYE", porteur)).statut).toBe("ENVOYE");
    const journal = await db.journalModification.findMany({ where: { objet: "DOCUMENT", objetId: genere.id, champ: "statut" } });
    expect(journal).toHaveLength(1);

    const depose = attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CONTRAT" }, pdf("contrat.pdf"), porteur));
    expect(attendreEchec(await changerStatutDocument(depose.id, "ENVOYE", porteur)).message).toContain("généré");
  });
});
