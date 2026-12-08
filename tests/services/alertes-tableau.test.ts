/**
 * =============================================================================
 *  Lot D — l'onglet « Alertes » du tableau de bord
 * =============================================================================
 *  Un BM voit les alertes de SON périmètre, jamais celles d'un collègue ; un
 *  Founder voit tout, et les indicateurs qualité ISO 9001. Chaque alerte a son
 *  bouton, et une pièce déposée la fait disparaître — un brouillon généré, non.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { lireAlertesDuTableau } from "@/lib/services/alertes-tableau";
import { lireTableauQualite } from "@/lib/services/indicateurs-qualite";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

async function situation() {
  const founder = await creerUtilisateur("FOUNDER");
  const [bm, collegue] = await Promise.all([
    creerUtilisateur("MANAGER", { responsableId: founder.id }),
    creerUtilisateur("MANAGER", { responsableId: founder.id }),
  ]);
  const compte = await creerCompte();
  const mission = async (proprietaireId: string, typeContrat = "SALARIE") => {
    const candidat = await creerCandidatEnBase({ proprietaireId, typeContrat, statut: "CONSULTANT", etape: "RH_PLUS" });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId });
    return creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId, statut: "A_DEMARRER", demarragePrevuLe: new Date(2026, 11, 20) });
  };
  return { founder, bm, collegue, mission };
}

const MAINTENANT = new Date(2026, 11, 8, 10);
const cles = async (ctx: ReturnType<typeof contexteDUn>) =>
  attendreReussite(await lireAlertesDuTableau(ctx, MAINTENANT)).alertes.map((a) => a.cle);

describe("les documents manquants", () => {
  it("un BM voit le contrat manquant de SA mission, pas celle d'un collègue ; le Founder voit les deux", async () => {
    const { founder, bm, collegue, mission } = await situation();
    const sienne = await mission(bm.id);
    const autre = await mission(collegue.id);

    const vuesBm = await cles(contexteDUn(bm));
    expect(vuesBm).toContain(`contrat-${sienne.id}`);
    expect(vuesBm).toContain(`ordre-${sienne.id}`);
    expect(vuesBm).not.toContain(`contrat-${autre.id}`);
    const vuesFounder = await cles(contexteDUn(founder));
    expect(vuesFounder).toEqual(expect.arrayContaining([`contrat-${sienne.id}`, `contrat-${autre.id}`]));

    const alerte = attendreReussite(await lireAlertesDuTableau(contexteDUn(bm), MAINTENANT)).alertes.find((a) => a.cle === `contrat-${sienne.id}`)!;
    expect(alerte).toMatchObject({ famille: "DOCUMENTS", href: `/candidats/${sienne.candidatId}#documents`, action: "Déposer le contrat" });
  });

  it("un brouillon généré ne lève pas l'alerte ; le contrat déposé, si", async () => {
    const { bm, mission } = await situation();
    const sienne = await mission(bm.id);
    const brouillon = await joindreDocument(sienne.candidatId, "CONTRAT");
    const version = await db.modeleDocument.findFirst({ orderBy: { id: "asc" }, select: { versions: { take: 1, orderBy: { id: "asc" }, select: { id: true } } } });
    if (version?.versions[0]) {
      await db.document.update({ where: { id: brouillon.id }, data: { modeleVersionId: version.versions[0].id } });
      expect(await cles(contexteDUn(bm))).toContain(`contrat-${sienne.id}`);
    }
    await joindreDocument(sienne.candidatId, "CONTRAT");
    await joindreDocument(sienne.candidatId, "ORDRE_MISSION", sienne.id);
    const apres = await cles(contexteDUn(bm));
    expect(apres).not.toContain(`contrat-${sienne.id}`);
    expect(apres).not.toContain(`ordre-${sienne.id}`);
  });

  it("l'ordre de mission n'est demandé qu'à un salarié", async () => {
    const { bm, mission } = await situation();
    const freelance = await mission(bm.id, "FREELANCE");
    const vues = await cles(contexteDUn(bm));
    expect(vues).toContain(`contrat-${freelance.id}`);
    expect(vues).not.toContain(`ordre-${freelance.id}`);
  });
});

describe("les titres de séjour", () => {
  it("se voient dans son périmètre seulement", async () => {
    const { founder, bm, collegue } = await situation();
    const fin = new Date(2027, 0, 15);
    const [sien, autre] = await Promise.all([
      creerCandidatEnBase({ proprietaireId: bm.id, autorisationTravail: "TITRE_SEJOUR", titreSejourJusquau: fin }),
      creerCandidatEnBase({ proprietaireId: collegue.id, autorisationTravail: "TITRE_SEJOUR", titreSejourJusquau: fin }),
    ]);
    const vuesBm = await cles(contexteDUn(bm));
    expect(vuesBm).toContain(`titre-${sien.id}`);
    expect(vuesBm).not.toContain(`titre-${autre.id}`);
    expect(await cles(contexteDUn(founder))).toEqual(expect.arrayContaining([`titre-${sien.id}`, `titre-${autre.id}`]));
  });
});

describe("la qualité", () => {
  it("les Founders lisent les indicateurs ISO 9001 ; un BM, non", async () => {
    const { founder, bm } = await situation();
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    expect(attendreReussite(await lireAlertesDuTableau(contexteDUn(founder), MAINTENANT)).indicateursQualite).toBe(true);
    expect(attendreReussite(await lireAlertesDuTableau(contexteDUn(cosmic), MAINTENANT)).indicateursQualite).toBe(true);
    expect(attendreReussite(await lireAlertesDuTableau(contexteDUn(bm), MAINTENANT)).indicateursQualite).toBe(false);
    attendreReussite(await lireTableauQualite({ echelle: "TRIMESTRE" }, contexteDUn(founder), MAINTENANT));
    expect(attendreEchec(await lireTableauQualite({ echelle: "TRIMESTRE" }, contexteDUn(bm), MAINTENANT)).code).toBe("INTROUVABLE");
  });
});
