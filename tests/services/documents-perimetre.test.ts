/**
 * Déposer une pièce : qui VOIT la fiche (décision de Louis du 10/12/2026).
 *
 * Une pièce du CANDIDAT (CV, titre de séjour…) se dépose par quiconque voit
 * sa fiche — la règle du vivier (`refusSurPersonne`, règle 17) : un candidat
 * disponible, lisible de tous, reçoit le CV d'un collègue ; un consultant en
 * mission hors périmètre reste refusé. Une pièce de MISSION suit la mission
 * (règle 37). « Débloquer en un clic » offre le dépôt à qui le service
 * l'accepterait (règle 41).
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { manque } from "@/lib/manques";
import { deposerDocument } from "@/lib/services/documents";
import { resoudreManques } from "@/lib/services/manques";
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

const PDF = new TextEncoder().encode("%PDF-1.7\nfaux contenu de test");
const pdf = (nom: string) => ({ nom, tailleOctets: PDF.byteLength, contenu: PDF });

/** Un responsable, son n-1 qui suit le candidat, et un collègue sans lien. */
async function pyramide() {
  const responsable = await creerUtilisateur("MANAGER", { prenom: "Rita" });
  const porteur = await creerUtilisateur("MANAGER", { prenom: "Paul", responsableId: responsable.id });
  const collegue = await creerUtilisateur("MANAGER", { prenom: "Chloé" });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id });
  return { responsable, porteur, collegue, candidat };
}

/** Un consultant EN MISSION chez un porteur de mission que le collègue ne voit pas. */
async function consultantEnMissionAilleurs(porteurCandidatId: string) {
  const porteurMission = await creerUtilisateur("MANAGER", { prenom: "Marc" });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteurCandidatId });
  const compte = await creerCompte(`Client ${candidat.id}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurMission.id });
  await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteurMission.id,
    statut: "EN_COURS",
  });
  return { porteurMission, candidat };
}

describe("dépôt d'un document : qui voit la fiche candidat", () => {
  it("un collègue qui VOIT un candidat disponible y dépose une pièce", async () => {
    const { collegue, candidat } = await pyramide();

    const document = attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, pdf("cv.pdf"), contexteDUn(collegue)));

    expect(document.candidatId).toBe(candidat.id);
    expect(await db.document.count({ where: { candidatId: candidat.id } })).toBe(1);
  });

  it("refuse qui ne VOIT pas le candidat (en mission hors de son périmètre), sans rien écrire", async () => {
    const { porteur, collegue } = await pyramide();
    const { candidat } = await consultantEnMissionAilleurs(porteur.id);

    const refus = attendreEchec(await deposerDocument({ candidatId: candidat.id, type: "CV" }, pdf("cv.pdf"), contexteDUn(collegue)));

    expect(refus.code).toBe("PERIMETRE");
    expect(await db.document.count({ where: { candidatId: candidat.id } })).toBe(0);
  });

  it("laisse déposer le porteur du candidat et sa ligne hiérarchique, même en mission ailleurs", async () => {
    const { responsable, porteur } = await pyramide();
    const { candidat } = await consultantEnMissionAilleurs(porteur.id);

    attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, pdf("cv.pdf"), contexteDUn(porteur)));
    attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CONTRAT" }, pdf("contrat.pdf"), contexteDUn(responsable)));

    expect(await db.document.count({ where: { candidatId: candidat.id } })).toBe(2);
  });

  it("refuse en « voir comme », même avec les yeux du porteur", async () => {
    const { responsable, porteur, candidat } = await pyramide();
    const observe = {
      ...contexteDUn(porteur),
      observateur: { utilisateurId: responsable.id, prenom: "Rita", nom: "Martin", depuisLe: new Date() },
    };

    const refus = attendreEchec(await deposerDocument({ candidatId: candidat.id, type: "CV" }, pdf("cv.pdf"), observe));

    expect(refus.message).toContain("voir comme");
    expect(await db.document.count({ where: { candidatId: candidat.id } })).toBe(0);
  });
});

describe("dépôt d'une pièce de mission : le périmètre de la MISSION", () => {
  async function missionDUnAutre() {
    const porteurMission = await creerUtilisateur("MANAGER", { prenom: "Marc" });
    const porteurCandidat = await creerUtilisateur("MANAGER", { prenom: "Inès" });
    const candidat = await creerCandidatEnBase({ proprietaireId: porteurCandidat.id });
    const compte = await creerCompte(`Client ${candidat.id}`);
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurMission.id });
    const mission = await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteurMission.id,
      statut: "A_DEMARRER",
    });
    return { porteurMission, porteurCandidat, candidat, mission };
  }

  it("le porteur de la mission y dépose l'ordre de mission, même si le consultant est suivi ailleurs (règle 37)", async () => {
    const { porteurMission, candidat, mission } = await missionDUnAutre();

    const document = attendreReussite(
      await deposerDocument({ candidatId: candidat.id, type: "ORDRE_MISSION", missionId: mission.id }, pdf("ordre.pdf"), contexteDUn(porteurMission)),
    );
    expect(document.missionId).toBe(mission.id);
  });

  it("refuse une pièce de mission à qui n'a pas la mission, fût-il le porteur du consultant", async () => {
    const { porteurCandidat, candidat, mission } = await missionDUnAutre();

    const refus = attendreEchec(
      await deposerDocument({ candidatId: candidat.id, type: "ORDRE_MISSION", missionId: mission.id }, pdf("ordre.pdf"), contexteDUn(porteurCandidat)),
    );
    expect(refus.code).toBe("PERIMETRE");
    expect(await db.document.count({ where: { missionId: mission.id } })).toBe(0);
  });

  it("sans mission, le porteur de la mission dépose une pièce du consultant : il voit sa fiche", async () => {
    const { porteurMission, candidat } = await missionDUnAutre();

    const document = attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, pdf("cv.pdf"), contexteDUn(porteurMission)));
    expect(document.missionId).toBeNull();
  });
});

describe("débloquer en un clic : le dépôt s'offre à qui voit la fiche", () => {
  it("éditeur sur place pour un collègue qui voit le candidat, « à qui demander » pour qui ne le voit pas", async () => {
    const { porteur, collegue, candidat } = await pyramide();
    const { candidat: enMission } = await consultantEnMissionAilleurs(porteur.id);
    const visible = [manque("CANDIDAT_CV", "le CV", { ficheId: candidat.id })];
    const invisible = [manque("CANDIDAT_CV", "le CV", { ficheId: enMission.id })];

    const [pourLePorteur] = await resoudreManques(visible, contexteDUn(porteur));
    const [pourLeCollegue] = await resoudreManques(visible, contexteDUn(collegue));
    const [horsDeVue] = await resoudreManques(invisible, contexteDUn(collegue));

    expect(pourLePorteur.resolution).toMatchObject({ mode: "SUR_PLACE", editeur: "DEPOT_DOCUMENT" });
    expect(pourLeCollegue.resolution).toMatchObject({ mode: "SUR_PLACE", editeur: "DEPOT_DOCUMENT" });
    expect(horsDeVue.resolution).toMatchObject({ mode: "DEMANDER" });
  });
});
