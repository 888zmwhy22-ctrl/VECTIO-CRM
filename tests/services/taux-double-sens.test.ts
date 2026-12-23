/**
 * =============================================================================
 *  Les taux de l'entonnoir à DOUBLE SENS (décision de Louis du 23/12/2026)
 * =============================================================================
 *  Bandeau d'une société, écran Objectifs : taper une VALEUR recalcule le
 *  taux qui y entre ; taper un TAUX re-déduit la valeur aval de la période
 *  affichée. Le dernier tapé fait foi, l'amont ne bouge jamais, et rien ne
 *  se rebat : une valeur tapée se relit telle quelle.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { amontNecessaire, tauxDepuisValeurs, transitionEntrante } from "@/lib/objectifs-cascade";
import * as cascade from "@/lib/services/objectifs-cascade";
import { db } from "@/lib/db";
import { attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

const AVANT_2026 = new Date(2025, 11, 15, 10);
const JANVIER = "2026-01-01";
const MOIS = { periodicite: "MOIS" as const, debut: JANVIER };

async function founder() {
  return contexteDUn(await creerUtilisateur("COSMIC_FOUNDER"));
}

const valeur = (indicateur: string, cible: string, periodicite = "MOIS") => ({
  societe: "mistral",
  debutPeriode: JANVIER,
  periodicite,
  indicateur,
  cible,
});

async function lire() {
  const { objectifs, tapees } = await cascade.lireObjectifSociete("mistral", MOIS, { maintenant: AVANT_2026 });
  const de = (c: string) => {
    const o = objectifs[c as keyof typeof objectifs];
    return o ? { valeur: Number(o.valeur), proposee: o.proposee } : null;
  };
  return { de, tapees };
}

async function tauxDe(transition: string) {
  const ligne = await db.tauxEntonnoir.findUnique({ where: { societeCode_transition: { societeCode: "mistral", transition } } });
  return ligne?.pourMille ?? null;
}

describe("le calcul taux ↔ valeur, écrit une fois", () => {
  it("3 ÷ 13 = 23,1 % au pour mille, et 3 ÷ 23,1 % redonne 13 : pas de dérive", () => {
    expect(tauxDepuisValeurs(BigInt(3), BigInt(13))).toBe(231);
    expect(amontNecessaire(BigInt(3), 231)).toBe(BigInt(13));
    expect(tauxDepuisValeurs(BigInt(0), BigInt(13))).toBeNull();
    expect(tauxDepuisValeurs(BigInt(3), BigInt(0))).toBeNull();
    // Jamais sous 1 ‰ : un taux nul ne propose rien.
    expect(tauxDepuisValeurs(BigInt(1), BigInt(5000))).toBe(1);
  });

  it("le taux qui entre dans une étape : sa transition « de » ; rien n'entre dans le R+", () => {
    expect(transitionEntrante("RT")?.valeur).toBe("RT_R_PLUS");
    expect(transitionEntrante("P_PLUS")?.valeur).toBe("P_PLUS_RDV");
    expect(transitionEntrante("COLD_CALL")?.valeur).toBe("CALL_RDV");
    expect(transitionEntrante("R_PLUS")).toBeNull();
  });
});

describe("le bandeau d'une société, dans les deux sens", () => {
  it("taper une VALEUR met à jour le % entrant ; l'amont ne bouge pas, l'aval proposé se re-déduit", async () => {
    const ctx = await founder();
    attendreReussite(await cascade.fixerObjectifSociete(valeur("R_PLUS", "3"), ctx, AVANT_2026));
    const resultat = attendreReussite(await cascade.fixerObjectifSociete(valeur("RT", "13"), ctx, AVANT_2026))!;

    expect(resultat.tauxRecalcule).toBe(231);
    expect(await tauxDe("RT_R_PLUS")).toBe(231);
    const { de } = await lire();
    expect(de("R_PLUS")).toEqual({ valeur: 3, proposee: false });
    // Pas de dérive : 13 se relit 13, le taux dérivé ne le rebat pas.
    expect(de("RT")).toEqual({ valeur: 13, proposee: false });
    // L'aval PROPOSÉ part de la valeur tapée : CV envoyés = 13 ÷ 40 %.
    expect(de("CV_ENVOYE")).toEqual({ valeur: Number(amontNecessaire(BigInt(13), 400)), proposee: true });
    // Le taux recalculé est journalisé.
    expect(await db.journalModification.count({ where: { objet: "TAUX_ENTONNOIR" } })).toBeGreaterThan(0);
  });

  it("taper un TAUX met à jour la valeur aval de la période, même tapée avant : le dernier tapé gagne", async () => {
    const ctx = await founder();
    attendreReussite(await cascade.fixerObjectifSociete(valeur("R_PLUS", "3"), ctx, AVANT_2026));
    attendreReussite(await cascade.fixerObjectifSociete(valeur("RT", "13"), ctx, AVANT_2026));

    const resultat = attendreReussite(
      await cascade.fixerTauxEntonnoir(
        { societe: "mistral", transition: "RT_R_PLUS", pourcentage: "50", periodicite: "MOIS", debutPeriode: JANVIER },
        ctx,
        AVANT_2026,
      ),
    )!;
    expect(resultat.valeurRetiree).toBe(true);
    const { de, tapees } = await lire();
    // RT = 3 ÷ 50 % = 6, proposé ; R+ tapé, intact.
    expect(de("RT")).toEqual({ valeur: 6, proposee: true });
    expect(tapees.RT).toBeUndefined();
    expect(de("R_PLUS")).toEqual({ valeur: 3, proposee: false });
    // La ligne du mois reste, valeur vide : l'historique est le journal (règle 33).
    const ligne = await db.objectifSociete.findFirst({ where: { societeCode: "mistral", annee: 2026, mois: 1, indicateur: "RT" } });
    expect(ligne?.valeur).toBeNull();
  });

  it("une étape tapée EN AMONT ne bouge jamais, ni par un taux ni par une valeur en aval", async () => {
    const ctx = await founder();
    attendreReussite(await cascade.fixerObjectifSociete(valeur("R_PLUS", "4"), ctx, AVANT_2026));
    attendreReussite(await cascade.fixerObjectifSociete(valeur("RT", "10"), ctx, AVANT_2026));
    // Un taux plus bas dans l'entonnoir (CV → RT) : le RT tapé (amont) reste.
    attendreReussite(
      await cascade.fixerTauxEntonnoir(
        { societe: "mistral", transition: "CV_RT", pourcentage: "20", periodicite: "MOIS", debutPeriode: JANVIER },
        ctx,
        AVANT_2026,
      ),
    );
    // Une valeur tapée plus bas (Besoins) : RT et R+ restent.
    attendreReussite(await cascade.fixerObjectifSociete(valeur("BESOIN", "30"), ctx, AVANT_2026));
    const { de } = await lire();
    expect(de("R_PLUS")).toEqual({ valeur: 4, proposee: false });
    expect(de("RT")).toEqual({ valeur: 10, proposee: false });
    expect(de("CV_ENVOYE")).toEqual({ valeur: 50, proposee: true });
    expect(de("BESOIN")).toEqual({ valeur: 30, proposee: false });
    // Le taux entrant des besoins (CV ÷ Besoins = 50 ÷ 30) est recalculé.
    expect(await tauxDe("BESOIN_CV")).toBe(1667);
  });

  it("pas de boucle : relire puis retaper la même valeur ne la fait pas dériver", async () => {
    const ctx = await founder();
    attendreReussite(await cascade.fixerObjectifSociete(valeur("R_PLUS", "7"), ctx, AVANT_2026));
    attendreReussite(await cascade.fixerObjectifSociete(valeur("RT", "23"), ctx, AVANT_2026));
    const taux = await tauxDe("RT_R_PLUS");
    for (let i = 0; i < 3; i++) {
      const { de } = await lire();
      expect(de("RT")).toEqual({ valeur: 23, proposee: false });
      const retape = attendreReussite(await cascade.fixerObjectifSociete(valeur("RT", "23"), ctx, AVANT_2026))!;
      // Rien de changé, rien d'écrit — ni la valeur, ni le taux.
      expect(retape.ecrits).toBe(0);
      expect(await tauxDe("RT_R_PLUS")).toBe(taux);
    }
  });

  it("vider une valeur ne touche pas au taux ; un taux sans période n'enlève rien (API d'avant)", async () => {
    const ctx = await founder();
    attendreReussite(await cascade.fixerObjectifSociete(valeur("R_PLUS", "3"), ctx, AVANT_2026));
    attendreReussite(await cascade.fixerObjectifSociete(valeur("RT", "12"), ctx, AVANT_2026));
    expect(await tauxDe("RT_R_PLUS")).toBe(250);
    attendreReussite(await cascade.fixerTauxEntonnoir({ societe: "mistral", transition: "RT_R_PLUS", pourcentage: "50" }, ctx, AVANT_2026));
    expect((await lire()).de("RT")).toEqual({ valeur: 12, proposee: false });
    attendreReussite(await cascade.fixerObjectifSociete(valeur("RT", ""), ctx, AVANT_2026));
    expect(await tauxDe("RT_R_PLUS")).toBe(500);
    expect((await lire()).de("RT")).toEqual({ valeur: 6, proposee: true });
  });

  it("en trimestre aussi : la valeur tapée du trimestre fait son taux, le taux re-déduit le trimestre", async () => {
    const ctx = await founder();
    const trimestre = (indicateur: string, cible: string) => ({ ...valeur(indicateur, cible, "TRIMESTRE") });
    attendreReussite(await cascade.fixerObjectifSociete(trimestre("R_PLUS", "9"), ctx, AVANT_2026));
    attendreReussite(await cascade.fixerObjectifSociete(trimestre("RT", "30"), ctx, AVANT_2026));
    expect(await tauxDe("RT_R_PLUS")).toBe(300);
    attendreReussite(
      await cascade.fixerTauxEntonnoir(
        { societe: "mistral", transition: "RT_R_PLUS", pourcentage: "45", periodicite: "TRIMESTRE", debutPeriode: JANVIER },
        ctx,
        AVANT_2026,
      ),
    );
    const { objectifs } = await cascade.lireObjectifSociete("mistral", { periodicite: "TRIMESTRE", debut: JANVIER }, { maintenant: AVANT_2026 });
    expect(objectifs.RT).toEqual({ valeur: amontNecessaire(BigInt(9), 450), proposee: true });
  });
});
