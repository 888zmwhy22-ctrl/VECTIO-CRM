/**
 * =============================================================================
 *  Les indicateurs financiers — chaque chiffre sur un jeu connu
 * =============================================================================
 *  Étape 5 du lot 7. Deux moitiés :
 *
 *    · les CALCULS PURS, sur des lignes écrites à la main. C'est là que les
 *      définitions se vérifient : ce que compte le CA réalisé, ce qui entre
 *      dans l'encours, comment se pondère un TJM moyen.
 *    · le SERVICE, sur une vraie base : le périmètre, la portée, et le masque
 *      des coûts.
 *
 *  Les montants sont écrits en CENTIMES et les quantités en CENTIÈMES (règle
 *  27). Les tests le disent en clair dans leurs commentaires, parce qu'un
 *  « 1_271_000 » nu ne dit pas s'il s'agit de douze mille euros ou d'un
 *  million.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  bornesDuMois,
  caDunJour,
  caFacture,
  calculerMarges,
  caPrevisionnel,
  caRealise,
  dso,
  dureeMoyenneMission,
  encoursClient,
  joursOuvresEntre,
  moisEntre,
  tauxOccupation,
  tauxRenouvellement,
  tjmMoyen,
  ventilerCra,
  type CraVentile,
  type MissionPourChiffres,
} from "@/lib/finance";
import { bornesDeLAnnee } from "@/lib/finance/valeurs";
import { tjmEnVigueur } from "@/lib/missions";
import { cleFacture } from "@/lib/finance/source";
import { lireChiffresFinanciers } from "@/lib/services/pilotage";
import {
  contexteDe,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);

/** Une mission de référence : 620 € par jour, coût saisi 400 €. */
function mission(surcharge: Partial<MissionPourChiffres> = {}): MissionPourChiffres {
  return {
    id: "m1",
    compteId: "c1",
    statut: "EN_COURS",
    tjmVendu: 620,
    coutJournalier: 400,
    demarragePrevuLe: jour("2026-01-05"),
    demarrageReelLe: jour("2026-01-05"),
    finPrevueLe: jour("2027-01-05"),
    finReelleLe: null,
    renouvellements: [],
    ...surcharge,
  };
}

/** 20,5 jours validés en septembre. */
const CRA_SEPTEMBRE = {
  mois: "2026-09",
  candidatId: "k1",
  quantiteCentiemes: 2050,
  unite: "JOURS",
  statut: "VALIDE",
};

// -----------------------------------------------------------------------------
//  Les jours, les mois
// -----------------------------------------------------------------------------

describe("compter les jours", () => {
  it("retire les week-ends, garde les jours fériés", () => {
    // Octobre 2026 commence un jeudi et compte 22 jours ouvrés. Ne pas retirer
    // les week-ends gonflerait le prévisionnel de 40 % ; les fériés pèsent
    // 4 %, et un calendrier mal tenu serait pire qu'une approximation
    // annoncée (voir la définition).
    expect(joursOuvresEntre(jour("2026-10-01"), jour("2026-10-31"))).toBe(22);
    // Un samedi seul : zéro.
    expect(joursOuvresEntre(jour("2026-10-03"), jour("2026-10-04"))).toBe(0);
    // Un seul jour ouvré, bornes incluses.
    expect(joursOuvresEntre(jour("2026-10-05"), jour("2026-10-05"))).toBe(1);
    // Une période à l'envers ne vaut pas une période entière.
    expect(joursOuvresEntre(jour("2026-10-31"), jour("2026-10-01"))).toBe(0);
  });

  it("borne un mois à minuit LOCAL", () => {
    // En UTC, septembre commencerait le 31 août à 22 heures : une mission
    // arrêtée le 31 août se verrait attribuer le CRA de septembre.
    const { debut, fin } = bornesDuMois("2026-09");
    expect(debut.getMonth()).toBe(8);
    expect(debut.getDate()).toBe(1);
    expect(debut.getHours()).toBe(0);
    expect(fin.getMonth()).toBe(8);
    expect(fin.getDate()).toBe(30);
  });

  it("énumère les mois d'une période, bornes incluses", () => {
    // Un CRA ne se découpe pas : la paie ne dit pas quels jours du mois ont
    // été travaillés. Une période à cheval charge donc les mois entiers.
    expect(moisEntre(jour("2026-03-15"), jour("2026-05-10"))).toEqual([
      "2026-03",
      "2026-04",
      "2026-05",
    ]);
    expect(moisEntre(jour("2026-09-01"), jour("2026-09-30"))).toEqual(["2026-09"]);
  });

  it("donne l'année civile", () => {
    const { du, au } = bornesDeLAnnee(jour("2026-10-22"));
    expect(du.getFullYear()).toBe(2026);
    expect(du.getMonth()).toBe(0);
    expect(au.getMonth()).toBe(11);
    expect(au.getDate()).toBe(31);
  });
});

