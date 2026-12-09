/**
 * Lot J — la suppression définitive, éprouvée dans les deux sens : ce qui est
 * refusé (permission, fiche active, élément qui s'en sert encore, « voir
 * comme »), et ce qui disparaît vraiment une fois accepté (listes, archives,
 * fiche, dédoublonnage, fichiers) — sans qu'un chiffre passé ne bouge.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { racineDocuments } from "@/lib/documents/stockage-local";
import { stockageDocuments } from "@/lib/documents/stockage";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import * as comptes from "@/lib/services/comptes";
import * as candidats from "@/lib/services/candidats";
import * as missions from "@/lib/services/missions";
import { apercuSuppression, supprimerDefinitivement } from "@/lib/services/suppression";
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

const ARCHIVE = { archiveLe: new Date("2026-11-01T12:00:00") };

async function unFounder() {
  return contexteDUn(await creerUtilisateur("FOUNDER"));
}

/** Un vrai fichier dans le stockage local, et sa pièce en base. */
async function deposerPiece(candidatId: string, type: string, missionId?: string) {
  const document = await db.document.create({
    data: { candidatId, missionId, type, nomFichier: `${type}.pdf`, typeMime: "application/pdf", tailleOctets: 4, cleStockage: "temporaire" },
  });
  const cle = await stockageDocuments().deposer({
    candidatId,
    documentId: document.id,
    extension: ".pdf",
    nomDossier: "TEST",
    nomFichier: `${type}.pdf`,
    typeMime: "application/pdf",
    contenu: new TextEncoder().encode("%PDF"),
  });
  await db.document.update({ where: { id: document.id }, data: { cleStockage: cle } });
  return { id: document.id, chemin: path.join(racineDocuments(), cle) };
}

describe("lot J — la permission SUPPRIMER_DEFINITIVEMENT", () => {
  it("est portée par les deux Founders, jamais par le Business Manager", () => {
    for (const habilitation of HABILITATIONS_INITIALES) {
      const porte = habilitation.permissions.includes("SUPPRIMER_DEFINITIVEMENT");
      // Et Admin CRM, qui porte tout le catalogue (règle 61).
      expect(porte, habilitation.code).toBe(["COSMIC_FOUNDER", "ADMIN_CRM", "FOUNDER"].includes(habilitation.code));
    }
  });

  it("un Business Manager ne supprime pas, même un compte archivé qui est le sien", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const compte = await db.compte.create({ data: { nom: "Le sien", proprietaireId: bm.id, ...ARCHIVE } });

    attendreEchec(await apercuSuppression("COMPTE", compte.id, contexteDUn(bm)));
    attendreEchec(await supprimerDefinitivement("COMPTE", compte.id, contexteDUn(bm)));
    expect((await db.compte.findUniqueOrThrow({ where: { id: compte.id } })).supprimeLe).toBeNull();
  });

  it("rien ne s'écrit en « voir comme », même pour un Founder", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const compte = await db.compte.create({ data: { nom: "Regardé", ...ARCHIVE } });
    const observe = contexteDUn(founder, { observateur: { utilisateurId: founder.id, prenom: "A", nom: "B" } as never });

    attendreEchec(await supprimerDefinitivement("COMPTE", compte.id, observe));
    expect((await db.compte.findUniqueOrThrow({ where: { id: compte.id } })).supprimeLe).toBeNull();
  });
});

