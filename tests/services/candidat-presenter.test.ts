/**
 * =============================================================================
 *  Fiche candidat : les mots du business et « Présenter à un client » (partie B)
 * =============================================================================
 *  - L'avancement d'une présentation se dit avec les libellés de Besoins & RT
 *    (`ETAPES_POSITIONNEMENT`, `STATUTS_BESOIN`) — jamais réécrits à côté.
 *  - Les besoins proposés sont les besoins ACTIFS du périmètre où le candidat
 *    n'est pas encore positionné ; présenter passe par `positionnerCandidat`.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { avancementPresentation, LIBELLES_PRESENTATION } from "@/lib/presentation-candidat";
import { ETAPES_POSITIONNEMENT, STATUTS_BESOIN, lireReferentiel } from "@/lib/referentiels";
import * as positionnements from "@/lib/services/positionnements";
import { formaterDate } from "@/lib/utils";
import {
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

const le = (j: number) => new Date(2026, 11, j, 10);

describe("l'avancement d'une présentation parle comme le business", () => {
  it("les libellés sont ceux de Besoins & RT", () => {
    expect(LIBELLES_PRESENTATION.cvEnvoye).toBe(lireReferentiel(ETAPES_POSITIONNEMENT, "SHOOTE").libelle);
    expect(LIBELLES_PRESENTATION.rt).toBe(lireReferentiel(ETAPES_POSITIONNEMENT, "RT").libelle);
    expect(LIBELLES_PRESENTATION.rPlus).toBe(lireReferentiel(ETAPES_POSITIONNEMENT, "R_PLUS").libelle);
    expect(LIBELLES_PRESENTATION.dPlus).toBe(lireReferentiel(STATUTS_BESOIN, "D_PLUS").libelle);
  });

  it("chaque étape franchie, dans l'ordre, avec sa date", () => {
    const { cvEnvoye, rt, rPlus, dPlus } = LIBELLES_PRESENTATION;
    expect(avancementPresentation({ etape: "SHOOTE", creeLe: le(1), rtLe: null, rPlusLe: null, mission: null })).toEqual([
      `${cvEnvoye} le ${formaterDate(le(1))}`,
    ]);
    expect(avancementPresentation({ etape: "RT", creeLe: le(1), rtLe: le(3), rPlusLe: null, mission: null })).toEqual([
      `${cvEnvoye} le ${formaterDate(le(1))}`,
      `${rt} le ${formaterDate(le(3))}`,
    ]);
    expect(
      avancementPresentation({
        etape: "R_PLUS",
        creeLe: le(1),
        rtLe: le(3),
        rPlusLe: le(8),
        mission: { demarrageReelLe: le(15), statut: "EN_COURS" },
      }),
    ).toEqual([
      `${cvEnvoye} le ${formaterDate(le(1))}`,
      `${rt} le ${formaterDate(le(3))}`,
      `${rPlus} le ${formaterDate(le(8))}`,
      `${dPlus} le ${formaterDate(le(15))}`,
    ]);
  });

  it("une étape franchie sans date se dit sans date ; un refus garde ce qui a eu lieu", () => {
    const { cvEnvoye, rt } = LIBELLES_PRESENTATION;
    // Un RT d'avant la date du RT : franchi, date inconnue — rien d'inventé.
    expect(avancementPresentation({ etape: "RT", creeLe: le(1), rtLe: null, rPlusLe: null, mission: null })).toEqual([
      `${cvEnvoye} le ${formaterDate(le(1))}`,
      rt,
    ]);
    expect(avancementPresentation({ etape: "REFUSE", creeLe: le(1), rtLe: le(4), rPlusLe: null, mission: null })).toEqual([
      `${cvEnvoye} le ${formaterDate(le(1))}`,
      `${rt} le ${formaterDate(le(4))}`,
    ]);
    // Pas de D+ tant que la mission n'a pas démarré.
    expect(
      avancementPresentation({ etape: "R_PLUS", creeLe: le(1), rtLe: le(3), rPlusLe: le(8), mission: { demarrageReelLe: null, statut: "A_DEMARRER" } }),
    ).toHaveLength(3);
  });
});

describe("« Présenter à un client » : les besoins proposés", () => {
  it("les besoins actifs du périmètre, sans ceux où il est déjà, ni les clos ; présenter passe par le service", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Client ${Math.random()}`);
    const [ouvert, dejaPositionne, perdu, candidat] = await Promise.all([
      creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id }),
      creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id, statut: "SHOOTE" }),
      creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id, statut: "PERDU" }),
      creerCandidatEnBase({ prenom: "Inès" }),
    ]);
    await joindreDocument(candidat.id, "CV");
    const contexte = contexteDUn(bm);
    attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: dejaPositionne.id, candidatId: candidat.id, etape: "SHOOTE" }, contexte),
    );

    const proposes = (await positionnements.listerBesoinsOuPresenter(candidat.id, contexte)).map((b) => b.id);
    expect(proposes).toContain(ouvert.id);
    expect(proposes).not.toContain(dejaPositionne.id);
    expect(proposes).not.toContain(perdu.id);

    // Le geste de la fiche : le service ordinaire, et le besoin quitte la liste.
    attendreReussite(await positionnements.positionnerCandidat({ besoinId: ouvert.id, candidatId: candidat.id, etape: "SHOOTE" }, contexte));
    expect((await positionnements.listerBesoinsOuPresenter(candidat.id, contexte)).map((b) => b.id)).not.toContain(ouvert.id);
  });

  it("un besoin hors du périmètre n'est pas proposé", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const autre = await creerUtilisateur("MANAGER");
    const compte = await creerCompte(`Client ${Math.random()}`);
    const [chezLAutre, candidat] = await Promise.all([
      creerBesoinEnBase({ compteId: compte.id, proprietaireId: autre.id }),
      creerCandidatEnBase({ prenom: "Malo" }),
    ]);
    const proposes = (await positionnements.listerBesoinsOuPresenter(candidat.id, contexteDUn(bm))).map((b) => b.id);
    expect(proposes).not.toContain(chezLAutre.id);
    expect((await positionnements.listerBesoinsOuPresenter(candidat.id, contexteDUn(autre))).map((b) => b.id)).toContain(chezLAutre.id);
    await db.besoin.update({ where: { id: chezLAutre.id }, data: { archiveLe: new Date() } });
    expect((await positionnements.listerBesoinsOuPresenter(candidat.id, contexteDUn(autre))).map((b) => b.id)).not.toContain(chezLAutre.id);
  });
});