describe("convertir un TJM en centimes", () => {
  it("multiplie un tarif en euros par une quantité en centièmes", () => {
    // 20,5 jours à 620 € = 12 710 €, soit 1 271 000 centimes. Les deux cents
    // s'annulent : aucune division, donc aucun arrondi.
    expect(caDunJour(620, 2050)).toBe(1_271_000);
    // Un jour plein à 500 € = 50 000 centimes.
    expect(caDunJour(500, 100)).toBe(50_000);
  });
});

// -----------------------------------------------------------------------------
//  Le TJM en vigueur
// -----------------------------------------------------------------------------

describe("le TJM en vigueur à une date", () => {
  const avecAvenant = mission({
    tjmVendu: 600,
    renouvellements: [
      {
        prendEffetLe: jour("2026-03-01"),
        finPrevueLe: jour("2027-03-01"),
        tjmVendu: 650,
        signeLe: jour("2026-02-10"),
      },
    ],
  });

  it("applique un avenant signé à partir de sa prise d'effet", () => {
    expect(tjmEnVigueur(avecAvenant, jour("2026-02-28"))).toBe(600);
    expect(tjmEnVigueur(avecAvenant, jour("2026-03-15"))).toBe(650);
  });

  it("ignore un avenant non signé", () => {
    // Même règle que `finQuiFaitFoi` : un avenant négocié n'est pas un tarif.
    const enDiscussion = mission({
      tjmVendu: 600,
      renouvellements: [
        {
          prendEffetLe: jour("2026-03-01"),
          finPrevueLe: jour("2027-03-01"),
          tjmVendu: 650,
          signeLe: null,
        },
      ],
    });

    expect(tjmEnVigueur(enDiscussion, jour("2026-06-01"))).toBe(600);
  });

  it("ignore un avenant qui prolonge sans changer le tarif", () => {
    const prolonge = mission({
      tjmVendu: 600,
      renouvellements: [
        {
          prendEffetLe: jour("2026-03-01"),
          finPrevueLe: jour("2027-03-01"),
          tjmVendu: null,
          signeLe: jour("2026-02-10"),
        },
      ],
    });

    expect(tjmEnVigueur(prolonge, jour("2026-06-01"))).toBe(600);
  });

  it("retient le dernier entré en vigueur quand il y en a plusieurs", () => {
    const deuxFois = mission({
      tjmVendu: 600,
      renouvellements: [
        {
          prendEffetLe: jour("2026-03-01"),
          finPrevueLe: jour("2026-09-01"),
          tjmVendu: 630,
          signeLe: jour("2026-02-10"),
        },
        {
          prendEffetLe: jour("2026-09-01"),
          finPrevueLe: jour("2027-03-01"),
          tjmVendu: 660,
          signeLe: jour("2026-08-10"),
        },
      ],
    });

    expect(tjmEnVigueur(deuxFois, jour("2026-10-01"))).toBe(660);
    expect(tjmEnVigueur(deuxFois, jour("2026-05-01"))).toBe(630);
  });
});

// -----------------------------------------------------------------------------
//  Ventiler un CRA
// -----------------------------------------------------------------------------

