/**
 * =============================================================================
 *  Le dossier ISO 9001 (lot « Qualité ISO 9001 », Q5)
 * =============================================================================
 *  Le dossier prouve qu'un processus est tenu, il ne montre pas des personnes :
 *  aucun nom de candidat, aucun texte libre sans le demander. Il suit la
 *  visibilité des fiches, et chaque export laisse sa ligne au journal.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as dossier from "@/lib/services/dossier-iso";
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

const MAINTENANT = new Date("2026-11-19T10:00:00");
const PERIODE = { du: "2026-01-01", au: "2026-12-31" };

async function situation() {
  const porteur = await creerUtilisateur("MANAGER");
  const compte = await creerCompte("Méridien Tech");
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const candidat = await creerCandidatEnBase({ prenom: "Hugo", nom: "Secret-Nom", proprietaireId: porteur.id });
  const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: porteur.id });
  await db.pointSuivi.create({
    data: { candidatId: candidat.id, missionId: mission.id, avecQui: "CONSULTANT", faitLe: new Date("2026-11-02"), signal: "BON", compteRenduPersonne: "Texte confidentiel du point." },
  });
  await db.reclamation.create({
    data: { type: "RECLAMATION", origine: "CLIENT", gravite: "MAJEURE", titre: "Titre confidentiel", description: "…", constateeLe: new Date("2026-10-10"), missionId: mission.id, piloteId: porteur.id },
  });
  return { porteur, candidat, mission };
}

describe("le dossier ISO 9001", () => {
  it("réservé à qui pilote la qualité", async () => {
    const manager = await creerUtilisateur("MANAGER");
    expect(attendreEchec(await dossier.lireDossierIso(PERIODE, contexteDUn(manager), MAINTENANT)).code).toBe("DROIT");
  });

  it("aucun nom de candidat ni texte libre par défaut ; les textes sur demande", async () => {
    const { candidat } = await situation();
    const fondateur = contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
    const sans = attendreReussite(await dossier.lireDossierIso(PERIODE, fondateur, MAINTENANT));
    const brut = JSON.stringify(sans.sections);
    expect(brut).not.toContain("Secret-Nom");
    expect(brut).not.toContain("Texte confidentiel");
    expect(brut).not.toContain("Titre confidentiel");
    expect(brut).toContain(dossier.identifiantCourt("C", candidat.id));

    const avec = attendreReussite(await dossier.lireDossierIso({ ...PERIODE, textes: "1" }, fondateur, MAINTENANT));
    expect(JSON.stringify(avec.sections)).toContain("Titre confidentiel");
    expect(JSON.stringify(avec.sections)).not.toContain("Secret-Nom");
  });

  it("suit la visibilité des fiches : une réclamation hors périmètre n'y est pas", async () => {
    await situation();
    const directeur = await creerUtilisateur("DIRECTEUR");
    // Depuis le lot 11c (D2), seul le COSMIC FOUNDER pilote la qualité : on
    // redonne la permission à ce Directeur, comme Louis pourrait le faire.
    const base = contexteDUn(directeur, { societes: { codes: ["consulting"], toutLeGroupe: false } });
    const restreint = { ...base, habilitation: { ...base.habilitation, permissions: new Set([...base.habilitation.permissions, "QUALITE_PILOTER" as const]) } };
    const vu = attendreReussite(await dossier.lireDossierIso(PERIODE, restreint, MAINTENANT));
    expect(vu.sections.find((s) => s.cle === "reclamations")?.lignes).toHaveLength(0);
  });

  it("la section compétences est réservée à qui porte `RH_ENTRETIENS`", async () => {
    const fondateur = contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
    const sansRh = { ...fondateur, habilitation: { ...fondateur.habilitation, permissions: new Set([...fondateur.habilitation.permissions].filter((p) => p !== "RH_ENTRETIENS")) } };
    const vu = attendreReussite(await dossier.lireDossierIso(PERIODE, sansRh, MAINTENANT));
    expect(vu.sections.find((s) => s.cle === "competences")?.reserve).toMatch(/Réservé/);
  });

  it("un export laisse sa ligne au journal, au nom de qui exporte", async () => {
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreReussite(await dossier.exporterDossierIso(PERIODE, contexteDUn(fondateur), MAINTENANT));
    expect(await db.journalModification.count({ where: { objet: "DOSSIER_ISO", action: "EXPORT", auteurId: fondateur.id } })).toBe(1);
    // Une simple lecture n'en laisse pas.
    attendreReussite(await dossier.lireDossierIso(PERIODE, contexteDUn(fondateur), MAINTENANT));
    expect(await db.journalModification.count({ where: { objet: "DOSSIER_ISO" } })).toBe(1);
  });

  it("les pièces hors CRM s'ajoutent et s'archivent, au journal", async () => {
    const fondateur = contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
    const { id } = attendreReussite(
      await dossier.enregistrerPieceDossier({ exigence: "5.2", libelle: "Politique qualité", emplacement: "SharePoint › Qualité", revisionLe: "2026-09-01" }, fondateur),
    );
    expect(attendreReussite(await dossier.lireDossierIso(PERIODE, fondateur, MAINTENANT)).piecesHorsCrm.map((p) => p.libelle)).toContain("Politique qualité");
    attendreReussite(await dossier.archiverPieceDossier(id, fondateur));
    expect(attendreReussite(await dossier.lireDossierIso(PERIODE, fondateur, MAINTENANT)).piecesHorsCrm).toHaveLength(0);
    expect(await db.journalModification.count({ where: { objet: "PIECE_DOSSIER_ISO", objetId: id } })).toBe(2);
  });
});
