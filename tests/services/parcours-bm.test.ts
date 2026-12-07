/**
 * =============================================================================
 *  Audit « Business first » — les frictions du parcours BM
 * =============================================================================
 *  Le statut du contrat demandé au D+ quand rien ne le dit ; un modèle
 *  manquant qui nomme qui peut le déposer ; un compte que personne ne suit,
 *  pris d'un clic par un BM de sa société.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as comptes from "@/lib/services/comptes";
import * as demarrage from "@/lib/services/demarrage";
import { apercevoirGeneration, genererDocumentMission } from "@/lib/services/documents-mission";
import * as positionnements from "@/lib/services/positionnements";
import {
  attendreEchec,
  attendreReussite,
  candidatPretPourEc1,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
  societesDe,
} from "../outils";

let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

/** Une société jetable : rien d'autre n'y vit. */
async function societe() {
  const code = `p${unique().replace(/\D/g, "").slice(-9)}`;
  await db.societe.create({ data: { code, nom: `VECTIO ${code.toUpperCase()}` } });
  return code;
}

/** Un BM rattaché à la seule société donnée. */
async function bmDe(code: string, prenom = "Nina") {
  const bm = await creerUtilisateur("MANAGER", { prenom });
  await db.utilisateurSociete.deleteMany({ where: { utilisateurId: bm.id } });
  await db.utilisateurSociete.create({ data: { utilisateurId: bm.id, societeCode: code } });
  return bm;
}

/** Le contexte d'un BM de cette seule société (les tests partent du Groupe entier). */
function ctx(bm: { id: string; code: string }, code: string, surcharge: Parameters<typeof contexteDUn>[1] = {}) {
  return contexteDUn(bm, { societes: societesDe(code), ...surcharge });
}

describe("le statut du contrat au D+", () => {
  async function enRhPlusSansStatut() {
    const diane = await creerUtilisateur("FOUNDER", { prenom: "Diane" });
    const bruno = await creerUtilisateur("MANAGER", { prenom: "Bruno", responsableId: diane.id });
    const compte = await creerCompte(`Méridien ${unique()}`);
    const candidat = await candidatPretPourEc1({ proprietaireId: bruno.id, etape: "EC1", statut: "EN_PROCESS" });
    await db.entretien.create({
      data: { candidatId: candidat.id, niveau: 1, dateEntretien: new Date("2026-10-01T10:00:00"), compteRendu: "Bien", avis: "GO" },
    });
    // Propal et RH+ faits sans statut : ce que l'audit a trouvé en démo.
    await db.candidat.update({ where: { id: candidat.id }, data: { etape: "RH_PLUS", typeContrat: null, propositionContrat: null } });
    const besoin = await db.besoin.create({
      data: { titre: "Data Engineer", compteId: compte.id, proprietaireId: bruno.id, statut: "OUVERT", entite: "mistral" },
    });
    const contexte = contexteDUn(bruno);
    const positionnement = attendreReussite(await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id }, contexte));
    attendreReussite(
      await positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "R_PLUS", tjmVendu: 650, demarragePrevuLe: "2026-12-01" },
        contexte,
      ),
    );
    const mission = await db.mission.findUniqueOrThrow({ where: { positionnementId: positionnement.id } });
    return { candidat, mission, contexte };
  }

  const PDF = new TextEncoder().encode("%PDF-1.4 contrat de test");
  const pieces = { contrat: { nom: "contrat.pdf", tailleOctets: PDF.byteLength, contenu: PDF } };

  it("est demandé dans le panneau, sans retenir le D+, puis écrit et journalisé", async () => {
    const { candidat, mission, contexte } = await enRhPlusSansStatut();
    const etat = attendreReussite(await demarrage.lireDemarrage(mission.id, contexte));
    expect(etat.statutContratDemande).toBe(true);

    attendreReussite(await demarrage.demarrer(mission.id, { demarrageReelLe: "2026-12-01", propositionContrat: "SALARIE" }, pieces, contexte));
    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.propositionContrat).toBe("SALARIE");
    expect(
      await db.journalModification.count({ where: { objet: "CANDIDAT", objetId: candidat.id, champ: "propositionContrat" } }),
    ).toBe(1);
  });

  it("ne bloque rien quand on ne le donne pas", async () => {
    const { candidat, mission, contexte } = await enRhPlusSansStatut();
    attendreReussite(await demarrage.demarrer(mission.id, { demarrageReelLe: "2026-12-01" }, pieces, contexte));
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).propositionContrat).toBeNull();
  });
});