describe("ventiler un CRA sur les missions du consultant", () => {
  it("attribue les jours quand il n'y a qu'une mission sur le mois", () => {
    const ventile = ventilerCra(CRA_SEPTEMBRE, [mission()]);

    expect(ventile.motifNonVentile).toBeNull();
    expect(ventile.mission?.id).toBe("m1");
    expect(ventile.tjmEuros).toBe(620);
  });

  it("refuse de partager entre deux missions", () => {
    // Répartir 20 jours en 10 et 10 parce qu'il y a deux missions produirait
    // un CA par client entièrement inventé. On rend « non ventilé », et une
    // personne tranche.
    const ventile = ventilerCra(CRA_SEPTEMBRE, [mission(), mission({ id: "m2" })]);

    expect(ventile.motifNonVentile).toBe("PLUSIEURS_MISSIONS");
    expect(ventile.mission).toBeNull();
    expect(ventile.tjmEuros).toBeNull();
  });

  it("signale un consultant sans mission sur ce mois", () => {
    const terminee = mission({ finReelleLe: jour("2026-06-30"), statut: "TERMINEE" });
    expect(ventilerCra(CRA_SEPTEMBRE, [terminee]).motifNonVentile).toBe("AUCUNE_MISSION");
    expect(ventilerCra(CRA_SEPTEMBRE, []).motifNonVentile).toBe("AUCUNE_MISSION");
  });

  it("ne compte pas une mission annulée avant démarrage", () => {
    // Elle n'a occupé personne (règle 19).
    const annulee = mission({ id: "m2", statut: "ANNULEE_AVANT_DEMARRAGE" });
    const ventile = ventilerCra(CRA_SEPTEMBRE, [mission(), annulee]);

    expect(ventile.motifNonVentile).toBeNull();
    expect(ventile.mission?.id).toBe("m1");
  });

  it("garde un temps en heures hors du calcul", () => {
    // La conversion en jours demande une convention que le CRM n'invente pas.
    const enHeures = { ...CRA_SEPTEMBRE, unite: "HEURES", quantiteCentiemes: 14750 };
    expect(ventilerCra(enHeures, [mission()]).motifNonVentile).toBe("UNITE_NON_JOURS");
  });

  it("prend le tarif du mois concerné, pas celui d'origine", () => {
    const revalorisee = mission({
      tjmVendu: 600,
      renouvellements: [
        {
          prendEffetLe: jour("2026-07-01"),
          finPrevueLe: jour("2027-07-01"),
          tjmVendu: 650,
          signeLe: jour("2026-06-10"),
        },
      ],
    });

    expect(ventilerCra(CRA_SEPTEMBRE, [revalorisee]).tjmEuros).toBe(650);
    expect(ventilerCra({ ...CRA_SEPTEMBRE, mois: "2026-05" }, [revalorisee]).tjmEuros).toBe(600);
  });
});

describe("le CA réalisé", () => {
  const ventile = (surcharge: Partial<CraVentile["cra"]>, missions = [mission()]) =>
    ventilerCra({ ...CRA_SEPTEMBRE, ...surcharge }, missions);

  it("valorise les jours au TJM, et ne compte que les CRA validés", () => {
    const resultat = caRealise([
      ventile({}),
      // Encore « saisi » : pas passé en paie, il peut changer.
      ventile({ mois: "2026-10", statut: "SAISI", quantiteCentiemes: 2100 }),
    ]);

    expect(resultat.centimes).toBe(1_271_000);
    expect(resultat.joursCentiemes).toBe(2050);
  });

  it("inclut les CRA saisis quand on le demande", () => {
    const resultat = caRealise(
      [ventile({}), ventile({ mois: "2026-10", statut: "SAISI", quantiteCentiemes: 1000 })],
      { inclureSaisis: true },
    );

    // 20,5 j + 10 j à 620 €.
    expect(resultat.joursCentiemes).toBe(3050);
    expect(resultat.centimes).toBe(620 * 3050);
  });

  it("compte les jours non ventilés à part, jamais à zéro", () => {
    const resultat = caRealise([ventile({}, [mission(), mission({ id: "m2" })])]);

    expect(resultat.centimes).toBe(0);
    expect(resultat.joursCentiemes).toBe(0);
    // Les jours existent : ils ont été travaillés, on ne sait pas pour qui.
    expect(resultat.joursNonVentilesCentiemes).toBe(2050);
    expect(resultat.nonVentiles.PLUSIEURS_MISSIONS).toBe(1);
  });
});

