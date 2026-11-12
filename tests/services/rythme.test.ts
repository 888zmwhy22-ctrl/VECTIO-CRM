/**
 * =============================================================================
 *  Le rythme : charge, mot d'une jauge, couleur d'une case (lot 10b)
 * =============================================================================
 *  Des fonctions PURES : ce que « Ma journée » et le tableau de bord disent
 *  d'un chiffre se décide ici, et se vérifie sans base.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import {
  chargeBusiness,
  etatCase,
  formaterValeurIndicateur,
  joursOuvresEntre,
  motDEtat,
  objectifHebdoDerive,
  prorataEcoule,
  tauxDeTransformation,
} from "@/lib/rythme";

const SEUILS = { seuilBesoinsPause: 10, seuilRdvTroisSemaines: 6, seuilAppelsParJour: 15 };

describe("la charge de « Ma journée »", () => {
  it("équilibrée : des besoins sous le seuil et un agenda plein", () => {
    const charge = chargeBusiness({ besoinsOuverts: 3, rtEnCours: 2, rdvParSemaine: [3, 2, 1], ...SEUILS });
    expect(charge.etat).toBe("EQUILIBRE");
    expect(charge.appelsDuJour).toBe(15);
    // Même équilibré, le bloc d'appels vise au moins un rendez-vous.
    expect(charge.rdvAPoser).toBe(1);
    expect(charge.pourcentage).toBe(50);
    expect(charge.niveau).toBe("NORMALE");
  });

  it("agenda à remplir : la prospection double, et dit la première semaine vide", () => {
    const charge = chargeBusiness({ besoinsOuverts: 1, rtEnCours: 1, rdvParSemaine: [2, 0, 0], ...SEUILS });
    expect(charge.etat).toBe("AGENDA_A_REMPLIR");
    expect(charge.appelsDuJour).toBe(30);
    expect(charge.rdvAPoser).toBe(4);
    expect(charge.premiereSemaineVide).toBe(1);
  });

  it("focus besoins dès le seuil atteint, même avec un agenda vide : la prospection se met en pause", () => {
    const charge = chargeBusiness({ besoinsOuverts: 10, rtEnCours: 4, rdvParSemaine: [0, 0, 0], ...SEUILS });
    expect(charge.etat).toBe("FOCUS_BESOINS");
    expect(charge.appelsDuJour).toBe(0);
    expect(charge.rdvAPoser).toBe(0);
    expect(charge.pourcentage).toBe(100);
    expect(charge.niveau).toBe("MAXIMALE");
  });

  it("reprend dès qu'on repasse SOUS le seuil — aucune mémoire de la pause", () => {
    expect(chargeBusiness({ besoinsOuverts: 9, rtEnCours: 0, rdvParSemaine: [3, 3, 3], ...SEUILS }).etat).toBe(
      "EQUILIBRE",
    );
  });

  it("suit les seuils personnels qu'on lui donne", () => {
    const charge = chargeBusiness({
      besoinsOuverts: 2,
      rtEnCours: 0,
      rdvParSemaine: [3, 3, 3],
      ...SEUILS,
      seuilBesoinsPause: 2,
    });
    expect(charge.etat).toBe("FOCUS_BESOINS");
  });
});

describe("le temps en jours ouvrés", () => {
  it("compte du lundi au vendredi", () => {
    expect(joursOuvresEntre(new Date(2026, 10, 9), new Date(2026, 10, 15, 23, 59))).toBe(5);
    expect(joursOuvresEntre(new Date(2026, 10, 1), new Date(2026, 10, 30, 23, 59))).toBe(21);
  });

  it("une semaine commencée le jeudi soir est aux quatre cinquièmes", () => {
    const prorata = prorataEcoule(new Date(2026, 10, 9), new Date(2026, 10, 15, 23, 59), new Date(2026, 10, 12, 18));
    expect(prorata).toBeCloseTo(0.8);
  });

  it("une période passée vaut 1, une période à venir 0", () => {
    const debut = new Date(2026, 10, 9);
    const fin = new Date(2026, 10, 15, 23, 59);
    expect(prorataEcoule(debut, fin, new Date(2026, 10, 20))).toBe(1);
    expect(prorataEcoule(debut, fin, new Date(2026, 10, 1))).toBe(0);
  });
});

describe("le petit mot d'une jauge", () => {
  it("dit le positif autant que le retard", () => {
    expect(motDEtat(3, 3, 0.5).code).toBe("ATTEINT");
    expect(motDEtat(3, 3, 0.5).libelle).toBe("Objectif atteint, bravo");
    // À mi-période : 60 % fait, 50 % attendu → en avance.
    expect(motDEtat(6, 10, 0.5).code).toBe("EN_AVANCE");
    expect(motDEtat(5, 10, 0.5).code).toBe("DANS_LES_CLOUS");
    expect(motDEtat(2, 10, 0.5).code).toBe("A_RATTRAPER");
  });

  it("une période close ne se rattrape plus", () => {
    expect(motDEtat(9, 10, 1).code).toBe("NON_ATTEINT");
  });

  it("le premier matin, on n'accable personne", () => {
    expect(motDEtat(0, 10, 0).code).toBe("DANS_LES_CLOUS");
  });
});

describe("la couleur d'une case", () => {
  it("se compare à l'objectif de la semaine", () => {
    expect(etatCase(4, 4, 1)).toBe("ATTEINT");
    expect(etatCase(3, 4, 1)).toBe("EN_VOIE");
    expect(etatCase(2, 4, 1)).toBe("EN_RETARD");
  });

  it("au prorata pour la semaine en cours", () => {
    // Lundi soir (1/5 de la semaine) : 1 sur 5 est dans le rythme.
    expect(etatCase(1, 5, 0.2)).toBe("EN_VOIE");
    expect(etatCase(0, 5, 0.6)).toBe("EN_RETARD");
  });

  it("sans objectif, la case ne juge pas", () => {
    expect(etatCase(12, null, 1)).toBe("NEUTRE");
  });
});

describe("l'objectif d'une semaine dérivé du mois", () => {
  it("prend la part des jours ouvrés de la semaine", () => {
    // Novembre 2026 : 21 jours ouvrés ; 42 RDV → 2 par jour → 10 la semaine.
    const lundi = new Date(2026, 10, 9);
    expect(objectifHebdoDerive(lundi, new Map([["2026-11-01", 42]]))).toBe(10);
  });

  it("une semaine à cheval prend un peu de chaque mois", () => {
    // Du lundi 30 novembre au vendredi 4 décembre : 1 jour de novembre, 4 de décembre.
    const lundi = new Date(2026, 10, 30);
    const derive = objectifHebdoDerive(
      lundi,
      new Map([
        ["2026-11-01", 21],
        ["2026-12-01", 23],
      ]),
    );
    expect(derive).toBe(5);
  });

  it("sans objectif mensuel, aucune cible n'est fabriquée", () => {
    expect(objectifHebdoDerive(new Date(2026, 10, 9), new Map())).toBeNull();
  });
});

describe("une valeur d'objectif lisible", () => {
  it("passe les centimes en euros et les centièmes en ETP", () => {
    expect(formaterValeurIndicateur("CENTIMES", 6_800_000, true)).toBe("68 k€");
    expect(formaterValeurIndicateur("CENTIEMES", 1250)).toBe("12,5");
    expect(formaterValeurIndicateur("NOMBRE", 46)).toBe("46");
  });
});

describe("le taux de transformation des rendez-vous", () => {
  it("rapporte les effectués aux planifiés, et se tait sans planifié", () => {
    expect(tauxDeTransformation(2, 4)).toBe(0.5);
    expect(tauxDeTransformation(0, 3)).toBe(0);
    expect(tauxDeTransformation(0, 0)).toBeNull();
  });
});
