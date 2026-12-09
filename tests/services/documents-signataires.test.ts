/**
 * DOCUMENTS GÉNÉRÉS : signataires, entretiens, Claude, délit de marchandage
 * (décisions de Louis du 09/12/2026). Chaque règle dans les deux sens.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { texteDuDocx } from "@/lib/documents/docx";
import { stockageDocuments } from "@/lib/documents/stockage";
import type { ServiceIa } from "@/lib/ia/extraction";
import type { DocumentsIa } from "@/lib/ia/documents";
import { apercevoirGeneration, deposerVersionModele, genererDocumentMission } from "@/lib/services/documents-mission";
import { deleguerSignature } from "@/lib/services/signataires";
import { modifierRedaction } from "@/lib/services/redaction-documents";
import { redigerDocumentsParIa } from "@/lib/services/ia";
import { enregistrerCoordonneesSociete } from "@/lib/services/societes";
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

let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

function modele(chemin: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(process.cwd(), "modeles", `${chemin}.docx`)));
}
const fichier = (contenu: Uint8Array) => ({ nom: "modele.docx", tailleOctets: contenu.byteLength, contenu });
const texteGenere = async (cle: string) => texteDuDocx(new Uint8Array(await stockageDocuments().lire(cle)));

afterEach(async () => {
  vi.unstubAllEnvs();
  await db.parametresPilotage.updateMany({ data: { claudeDocumentsActif: false } });
});

/** Un directeur (Louis), un responsable sous lui, un BM sous le directeur ; une société jetable et ses modèles. */
async function scene() {
  const code = `s${unique().replace(/\D/g, "").slice(-9)}`;
  await db.societe.create({ data: { code, nom: `VECTIO ${code.toUpperCase()}` } });
  const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
  const directeur = await creerUtilisateur("FOUNDER", { prenom: "Louise" });
  const adjoint = await creerUtilisateur("MANAGER", { prenom: "Camille", responsableId: directeur.id });
  const bm = await creerUtilisateur("MANAGER", { prenom: "Sacha", responsableId: directeur.id });
  for (const u of [directeur, adjoint, bm]) await db.utilisateurSociete.create({ data: { utilisateurId: u.id, societeCode: code } });
  attendreReussite(
    await enregistrerCoordonneesSociete(code, { representantNom: "Jeanne LEGALE", representantQualite: "Présidente" }, contexteDUn(cosmic)),
  );
  const compte = await db.compte.update({ where: { id: (await creerCompte(`Novalys ${unique()}`)).id }, data: { proprietaireId: bm.id, entite: code } });
  const besoin = await db.besoin.update({
    where: { id: (await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id, titre: "Data Engineer", entite: code })).id },
    data: { description: "Fiabiliser les flux de données", statut: "SHOOTE" },
  });
  const candidat = await creerCandidatEnBase({ prenom: "Léa", nom: "Collin", proprietaireId: bm.id, typeContrat: "SALARIE" });
  const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: bm.id, entite: code, statut: "EN_COURS" });
  await db.positionnement.create({ data: { besoinId: besoin.id, candidatId: candidat.id, proprietaireId: bm.id, etape: "CV_ENVOYE" } }).catch(() => null);
  const modeles = {
    PTC: "documents-mission/mistral-ptf",
    ORDRE_MISSION: "documents-mission/mistral-ordre-mission",
    ENTRETIEN_ANNUEL: "documents-mission/mistral-entretien-annuel",
    ENTRETIEN_PROFESSIONNEL: "documents-mission/mistral-entretien-professionnel",
  } as const;
  for (const [type, chemin] of Object.entries(modeles)) {
    attendreReussite(await deposerVersionModele({ type: type as keyof typeof modeles, entite: code }, fichier(modele(chemin)), contexteDUn(cosmic)));
  }
  return { code, cosmic, directeur, adjoint, bm, compte, besoin, candidat, mission };
}