// -----------------------------------------------------------------------------
//  Les marges
// -----------------------------------------------------------------------------

describe("les deux marges", () => {
  it("calcule la théorique sur le coût saisi et la réelle sur la paie", () => {
    const ventiles = [ventilerCra(CRA_SEPTEMBRE, [mission()])];

    // CA : 20,5 × 620 = 12 710 €. Coût saisi : 20,5 × 400 = 8 200 €.
    // Coût réel de la paie : 7 412,38 €.
    const marges = calculerMarges(ventiles, [
      { candidatId: "k1", mois: "2026-09", coutCentimes: 741_238 },
    ]);

    expect(marges.theoriqueCentimes).toBe(1_271_000 - 820_000);
    expect(marges.theoriquePourcent).toBe(35);
    expect(marges.reelleCentimes).toBe(1_271_000 - 741_238);
    expect(marges.reellePourcent).toBe(42);
    expect(marges.moisSansCoutReel).toBe(0);
  });

  it("rend une marge réelle inconnue plutôt que flatteuse", () => {
    // Sans coût de paie, une marge de 100 % serait le genre de chiffre qu'on
    // croit avant de le vérifier.
    const marges = calculerMarges([ventilerCra(CRA_SEPTEMBRE, [mission()])], []);

    expect(marges.reelleCentimes).toBeNull();
    expect(marges.reellePourcent).toBeNull();
    expect(marges.moisSansCoutReel).toBe(1);
    // La théorique, elle, reste connue : le coût saisi suffit.
    expect(marges.theoriqueCentimes).toBe(451_000);
  });

  it("ne compare que le CA des mois dont le coût est connu", () => {
    // Comparer un CA complet à un coût partiel afficherait une marge
    // flatteuse et fausse.
    const ventiles = [
      ventilerCra(CRA_SEPTEMBRE, [mission()]),
      ventilerCra({ ...CRA_SEPTEMBRE, mois: "2026-10", quantiteCentiemes: 2200 }, [mission()]),
    ];

    const marges = calculerMarges(ventiles, [
      { candidatId: "k1", mois: "2026-09", coutCentimes: 741_238 },
    ]);

    // Seul septembre entre dans la marge réelle.
    expect(marges.reelleCentimes).toBe(1_271_000 - 741_238);
    expect(marges.moisSansCoutReel).toBe(1);
    // La théorique porte bien sur les deux mois.
    expect(marges.theoriqueCentimes).toBe(620 * 4250 - 400 * 4250);
  });

  it("compte à part un mois dont le coût journalier du CRM manque", () => {
    const marges = calculerMarges(
      [ventilerCra(CRA_SEPTEMBRE, [mission({ coutJournalier: null })])],
      [],
    );

    expect(marges.moisSansCoutSaisi).toBe(1);
    // Le coût manquant n'est pas compté comme nul : la marge égale le CA, et
    // le compteur dit pourquoi.
    expect(marges.theoriqueCentimes).toBe(1_271_000);
  });
});

// -----------------------------------------------------------------------------
//  Facturé, encours, DSO
// -----------------------------------------------------------------------------

