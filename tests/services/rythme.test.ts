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
  BANDES_CASE,
  etatCase,
  formaterValeurIndicateur,
  joursOuvresEntre,
  motDEtat,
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
  it("compte du lundi au vendredi, fériés retirés", () => {
    // La semaine du 11 novembre n'a que quatre jours ouvrés, novembre vingt.
    expect(joursOuvresEntre(new Date(2026, 10, 9), new Date(2026, 10, 15, 23, 59))).toBe(4);
    expect(joursOuvresEntre(new Date(2026, 10, 16), new Date(2026, 10, 22, 23, 59))).toBe(5);
    expect(joursOuvresEntre(new Date(2026, 10, 1), new Date(2026, 10, 30, 23, 59))).toBe(20);
  });

  it("le jeudi soir de la semaine du 11 novembre, trois jours ouvrés sur quatre sont passés", () => {
    const prorata = prorataEcoule(new Date(2026, 10, 9), new Date(2026, 10, 15, 23, 59), new Date(2026, 10, 12, 18));
    expect(prorata).toBeCloseTo(0.75);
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

describe("la couleur d'une case : un dégradé en cinq bandes (23/12/2026)", () => {
  it("objectif 5 : 5 vert, 4 vert clair, 3 ambre, 2 orange, 1 et 0 rouge", () => {
    expect(etatCase(5, 5, 1)).toBe("ATTEINT");
    expect(etatCase(4, 5, 1)).toBe("PRESQUE");
    expect(etatCase(3, 5, 1)).toBe("A_MI_CHEMIN");
    expect(etatCase(2, 5, 1)).toBe("EN_RETARD");
    expect(etatCase(1, 5, 1)).toBe("TRES_EN_RETARD");
    expect(etatCase(0, 5, 1)).toBe("TRES_EN_RETARD");
  });

  it("le dégradé est monotone : plus de réalisé ne descend jamais d'une bande", () => {
    const rang = (etat: string) => (BANDES_CASE as readonly string[]).indexOf(etat);
    for (const objectif of [1, 3, 5, 8, 20]) {
      for (const prorata of [0.2, 0.5, 1]) {
        let avant = -1;
        for (let valeur = 0; valeur <= objectif * 2; valeur += 1) {
          const ici = rang(etatCase(valeur, objectif, prorata));
          expect(ici, `${valeur}/${objectif} au prorata ${prorata}`).toBeGreaterThanOrEqual(avant);
          avant = ici;
        }
        expect(avant).toBe(BANDES_CASE.length - 1);
      }
    }
    // Les seuils : 25, 50, 75 et 100 % — chacun ouvre sa bande.
    expect(etatCase(1, 4, 1)).toBe("EN_RETARD");
    expect(etatCase(2, 4, 1)).toBe("A_MI_CHEMIN");
    expect(etatCase(3, 4, 1)).toBe("PRESQUE");
  });

  it("au prorata pour la semaine en cours", () => {
    // Lundi soir (1/5 de la semaine) : 1 sur 5 est dans le rythme.
    expect(etatCase(1, 5, 0.2)).toBe("ATTEINT");
    expect(etatCase(0, 5, 0.6)).toBe("TRES_EN_RETARD");
    expect(etatCase(2, 5, 0.6)).toBe("A_MI_CHEMIN");
    // Le premier matin, rien n'est dû : vert clair, pas rouge.
    expect(etatCase(0, 5, 0)).toBe("PRESQUE");
  });

  it("sans objectif, la case ne juge pas", () => {
    expect(etatCase(12, null, 1)).toBe("NEUTRE");
    expect(etatCase(0, 0, 1)).toBe("NEUTRE");
  });
});

describe("une valeur d'objectif lisible", () => {
  it("passe les centimes en euros et les centièmes en ETP", () => {
    expect(formaterValeurIndicateur("CENTIMES", 6_800_000, true)).toBe("68 k€");
    expect(formaterValeurIndicateur("CENTIEMES", 1250)).toBe("12,5");
    expect(formaterValeurIndicateur("NOMBRE", 46)).toBe("46");
  });

  it("garde une décimale aux petites valeurs, aucune au-delà de cent", () => {
    expect(formaterValeurIndicateur("NOMBRE", 0.2)).toBe("0,2");
    expect(formaterValeurIndicateur("NOMBRE", 6.476)).toBe("6,5");
    expect(formaterValeurIndicateur("NOMBRE", 247.6)).toBe("248");
  });
});

describe("le taux de transformation des rendez-vous", () => {
  it("rapporte les effectués aux planifiés, et se tait sans planifié", () => {
    expect(tauxDeTransformation(2, 4)).toBe(0.5);
    expect(tauxDeTransformation(0, 3)).toBe(0);
    expect(tauxDeTransformation(0, 0)).toBeNull();
  });
});