describe("qui signe l'ordre de mission", () => {
  it("le manager du BM sans délégation ; son délégataire avec ; le BM n'apparaît pas comme signataire", async () => {
    const { cosmic, directeur, adjoint, bm, mission } = await scene();
    const avant = attendreReussite(await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm)));
    expect(avant.signataire).toBe("Louise MARTIN");

    attendreReussite(await deleguerSignature(directeur.id, { delegataireId: adjoint.id }, contexteDUn(cosmic)));
    const apres = attendreReussite(await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm)));
    expect(apres.signataire).toContain("Camille MARTIN");
    expect(apres.signataire).toContain("par délégation de Louise MARTIN");

    const { document } = attendreReussite(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm)));
    expect(await texteGenere(document.cleStockage)).toContain("Camille MARTIN");
    // Un document déjà généré ne change pas : on retire la délégation, il garde Camille.
    attendreReussite(await deleguerSignature(directeur.id, { delegataireId: null }, contexteDUn(cosmic)));
    expect(await texteGenere(document.cleStockage)).toContain("Camille MARTIN");
  });

  it("un BM sans manager : le représentant légal signe ; sans représentant non plus, la génération est refusée", async () => {
    const { code, bm, mission } = await scene();
    await db.utilisateur.update({ where: { id: bm.id }, data: { responsableId: null } });
    const parLeRepresentant = attendreReussite(await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm)));
    expect(parLeRepresentant.signataire).toContain("Jeanne LEGALE");
    const { document } = attendreReussite(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm)));
    expect(await texteGenere(document.cleStockage)).toContain("Jeanne LEGALE");
    await db.societe.update({ where: { code }, data: { representantNom: null } });
    expect(attendreEchec(await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm))).message).toContain("Aucun signataire");
  });

  it("la délégation : seulement à un N-1 direct actif, par qui gère l'organigramme, au journal", async () => {
    const { cosmic, directeur, adjoint, bm } = await scene();
    expect(attendreEchec(await deleguerSignature(directeur.id, { delegataireId: adjoint.id }, contexteDUn(bm))).code).toBe("DROIT");
    expect(attendreEchec(await deleguerSignature(adjoint.id, { delegataireId: bm.id }, contexteDUn(cosmic))).message).toContain("N-1 direct");
    expect(attendreEchec(await deleguerSignature(directeur.id, { delegataireId: directeur.id }, contexteDUn(cosmic))).message).toContain("propre signature");
    attendreReussite(await deleguerSignature(directeur.id, { delegataireId: adjoint.id }, contexteDUn(cosmic)));
    const journal = await db.journalModification.findFirst({ where: { objet: "UTILISATEUR", objetId: directeur.id, champ: "delegationSignatureAId" } });
    expect(journal).not.toBeNull();
  });

  it("refusé pour un freelance comme pour un statut « l'un ou l'autre »", async () => {
    const { bm, candidat, mission } = await scene();
    for (const typeContrat of ["FREELANCE", "LES_DEUX"]) {
      await db.candidat.update({ where: { id: candidat.id }, data: { typeContrat, propositionContrat: null } });
      expect(attendreEchec(await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm))).message).toContain("salarié de VECTIO");
    }
  });
});

describe("la PTF", () => {
  it("le représentant légal dans la clause, le manager du BM à la signature", async () => {
    const { bm, besoin, candidat } = await scene();
    const { document } = attendreReussite(await genererDocumentMission({ type: "PTC", ficheId: besoin.id, candidatId: candidat.id }, contexteDUn(bm)));
    const texte = await texteGenere(document.cleStockage);
    expect(texte).toContain("Jeanne LEGALE, en tant que présidente");
    expect(texte).toContain("Louise MARTIN");
    expect(texte).not.toContain("Sacha MARTIN, en tant que");
  });

  it("une description du besoin qui sent le marchandage fait refuser la génération ; corrigée, elle passe", async () => {
    const { bm, besoin, candidat, mission } = await scene();
    await db.besoin.update({ where: { id: besoin.id }, data: { description: "Renfort de l'équipe data, sous la direction du client" } });
    const apercu = attendreReussite(await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm)));
    expect(apercu.marchandage.join(" ")).toContain("renfort");
    expect(attendreEchec(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm))).message).toContain("marchandage");
    await db.besoin.update({ where: { id: besoin.id }, data: { description: "Fiabiliser les flux de données" } });
    attendreReussite(await genererDocumentMission({ type: "PTC", ficheId: besoin.id, candidatId: candidat.id }, contexteDUn(bm)));
  });
});

describe("les entretiens, depuis la fiche du consultant", () => {
  it("avec le modèle de sa société, signés par son manager ; refusés à qui n'est pas sa ligne et pour un freelance", async () => {
    const { adjoint, directeur, candidat, code } = await scene();
    await db.candidat.update({ where: { id: candidat.id }, data: { managerId: adjoint.id, statut: "CONSULTANT" } });
    // Le modèle est celui de la société de sa mission (déposé là seulement).
    expect(attendreReussite(await apercevoirGeneration({ type: "ENTRETIEN_ANNUEL", ficheId: candidat.id }, contexteDUn(adjoint))).version).toBe(1);
    expect(code).toMatch(/^s/);
    const { document } = attendreReussite(await genererDocumentMission({ type: "ENTRETIEN_ANNUEL", ficheId: candidat.id }, contexteDUn(adjoint)));
    expect(document).toMatchObject({ type: "ENTRETIEN_ANNUEL", candidatId: candidat.id });
    expect(await texteGenere(document.cleStockage)).toContain("Camille MARTIN");

    const etranger = await creerUtilisateur("MANAGER");
    expect(attendreEchec(await apercevoirGeneration({ type: "ENTRETIEN_PROFESSIONNEL", ficheId: candidat.id }, contexteDUn(etranger))).succes).toBe(false);

    await db.candidat.update({ where: { id: candidat.id }, data: { typeContrat: "FREELANCE" } });
    expect(attendreEchec(await apercevoirGeneration({ type: "ENTRETIEN_ANNUEL", ficheId: candidat.id }, contexteDUn(directeur))).message).toContain("salarié");
  });
});