describe("lot J — on ne supprime que ce qui est archivé, et dont rien d'actif ne se sert", () => {
  it("refuse un compte actif : il faut l'archiver d'abord", async () => {
    const compte = await creerCompte("Actif");
    const refus = attendreEchec(await supprimerDefinitivement("COMPTE", compte.id, await unFounder()));
    expect(refus.message).toContain("Archivez d'abord");
  });

  it("refuse un compte archivé qui porte un besoin actif, en le nommant avec son lien ; l'accepte une fois le besoin archivé", async () => {
    const founder = await unFounder();
    const compte = await db.compte.create({ data: { nom: "Méridien Tech", ...ARCHIVE } });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, titre: "Data Engineer ouvert" });

    const apercu = attendreReussite(await apercuSuppression("COMPTE", compte.id, founder));
    expect(apercu.blocages).toEqual([{ libelle: "Besoin actif : Data Engineer ouvert", href: `/besoins/${besoin.id}` }]);
    const refus = attendreEchec(await supprimerDefinitivement("COMPTE", compte.id, founder));
    expect(refus.message).toContain("Data Engineer ouvert");

    await db.besoin.update({ where: { id: besoin.id }, data: ARCHIVE });
    attendreReussite(await supprimerDefinitivement("COMPTE", compte.id, founder));
    expect((await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } })).supprimeLe).not.toBeNull();
  });

  it("refuse un candidat en mission, et une mission en cours", async () => {
    const founder = await unFounder();
    const compte = await creerCompte("Client");
    const besoin = await creerBesoinEnBase({ compteId: compte.id });
    const candidat = await db.candidat.update({ where: { id: (await creerCandidatEnBase()).id }, data: ARCHIVE });
    const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, statut: "EN_COURS" });
    await db.mission.update({ where: { id: mission.id }, data: ARCHIVE });

    expect(attendreEchec(await supprimerDefinitivement("CANDIDAT", candidat.id, founder)).message).toContain("Mission en cours");
    expect(attendreEchec(await supprimerDefinitivement("MISSION", mission.id, founder)).message).toContain("en cours");
  });

  it("refuse un poste de charge dont un montant fait l'EBITDA passé", async () => {
    const founder = await unFounder();
    const poste = await db.posteCharge.create({ data: { entite: "mistral", libelle: "Loyer", type: "EXPLOITATION", retireDepuis: "2026-11" } });
    await db.montantCharge.create({ data: { posteId: poste.id, mois: "2026-10", montantCentimes: 150_000 } });

    expect(attendreEchec(await supprimerDefinitivement("POSTE_CHARGE", poste.id, founder)).message).toContain("EBITDA");
  });
});