describe("le CA facturé et l'encours", () => {
  const facture = (surcharge: Partial<Parameters<typeof caFacture>[0][number]> = {}) => ({
    statut: "A_PAYER",
    absenteDepuisLe: null,
    echeanceLe: jour("2026-10-31"),
    montantHtCentimes: 1_271_000,
    montantTtcCentimes: 1_525_200,
    montantPayeCentimes: 0,
    missionId: "m1",
    ...surcharge,
  });

  it("écarte les brouillons, les annulées et les absentes", () => {
    const resultat = caFacture([
      facture(),
      facture({ statut: "BROUILLON" }),
      facture({ statut: "ANNULEE" }),
      facture({ absenteDepuisLe: jour("2026-10-15") }),
    ]);

    expect(resultat.nombre).toBe(1);
    expect(resultat.htCentimes).toBe(1_271_000);
  });

  it("isole le chiffre d'affaires qu'aucune mission ne porte", () => {
    const resultat = caFacture([facture(), facture({ missionId: null })]);

    expect(resultat.htCentimes).toBe(2_542_000);
    // Rendu à part : c'est ce qui dit combien de rapprochement reste à faire.
    expect(resultat.nonAffecteHtCentimes).toBe(1_271_000);
  });

  it("compte le reste à encaisser, et son ancienneté par tranche", () => {
    const maintenant = jour("2026-12-15");
    const resultat = encoursClient(
      [
        // Échue depuis 45 jours, réglée pour un tiers.
        facture({ echeanceLe: jour("2026-10-31"), montantPayeCentimes: 525_200 }),
        // Échue depuis 105 jours.
        facture({ echeanceLe: jour("2026-09-01"), montantHtCentimes: 500_000, montantTtcCentimes: 600_000 }),
        // Pas encore échue : dans l'encours, pas dans le retard.
        facture({ echeanceLe: jour("2027-01-31") }),
        // Sans échéance : jamais « en retard », on n'invente pas de délai.
        facture({ echeanceLe: null }),
        // Soldée : elle sort de l'encours.
        facture({ statut: "PAYEE", montantPayeCentimes: 1_525_200 }),
      ],
      maintenant,
    );

    expect(resultat.totalCentimes).toBe(1_000_000 + 600_000 + 1_525_200 + 1_525_200);
    expect(resultat.echuCentimes).toBe(1_000_000 + 600_000);
    expect(resultat.facturesEnRetard).toBe(2);
    expect(resultat.parTranche["60"]).toBe(1_000_000);
    expect(resultat.parTranche["plus"]).toBe(600_000);
    expect(resultat.plusAncienJours).toBe(105);
  });

  it("calcule le DSO, et dit « on ne sait pas » sans chiffre d'affaires", () => {
    // 1 525 200 d'encours sur 4 575 600 de CA TTC, sur 31 jours : 10 jours.
    expect(dso(1_525_200, 4_575_600, 31)).toBe(10);
    // Afficher « 0 jour » laisserait croire que tout le monde paie comptant.
    expect(dso(0, 0, 31)).toBeNull();
    expect(dso(1_000, 5_000, 0)).toBeNull();
  });
});

// -----------------------------------------------------------------------------
//  Prévisionnel, occupation, tarifs, durées
// -----------------------------------------------------------------------------

