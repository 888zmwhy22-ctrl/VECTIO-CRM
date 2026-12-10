/**
 * Déposer une pièce, c'est ÉCRIRE sur une fiche (règles 15 et 17).
 *
 * Un candidat disponible se LIT dans tout le groupe ; jusqu'au 10/12/2026, la
 * seule permission « créer un document » suffisait pour lui joindre une pièce,
 * périmètre ignoré. Le dépôt suit désormais la même règle que la correction
 * d'un document (`refusEcritureSurDocument`) : une pièce de mission suit la
 * MISSION, toute autre pièce suit le CANDIDAT. Et « débloquer en un clic »
 * n'offre le dépôt qu'à qui le service l'accepterait (règle 41).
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

describe("dépôt d'un document : le périmètre de la fiche candidat", () => {
  it("refuse un collègue hors périmètre, sans rien écrire", async () => {
    const { collegue, candidat } = await pyramide();

    const refus = attendreEchec(await deposerDocument({ candidatId: candidat.id, type: "CV" }, pdf("cv.pdf"), contexteDUn(collegue)));

    expect(refus.code).toBe("PERIMETRE");
    expect(await db.document.count({ where: { candidatId: candidat.id } })).toBe(0);
  });

  it("laisse déposer le porteur du candidat et sa ligne hiérarchique", async () => {
    const { responsable, porteur, candidat } = await pyramide();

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

  it("sans mission, le porteur de la mission n'écrit pas sur le dossier du consultant d'un autre", async () => {
    const { porteurMission, candidat } = await missionDUnAutre();

    const refus = attendreEchec(await deposerDocument({ candidatId: candidat.id, type: "CV" }, pdf("cv.pdf"), contexteDUn(porteurMission)));
    expect(refus.code).toBe("PERIMETRE");
  });
});

describe("débloquer en un clic : le dépôt ne s'offre qu'à qui le service l'accepterait", () => {
  it("éditeur sur place pour le porteur, « à qui demander » pour un collègue hors périmètre", async () => {
    const { porteur, collegue, candidat } = await pyramide();
    const entree = [manque("CANDIDAT_CV", "le CV", { ficheId: candidat.id })];

    const [pourLePorteur] = await resoudreManques(entree, contexteDUn(porteur));
    const [pourLeCollegue] = await resoudreManques(entree, contexteDUn(collegue));

    expect(pourLePorteur.resolution).toMatchObject({ mode: "SUR_PLACE", editeur: "DEPOT_DOCUMENT" });
    expect(pourLeCollegue.resolution).toMatchObject({ mode: "DEMANDER" });
  });
});