describe("lot J — une fois supprimé, il n'apparaît plus nulle part", () => {
  it("le compte quitte les listes, les archives, sa fiche, et ne bloque plus sa recréation", async () => {
    const founder = await unFounder();
    const compte = await comptes.creerCompte({ nom: "Ipsen Disparu", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" }, founder);
    const cree = attendreReussite(compte);
    attendreReussite(await comptes.archiverCompte(cree.id, founder));

    attendreReussite(await supprimerDefinitivement("COMPTE", cree.id, founder));

    for (const vue of ["actifs", "archives", "tous"] as const) {
      const { lignes } = await comptes.listerComptes({ vue, recherche: "Ipsen Disparu" }, founder);
      expect(lignes.map((l) => l.id), vue).not.toContain(cree.id);
    }
    attendreEchec(await comptes.lireFicheCompte(cree.id, {}, founder));
    attendreEchec(await comptes.restaurerCompte(cree.id, founder));
    // Le même nom se crée de nouveau : pour Louis, l'ancien n'existe plus.
    attendreReussite(await comptes.creerCompte({ nom: "Ipsen Disparu", statut: "PROSPECT", typeCompte: "CLIENT_FINAL" }, founder));
    // La ligne reste en base, et le journal dit qui a supprimé quoi.
    const ligne = await db.journalModification.findFirstOrThrow({ where: { objet: "COMPTE", objetId: cree.id, action: "SUPPRESSION" } });
    expect(ligne.ancienneValeur).toContain("Ipsen Disparu");
  });

  it("les chiffres passés ne changent pas : un échange du compte supprimé reste compté", async () => {
    const founder = await unFounder();
    const compte = await db.compte.create({ data: { nom: "Historique", ...ARCHIVE } });
    await db.activite.create({ data: { compteId: compte.id, type: "APPEL", sujet: "Cold call", dateActivite: new Date("2026-10-05T10:00:00") } });
    const avant = await db.activite.count({ where: { ...ACTIF, compteId: compte.id } });

    attendreReussite(await supprimerDefinitivement("COMPTE", compte.id, founder));

    expect(await db.activite.count({ where: { ...ACTIF, compteId: compte.id } })).toBe(avant);
    expect(avant).toBe(1);
  });

  it("un candidat du vivier : identité effacée, CV effacé du stockage, fiche introuvable", async () => {
    const founder = await unFounder();
    const candidat = await creerCandidatEnBase({ prenom: "Zoé", nom: "Supprimée", email: "zoe@exemple.test" });
    const cv = await deposerPiece(candidat.id, "CV");
    await db.candidat.update({ where: { id: candidat.id }, data: ARCHIVE });
    expect(existsSync(cv.chemin)).toBe(true);

    attendreReussite(await supprimerDefinitivement("CANDIDAT", candidat.id, founder));

    expect(existsSync(cv.chemin)).toBe(false);
    const lu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(lu.email).toBeNull();
    expect(lu.supprimeLe).not.toBeNull();
    attendreEchec(await candidats.lireFicheCandidat(candidat.id, {}, founder));
    const { lignes } = await candidats.listerCandidats({ vue: "tous", recherche: "Supprimée" }, founder);
    expect(lignes).toEqual([]);
    // Le journal ne garde pas son nom : son identité vient d'être effacée.
    const ligne = await db.journalModification.findFirstOrThrow({ where: { objet: "CANDIDAT", objetId: candidat.id, action: "SUPPRESSION" } });
    expect(ligne.ancienneValeur).not.toContain("Supprimée");
  });

  it("un consultant : son CV part, son contrat reste (conservation légale), ses missions passées restent comptées", async () => {
    const founder = await unFounder();
    const compte = await creerCompte("Client passé");
    const besoin = await db.besoin.update({ where: { id: (await creerBesoinEnBase({ compteId: compte.id })).id }, data: ARCHIVE });
    const consultant = await creerCandidatEnBase({ statut: "CONSULTANT" });
    const mission = await creerMissionEnBase({ candidatId: consultant.id, compteId: compte.id, besoinId: besoin.id, statut: "TERMINEE" });
    const cv = await deposerPiece(consultant.id, "CV");
    const contrat = await deposerPiece(consultant.id, "CONTRAT");
    await db.candidat.update({ where: { id: consultant.id }, data: ARCHIVE });

    const apercu = attendreReussite(await apercuSuppression("CANDIDAT", consultant.id, founder));
    expect(apercu.libelle).toContain("consultant");
    expect(apercu.conserve.join(" ")).toContain("pièce gardée");

    attendreReussite(await supprimerDefinitivement("CANDIDAT", consultant.id, founder));

    expect(existsSync(cv.chemin)).toBe(false);
    expect(existsSync(contrat.chemin)).toBe(true);
    // La mission terminée est cachée, mais reste en base pour les chiffres.
    const lue = await db.mission.findUniqueOrThrow({ where: { id: mission.id } });
    expect(lue.supprimeLe).not.toBeNull();
    expect(lue.archiveLe).toBeNull();
    attendreEchec(await missions.lireFicheMission(mission.id, founder));
  });

  it("une animation retirée : son média est vidé et elle quitte la liste", async () => {
    const founder = await unFounder();
    const animation = await db.animation.create({
      data: { evenement: "R_PLUS", nomFichier: "a.gif", typeMime: "image/gif", tailleOctets: 3, contenu: new Uint8Array([1, 2, 3]), retireLe: new Date() },
    });
    attendreReussite(await supprimerDefinitivement("ANIMATION", animation.id, founder));
    const lue = await db.animation.findUniqueOrThrow({ where: { id: animation.id } });
    expect(lue.contenu.byteLength).toBe(0);
    expect(lue.supprimeLe).not.toBeNull();
  });

  it("un contact archivé : coordonnées effacées, il ne bloque plus un nouvel email", async () => {
    const founder = await unFounder();
    const contact = await creerContact({ email: "parti@exemple.test", archiveLe: new Date() });
    attendreReussite(await supprimerDefinitivement("CONTACT", contact.id, founder));
    const lu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(lu.email).toBeNull();
    expect(lu.supprimeLe).not.toBeNull();
  });
});