describe("le prévisionnel et les moyennes", () => {
  it("valorise les jours ouvrés restants des missions actives", () => {
    // Octobre 2026 : 22 jours ouvrés à 620 €.
    const resultat = caPrevisionnel([mission()], {
      du: jour("2026-10-01"),
      au: jour("2026-10-31"),
    });

    expect(resultat.joursOuvres).toBe(22);
    expect(resultat.centimes).toBe(620 * 22 * 100);
  });

  it("borne une mission qui se termine en cours de fenêtre", () => {
    const resultat = caPrevisionnel([mission({ finPrevueLe: jour("2026-10-15") })], {
      du: jour("2026-10-01"),
      au: jour("2026-10-31"),
    });

    // Du 1er au 15 octobre : 11 jours ouvrés.
    expect(resultat.joursOuvres).toBe(11);
  });

  it("compte jusqu'au bout de la fenêtre une mission sans fin connue", () => {
    // Elle produit jusqu'à nouvel ordre : l'écarter sous-estimerait le
    // prévisionnel sur les missions les plus solides.
    const resultat = caPrevisionnel([mission({ finPrevueLe: null })], {
      du: jour("2026-10-01"),
      au: jour("2026-10-31"),
    });

    expect(resultat.joursOuvres).toBe(22);
  });

  it("ignore les missions terminées et annulées", () => {
    const resultat = caPrevisionnel(
      [mission({ statut: "TERMINEE" }), mission({ id: "m2", statut: "ANNULEE_AVANT_DEMARRAGE" })],
      { du: jour("2026-10-01"), au: jour("2026-10-31") },
    );

    expect(resultat.centimes).toBe(0);
  });

  it("rapporte les jours produits à la capacité, pas aux seuls placés", () => {
    // 20,5 jours produits sur 22 jours ouvrés par 1 consultant : 93 %.
    expect(tauxOccupation(2050, 22, 1)).toBe(93);
    // Deux consultants, un seul placé : le taux chute, et c'est tout le
    // propos — un taux calculé sur les seuls placés vaudrait toujours 100 %.
    expect(tauxOccupation(2050, 22, 2)).toBe(47);
    expect(tauxOccupation(2050, 0, 1)).toBeNull();
    expect(tauxOccupation(2050, 22, 0)).toBeNull();
  });

  it("pondère le TJM moyen par les jours produits", () => {
    // 200 jours à 520 € et 2 jours à 900 € : la moyenne arithmétique dirait
    // 710 €, la moyenne pondérée 524 € — c'est elle qui explique le CA.
    const ventiles: CraVentile[] = [
      {
        cra: { ...CRA_SEPTEMBRE, quantiteCentiemes: 20_000 },
        mission: mission({ tjmVendu: 520 }),
        tjmEuros: 520,
        motifNonVentile: null,
      },
      {
        cra: { ...CRA_SEPTEMBRE, quantiteCentiemes: 200 },
        mission: mission({ id: "m2", tjmVendu: 900 }),
        tjmEuros: 900,
        motifNonVentile: null,
      },
    ];

    expect(tjmMoyen(ventiles)).toBe(524);
    expect(tjmMoyen([])).toBeNull();
  });

  it("ne compte la durée moyenne que sur les missions terminées", () => {
    // Une mission en cours n'a pas encore de durée : l'inclure ferait baisser
    // l'indicateur quand l'activité augmente.
    const resultat = dureeMoyenneMission([
      mission({ statut: "TERMINEE", finReelleLe: jour("2026-07-05") }),
      mission({ id: "m2", statut: "EN_COURS" }),
    ]);

    // Du 5 janvier au 5 juillet 2026 : 181 jours civils.
    expect(resultat.jours).toBe(181);
    expect(resultat.nombre).toBe(1);
    expect(dureeMoyenneMission([mission()]).jours).toBeNull();
  });

  it("mesure le renouvellement sur les missions arrivées à échéance", () => {
    // Le dénominateur est la fin D'ORIGINE : celles qui avaient rendez-vous
    // avec la décision. Prendre toutes les missions noierait le taux.
    const signe = {
      prendEffetLe: jour("2026-10-01"),
      finPrevueLe: jour("2027-04-01"),
      tjmVendu: null,
      signeLe: jour("2026-09-15"),
    };

    const resultat = tauxRenouvellement(
      [
        mission({ finPrevueLe: jour("2026-10-15"), renouvellements: [signe] }),
        mission({ id: "m2", finPrevueLe: jour("2026-10-20") }),
        // Hors période : pas encore concernée.
        mission({ id: "m3", finPrevueLe: jour("2027-06-01"), renouvellements: [signe] }),
      ],
      { du: jour("2026-10-01"), au: jour("2026-10-31") },
    );

    expect(resultat.aEcheance).toBe(2);
    expect(resultat.renouvelees).toBe(1);
    expect(resultat.pourcent).toBe(50);
  });

  it("ne compte pas un avenant en discussion comme un renouvellement", () => {
    const enDiscussion = {
      prendEffetLe: jour("2026-10-01"),
      finPrevueLe: jour("2027-04-01"),
      tjmVendu: null,
      signeLe: null,
    };

    const resultat = tauxRenouvellement(
      [mission({ finPrevueLe: jour("2026-10-15"), renouvellements: [enDiscussion] })],
      { du: jour("2026-10-01"), au: jour("2026-10-31") },
    );

    expect(resultat.pourcent).toBe(0);
  });
});

// -----------------------------------------------------------------------------
//  Le service, sur une vraie base
// -----------------------------------------------------------------------------

/**
 * Un placement complet et ses chiffres : un consultant, une mission à 620 €
 * avec un coût saisi de 400 €, 20,5 jours validés en septembre, un coût de
 * paie de 7 412,38 €, et une facture de 12 710 € HT échue impayée.
 */