describe("Claude rédige la PTF et l'objet de l'ordre de mission", () => {
  function fauxClaude(documents: Partial<DocumentsIa> = {}) {
    const recus: string[] = [];
    const service: ServiceIa = {
      fournisseur: "anthropic",
      modele: "claude-sonnet-5-5",
      async redigerDocuments(demande) {
        recus.push(demande.besoin);
        return {
          succes: true,
          documents: {
            contexte: "Le client modernise sa chaîne de données.",
            objectifs: "Fiabiliser les flux\nRéduire les délais de traitement",
            methodologie: null,
            objetMission: "Concevoir et livrer les pipelines d'ingestion.",
            ...documents,
          },
          jetonsEntree: 2_000,
          jetonsSortie: 800,
          jetonsLectureCache: null,
          jetonsEcritureCache: null,
        };
      },
    };
    return { service, recus };
  }

  function allumer() {
    vi.stubEnv("IA_FOURNISSEUR", "claude");
    vi.stubEnv("CLE_API_ANTHROPIC", "cle-de-test");
    return db.parametresPilotage.upsert({ where: { id: "GENERAL" }, create: { id: "GENERAL", claudeDocumentsActif: true }, update: { claudeDocumentsActif: true } });
  }

  it("éteint, rien ne part ; allumé, une seule rédaction par besoin, sans le nom du client", async () => {
    const { bm, besoin, compte } = await scene();
    const { service, recus } = fauxClaude();
    expect(attendreEchec(await redigerDocumentsParIa(besoin.id, contexteDUn(bm), service)).message).toContain("Administration › IA");
    expect(recus).toHaveLength(0);

    await allumer();
    const premier = attendreReussite(await redigerDocumentsParIa(besoin.id, contexteDUn(bm), service));
    expect(premier.dejaRedige).toBe(false);
    expect(recus[0]).not.toContain(compte.nom);
    const second = attendreReussite(await redigerDocumentsParIa(besoin.id, contexteDUn(bm), service));
    expect(second.dejaRedige).toBe(true);
    expect(recus).toHaveLength(1);
  });

  it("une réponse qui sent le marchandage est refusée et rien n'est gardé", async () => {
    const { bm, besoin } = await scene();
    await allumer();
    const { service } = fauxClaude({ objetMission: "Mise à disposition d'un ingénieur data en renfort." });
    expect(attendreEchec(await redigerDocumentsParIa(besoin.id, contexteDUn(bm), service)).message).toContain("marchandage");
    expect(await db.redactionDocumentsIa.findUnique({ where: { besoinId: besoin.id } })).toBeNull();
  });

  it("se corrige à la main par qui modifie le besoin, au journal ; un mot interdit est refusé ; la PTF et l'ordre le reprennent", async () => {
    const { bm, besoin, candidat, mission } = await scene();
    const etranger = await creerUtilisateur("MANAGER");
    const texte = { contexte: "Le client refond son socle data.", objectifs: "Livrer un socle fiable", methodologie: "", objetMission: "Livrer le socle data et sa documentation." };
    expect(attendreEchec(await modifierRedaction(besoin.id, texte, contexteDUn(etranger))).succes).toBe(false);
    expect(attendreEchec(await modifierRedaction(besoin.id, { ...texte, objetMission: "Intégré à l'équipe du client" }, contexteDUn(bm))).message).toContain("intégré");
    attendreReussite(await modifierRedaction(besoin.id, texte, contexteDUn(bm)));
    expect(await db.journalModification.count({ where: { objet: "REDACTION_DOCUMENTS" } })).toBeGreaterThan(0);

    const ptf = attendreReussite(await genererDocumentMission({ type: "PTC", ficheId: besoin.id, candidatId: candidat.id }, contexteDUn(bm)));
    expect(await texteGenere(ptf.document.cleStockage)).toContain("Le client refond son socle data.");
    const ordre = attendreReussite(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(bm)));
    expect(await texteGenere(ordre.document.cleStockage)).toContain("Livrer le socle data et sa documentation.");
  });
});