describe("un modèle manquant nomme qui peut le déposer", () => {
  it("le BM lit à qui le demander, le COSMIC FOUNDER reçoit le lien", async () => {
    const code = await societe();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const porteur = await bmDe(code, "Sacha");
    const compte = await db.compte.update({
      where: { id: (await creerCompte(`Novalys ${unique()}`)).id },
      data: { proprietaireId: porteur.id, entite: code },
    });
    const candidat = await creerCandidatEnBase({ prenom: "Léa", nom: "Collin", proprietaireId: porteur.id });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id, titre: "Data Engineer", entite: code });
    const mission = await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteur.id,
      entite: code,
      statut: "A_DEMARRER",
    });

    const vuParLeBm = attendreReussite(await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(porteur)));
    expect(vuParLeBm.version).toBeNull();
    expect(vuParLeBm.depot?.peutDeposer).toBe(false);
    expect(vuParLeBm.depot?.qui.length).toBeGreaterThan(0);
    const refus = attendreEchec(await genererDocumentMission({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(porteur)));
    expect(refus.message).toContain("demandez à");
    expect(refus.message).not.toContain("Administration");

    const vuParLeFondateur = attendreReussite(
      await apercevoirGeneration({ type: "ORDRE_MISSION", ficheId: mission.id }, contexteDUn(fondateur)),
    );
    expect(vuParLeFondateur.depot?.peutDeposer).toBe(true);
  });
});

describe("un compte que personne ne suit se prend d'un clic", () => {
  it("le BM de la société le voit, le prend avec ses contacts libres, et le journal le dit", async () => {
    const code = await societe();
    const nina = await bmDe(code);
    const libre = await db.compte.update({ where: { id: (await creerCompte(`Libre ${unique()}`)).id }, data: { entite: code } });
    const contact = await creerContact({ compteId: libre.id, proprietaireId: null, email: `c-${unique()}@libre.fr` });

    const liste = await comptes.listerComptesAPrendre(ctx(nina, code));
    expect(liste.comptes.map((compte) => compte.id)).toContain(libre.id);

    expect(attendreReussite(await comptes.prendreCompte(libre.id, ctx(nina, code)))).toEqual({ compteId: libre.id, contacts: 1 });
    expect((await db.compte.findUniqueOrThrow({ where: { id: libre.id } })).proprietaireId).toBe(nina.id);
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).proprietaireId).toBe(nina.id);
    expect(await db.journalModification.count({ where: { objet: "COMPTE", objetId: libre.id, champ: "proprietaireId" } })).toBe(1);

    // Pris, il ne se reprend pas — ni par elle, ni par un autre.
    const leo = await bmDe(code, "Léo");
    expect(attendreEchec(await comptes.prendreCompte(libre.id, ctx(leo, code))).code).toBe("ETAT");
    expect((await comptes.listerComptesAPrendre(ctx(leo, code))).comptes.map((compte) => compte.id)).not.toContain(libre.id);
  });

  it("ni un compte d'une autre société, ni un client, ni un compte dont un collègue suit un contact", async () => {
    const code = await societe();
    const autre = await societe();
    const nina = await bmDe(code);
    const collegue = await bmDe(code, "Hugo");

    const ailleurs = await db.compte.update({ where: { id: (await creerCompte(`Ailleurs ${unique()}`)).id }, data: { entite: autre } });
    const client = await db.compte.update({
      where: { id: (await creerCompte(`Client ${unique()}`)).id },
      data: { entite: code, dejaClientAvantCrm: true },
    });
    const suivi = await db.compte.update({ where: { id: (await creerCompte(`Suivi ${unique()}`)).id }, data: { entite: code } });
    await creerContact({ compteId: suivi.id, proprietaireId: collegue.id, email: `s-${unique()}@suivi.fr` });

    const ids = (await comptes.listerComptesAPrendre(ctx(nina, code))).comptes.map((compte) => compte.id);
    expect(ids).not.toContain(ailleurs.id);
    expect(ids).not.toContain(client.id);
    expect(ids).not.toContain(suivi.id);

    expect(attendreEchec(await comptes.prendreCompte(ailleurs.id, ctx(nina, code))).code).toBe("INTROUVABLE");
    expect(attendreEchec(await comptes.prendreCompte(client.id, ctx(nina, code))).message).toContain("client");
    expect(attendreEchec(await comptes.prendreCompte(suivi.id, ctx(nina, code))).message).toContain("collègue");
  });

  it("rien en « voir comme »", async () => {
    const code = await societe();
    const nina = await bmDe(code);
    const libre = await db.compte.update({ where: { id: (await creerCompte(`Libre ${unique()}`)).id }, data: { entite: code } });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const refus = attendreEchec(await comptes.prendreCompte(libre.id, ctx(nina, code, { observateur: { utilisateurId: fondateur.id, prenom: "Louis", nom: "D", depuisLe: new Date() } })));
    expect(refus.code).toBe("DROIT");
    expect((await db.compte.findUniqueOrThrow({ where: { id: libre.id } })).proprietaireId).toBeNull();
  });
});