async function unPlacementChiffre() {
  const bm = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  const direction = await creerUtilisateur("DIRECTEUR", { prenom: "Louis" });
  // Le BM est sous la direction : son périmètre contient celui du BM.
  await db.utilisateur.update({
    where: { id: bm.id },
    data: { responsableId: direction.id },
  });

  const compte = await creerCompte("Méridien Tech");
  const consultant = await creerCandidatEnBase({ nom: "Perrin", statut: "CONSULTANT" });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id });
  const laMission = await creerMissionEnBase({
    candidatId: consultant.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: bm.id,
    tjmVendu: 620,
    coutJournalier: 400,
    demarragePrevuLe: jour("2026-01-05"),
    finPrevueLe: jour("2027-01-05"),
  });

  await db.craMensuel.create({
    data: {
      sourceExterne: "PAYFIT",
      sourceExterneId: "PAYFIT:cra:c-001:2026-09",
      synchroniseLe: jour("2026-10-01"),
      salarieExterneId: "c-001",
      candidatId: consultant.id,
      mois: "2026-09",
      quantiteCentiemes: 2050,
      statut: "VALIDE",
    },
  });

  await db.coutConsultant.create({
    data: {
      sourceExterne: "PAYFIT",
      sourceExterneId: "PAYFIT:cout:c-001:2026-09",
      synchroniseLe: jour("2026-10-01"),
      salarieExterneId: "c-001",
      candidatId: consultant.id,
      mois: "2026-09",
      coutCentimes: 741_238,
    },
  });

  await db.factureClient.create({
    data: {
      sourceExterne: "QONTO",
      sourceExterneId: cleFacture("QONTO", "F-114"),
      synchroniseLe: jour("2026-10-05"),
      numero: "F-114",
      compteId: compte.id,
      missionId: laMission.id,
      emiseLe: jour("2026-10-01"),
      echeanceLe: jour("2026-10-31"),
      montantHtCentimes: 1_271_000,
      montantTvaCentimes: 254_200,
      montantTtcCentimes: 1_525_200,
    },
  });

  return { bm, direction, compte, consultant, mission: laMission };
}

const ANNEE_2026 = { du: jour("2026-01-01"), au: jour("2026-12-31") };
const MAINTENANT = jour("2026-12-15");

describe("les chiffres financiers du service", () => {
  it("rend le facturé, le réalisé, les deux marges et l'encours", async () => {
    const { direction } = await unPlacementChiffre();
    const contexte = contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") });

    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE_2026 },
      contexte,
      MAINTENANT,
    );

    expect(chiffres.caFactureHtCentimes).toBe(1_271_000);
    expect(chiffres.facturesComptees).toBe(1);
    expect(chiffres.caRealiseCentimes).toBe(1_271_000);
    expect(chiffres.joursProduitsCentiemes).toBe(2050);
    expect(chiffres.margeTheoriqueCentimes).toBe(451_000);
    expect(chiffres.margeReelleCentimes).toBe(1_271_000 - 741_238);
    // Échue le 31 octobre, regardée le 15 décembre : 45 jours de retard.
    expect(chiffres.encoursCentimes).toBe(1_525_200);
    expect(chiffres.facturesEnRetard).toBe(1);
    expect(chiffres.retardLePlusAncienJours).toBe(45);
    expect(chiffres.tjmMoyen).toBe(620);
    expect(chiffres.consultants).toBe(1);
  });

  it("masque le coût réel à qui n'a pas le droit de le voir", async () => {
    // Règle 19 : la rémunération est la donnée réservée du CRM, et la marge
    // réelle la trahirait — CA connu moins marge réelle donne le coût.
    const { bm } = await unPlacementChiffre();
    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE_2026 },
      contexteDe(bm.id, { ...contexteDuCode("RECRUTEUR") }),
      MAINTENANT,
    );

    expect(chiffres.margeReelleCentimes).toBeNull();
    expect(chiffres.margeReellePourcent).toBeNull();
    expect(chiffres.moisSansCoutReel).toBeNull();
    // La marge THÉORIQUE, elle, reste visible : c'est celle qu'il a vendue.
    expect(chiffres.margeTheoriqueCentimes).toBe(451_000);
  });

  it("compte une facture non rapprochée en « non affecté », pour la direction", async () => {
    const { direction, compte } = await unPlacementChiffre();

    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        sourceExterneId: cleFacture("QONTO", "F-orpheline"),
        synchroniseLe: jour("2026-10-05"),
        numero: "F-orpheline",
        compteId: compte.id,
        emiseLe: jour("2026-10-02"),
        montantHtCentimes: 500_000,
        montantTtcCentimes: 600_000,
      },
    });

    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE_2026 },
      contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") }),
      MAINTENANT,
    );

    // Elle n'entre pas dans le CA porté par une mission…
    expect(chiffres.caFactureHtCentimes).toBe(1_271_000);
    // … mais elle est annoncée, jamais passée sous silence.
    expect(chiffres.caNonAffecteHtCentimes).toBe(500_000);
  });

  it("ne dit rien du « non affecté » à qui n'a pas la lecture totale", async () => {
    // Afficher « 0 » laisserait croire qu'il n'y a rien à rapprocher, alors
    // que ces factures ne sont simplement pas visibles de cette personne.
    const { bm } = await unPlacementChiffre();
    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE_2026 },
      contexteDe(bm.id, { ...contexteDuCode("MANAGER") }),
      MAINTENANT,
    );

    expect(chiffres.caNonAffecteHtCentimes).toBeNull();
  });

  it("ne montre pas les chiffres d'une autre équipe", async () => {
    const { compte, consultant } = await unPlacementChiffre();
    const autre = await creerUtilisateur("MANAGER", { prenom: "Autre" });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: autre.id });
    const missionVoisine = await creerMissionEnBase({
      candidatId: consultant.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: autre.id,
      tjmVendu: 900,
      demarragePrevuLe: jour("2026-01-05"),
      finPrevueLe: jour("2027-01-05"),
    });

    await db.factureClient.create({
      data: {
        sourceExterne: "QONTO",
        sourceExterneId: cleFacture("QONTO", "F-voisine"),
        synchroniseLe: jour("2026-10-05"),
        numero: "F-voisine",
        compteId: compte.id,
        missionId: missionVoisine.id,
        emiseLe: jour("2026-10-03"),
        montantHtCentimes: 900_000,
        montantTtcCentimes: 1_080_000,
      },
    });

    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE_2026 },
      contexteDe(autre.id, { ...contexteDuCode("MANAGER") }),
      MAINTENANT,
    );

    // Seule SA facture.
    expect(chiffres.caFactureHtCentimes).toBe(900_000);

    // Et le CRA de septembre n'est plus ventilable : le consultant a
    // désormais DEUX missions sur ce mois. C'est la règle 19 à l'œuvre — la
    // ventilation se calcule sur toutes les missions, pas seulement sur
    // celles qu'on a le droit de voir, sinon ce lecteur s'attribuerait des
    // jours travaillés chez un autre client.
    expect(chiffres.caRealiseCentimes).toBe(0);
    expect(chiffres.craNonVentiles.PLUSIEURS_MISSIONS).toBe(1);
    expect(chiffres.joursNonVentilesCentiemes).toBe(2050);
  });

  it("compte les jours non ventilés dans l'occupation", async () => {
    // Ils ont été travaillés : les exclure ferait baisser le taux
    // d'occupation pour une raison qui n'a rien à voir avec l'occupation.
    const { compte, consultant, direction } = await unPlacementChiffre();
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: direction.id });
    await creerMissionEnBase({
      candidatId: consultant.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: direction.id,
      demarragePrevuLe: jour("2026-01-05"),
      finPrevueLe: jour("2027-01-05"),
    });

    const chiffres = await lireChiffresFinanciers(
      { portee: "mistral", ...ANNEE_2026 },
      contexteDe(direction.id, { ...contexteDuCode("DIRECTEUR") }),
      MAINTENANT,
    );

    expect(chiffres.caRealiseCentimes).toBe(0);
    expect(chiffres.joursNonVentilesCentiemes).toBe(2050);
    expect(chiffres.tauxOccupation).not.toBeNull();
    expect(chiffres.tauxOccupation).toBeGreaterThan(0);
  });
});
